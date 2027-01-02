import "server-only";
import { postMovement } from "@/lib/finance/wallet-core";
import { createDebt, recordRepayment } from "@/lib/finance/debts";
import { botText, botCategory } from "@/lib/i18n/bot";
import { Prisma, type Transaction } from "@/generated/prisma/client";
import { getDatabase } from "@/lib/db";
import { literalMatch } from "@/lib/finance/duplicates";
import { activeBillNameTaken, getBillRestoration, lockLedgerRecord, nextLedgerTimestamp, restoreBillPayment } from "@/lib/finance/bill-payments";
import { paymentDateSchema } from "@/lib/finance/validation";
import { monthRange, parseDate } from "@/lib/finance/dates";
import { readIntegrated } from "@/lib/finance/monthly-read";
import { activeBudgetMonth } from "@/lib/finance/budget-cycles";
import { writeMonthlyLimit } from "@/lib/finance/monthly-limits";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { clearChatSavings, trackChatSaving } from "@/lib/finance/monthly-sources";
import { planningSchema } from "./schemas";
import { historySchema, type HistoryQuery } from "@/lib/ai/schemas";
import type { Focus } from "@/lib/ai/assistant";
import { renderRecordedNet } from "@/lib/ai/render";
import { authorizeTelegram, TelegramAccessError } from "./access";
import { missingWallet } from "./entities";
import { finishParse, type ParseResult } from "./parser";
import { notificationSettingsSchema, recordContextSchema, type FinanceMutation, type NotificationSettings, type RecordContext } from "./schemas";

type Tx = Prisma.TransactionClient;
type LedgerChange = Extract<FinanceMutation, { operation: "change_transaction" }>;

export const notificationFields = {
  billReminderDays: true, budgetReminderPercent: true, weeklyDigestDay: true, spendingAlerts: true,
} as const;

export async function readRecordContext(userId: string, sender: string, connectionId: string, updateId: number, now: Date) {
  return getDatabase().$transaction(async (tx) => {
    const connection = await authorizeTelegram(tx, userId, sender);
    if (connection.id !== connectionId) throw new TelegramAccessError();
    const row = await tx.telegramConnection.findFirst({
      where: { id: connectionId, userId, recordContextExpiresAt: { gt: now }, recordContextUpdateId: { lt: BigInt(updateId) } },
      select: { recordContext: true },
    });
    const parsed = recordContextSchema.safeParse(row?.recordContext);
    return parsed.success ? parsed.data : null;
  });
}

export async function rememberRecords(userId: string, sender: string, connectionId: string, updateId: number, context: RecordContext | null) {
  const records = context && recordContextSchema.parse(context);
  const expiresAt = new Date(Date.now() + 600_000);
  const replayWindowAgo = new Date(expiresAt.getTime() - 7 * 86_400_000);
  await getDatabase().$transaction(async (tx) => {
    const connection = await authorizeTelegram(tx, userId, sender);
    if (connection.id !== connectionId) throw new TelegramAccessError();
    await tx.telegramConnection.updateMany({
      // Telegram can reset its update sequence after a week without updates.
      where: { id: connectionId, userId, OR: [
        { recordContextUpdateId: null }, { recordContextUpdateId: { lt: BigInt(updateId) } }, { recordContextExpiresAt: { lte: replayWindowAgo } },
      ] },
      data: { recordContext: records ?? Prisma.DbNull, recordContextExpiresAt: expiresAt, recordContextUpdateId: BigInt(updateId) },
    });
  });
}

export function serializeLedgerRecord(record: Transaction & { category: { name: string } }) {
  return {
    id: record.id, amount: record.amount.toFixed(2), description: record.description, type: record.type,
    occurredOn: record.occurredOn.toISOString().slice(0, 10), updatedAt: record.updatedAt.toISOString(),
    categoryId: record.categoryId, categoryName: record.category.name,
  };
}

type LedgerSearch = { expenseDate: string } | { ids: string[] } | { last: true } | { name: string; occurredOn?: string };

// Reuse an owner's choice for a repeated description only when every
// matching entry of the same direction agrees. Never export this evidence.
export async function completeCategories(userId: string, sender: string, connectionId: string, result: ParseResult) {
  if (result.kind !== "CLARIFICATION" || !result.payload.transactions.some(row => !row.categoryId)) return result;
  const items = result.payload.transactions;
  return getDatabase().$transaction(async tx => {
    const link = await authorizeTelegram(tx, userId, sender);
    if (link.id !== connectionId) throw new TelegramAccessError();
    const matches = await tx.transaction.groupBy({
      by: ["type", "description", "categoryId"],
      where: { userId, OR: items.filter(row => !row.categoryId).map(row => ({
        type: row.type, description: literalMatch(row.description),
      })) },
    });
    return finishParse(items.map(item => {
      if (item.categoryId) return item;
      const ids = new Set(matches.filter(m => m.type === item.type &&
        m.description.toLowerCase() === item.description.toLowerCase()).map(m => m.categoryId));
      return ids.size === 1 ? { ...item, categoryId: [...ids][0] } : item;
    }));
  });
}

export async function searchHistory(userId: string, sender: string, input: HistoryQuery, focus?: Focus, compare?: Pick<HistoryQuery, "from" | "to">) {
  const query = historySchema.parse(input);
  const baseline = compare && historySchema.parse({ ...query, from: compare.from, to: compare.to });
  return getDatabase().$transaction(async (tx) => {
    await authorizeTelegram(tx, userId, sender);
    const wallet = query.walletId && await tx.financialAccount.findFirst({
      where: { userId, id: query.walletId, user: { walletsEnabled: true } }, select: { name: true },
    });
    if (query.walletId && !wallet) return { text: missingWallet(), ids: [] };
    const category = query.categoryName && await tx.category.findFirst({
      where: { userId, name: query.categoryName, transactionType: query.type ?? "EXPENSE" }, select: { id: true },
    });
    if (query.categoryName && !category) return { text: botText("Kategori tidak ditemui. Taip /kategori dan pilih nama yang sepadan."), ids: [] };
    const where: Prisma.TransactionWhereInput = {
      userId, type: query.type, occurredOn: { gte: parseDate(query.from), lte: parseDate(query.to) },
      financialAccountId: query.walletId,
      ...(query.tag && { tags: { has: query.tag } }),
      ...(category ? { categoryId: category.id } : {}),
      ...(query.keyword ? { description: { contains: query.keyword.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } } : {}),
    };
    const groups = await tx.transaction.groupBy({ by: ["type"], where, _sum: { amount: true }, _count: { _all: true } });
    const count = groups.reduce((sum, group) => sum + group._count._all, 0);
    const dates = (q: HistoryQuery) => q.from === q.to ? q.from : botText("{0} hingga {1}", q.from, q.to);
    const scope = [wallet && wallet.name, query.tag && "#" + query.tag].filter(Boolean);
    const range = [dates(query), ...scope].join(" · ");
    const filter = query.keyword ? botText(" · keterangan “{0}”", query.keyword) : query.categoryName && category ? ' · ' + botCategory(query.categoryName, category.id) : "";
    const label = query.type === "INCOME" ? botText("Pendapatan") : query.type === "EXPENSE" ? botText("Belanja") : botText("Transaksi");
    if (baseline && query.type) {
      const other = await tx.transaction.aggregate({ where: { ...where, occurredOn: { gte: parseDate(baseline.from), lte: parseDate(baseline.to) } },
        _sum: { amount: true }, _count: { _all: true } });
      const amount = groups[0]?._sum.amount ?? new Decimal(0);
      const prior = other._sum.amount ?? new Decimal(0);
      const diff = amount.minus(prior);
      return { text: [
        [label, ...scope].join(" · ") + filter,
        dates(baseline) + " · " + (other._count._all ? formatMyr(prior.toFixed(2)) : botText("Tiada rekod")),
        dates(query) + " · " + (count ? formatMyr(amount.toFixed(2)) : botText("Tiada rekod")),
        count && other._count._all ? botText("Perbezaan") + " · " + (diff.gt(0) ? "+" : "") + formatMyr(diff.toFixed(2)) : "",
      ].filter(Boolean).join("\n"), ids: [] };
    }
    if (query.view === "NET") {
      const sum = (type: "INCOME" | "EXPENSE") => groups.find((row) => row.type === type)?._sum.amount ?? new Decimal(0);
      const income = sum("INCOME"), expense = sum("EXPENSE");
      if (focus === "simple") return {
        text: botText("Untuk {0}, saya nampak pendapatan {1} dan belanja {2}. Bersih direkod ialah {3}.",
          range, formatMyr(income.toFixed(2)), formatMyr(expense.toFixed(2)), formatMyr(income.minus(expense).toFixed(2))),
        ids: [],
      };
      return { text: renderRecordedNet(range, {
        income: income.toFixed(2), expense: expense.toFixed(2), net: income.minus(expense).toFixed(2),
      }), ids: [] };
    }
    const title = `${label} · ${range}${filter}`;
    if (!count) return { text: botText("{0}\nTiada rekod sepadan. Cuba tempoh lain atau kata kunci yang lebih pendek.", title), ids: [] };
    if (focus === "simple" || focus === "reduce") {
      const lines = groups.map((row) => {
        const total = row._sum.amount!;
        const actual = row.type === "INCOME"
          ? botText("Ada {0} rekod pendapatan berjumlah {1}.", row._count._all, formatMyr(total.toFixed(2)))
          : botText("Ada {0} rekod belanja berjumlah {1}.", row._count._all, formatMyr(total.toFixed(2)));
        const difference = total.div(10).toDecimalPlaces(2);
        if (focus !== "reduce" || row.type !== "EXPENSE" || difference.isZero()) return actual;
        return actual + "\n\n" + botText("Contohnya, kalau belanja 10% kurang untuk tempoh yang sama panjang, anda boleh jimat kira-kira {0}. Jumlah belanja jadi {1}. Cuba cari satu belian pilihan yang boleh ditangguh. Kekalkan keperluan asas.", formatMyr(difference.toFixed(2)), formatMyr(total.minus(difference).toFixed(2)));
      });
      return { text: [title, ...lines].join("\n"), ids: [] };
    }
    const orderBy: Prisma.TransactionOrderByWithRelationInput[] = [{ occurredOn: "desc" }, { createdAt: "desc" }, { id: "desc" }];
    if (query.order !== "LATEST") orderBy.unshift({ amount: query.order === "LARGEST" ? "desc" : "asc" });
    const rows = await tx.transaction.findMany({
      where, orderBy, take: 5, select: { id: true, categoryId: true, amount: true, type: true, occurredOn: true, description: true, category: { select: { name: true } } },
    });
    if (focus === "why" && rows.length) {
      const first = rows[0];
      const type = first.type === "INCOME" ? botText("Pendapatan") : botText("Belanja");
      const total = groups.find((row) => row.type === first.type)!._sum.amount!;
      const explanation = botText("{0} terbesar ialah {1} pada {2}. Nilainya {3} daripada jumlah {4} ({5}%).",
        type, first.description, first.occurredOn.toISOString().slice(0, 10), formatMyr(first.amount.toFixed(2)),
        formatMyr(total.toFixed(2)), first.amount.times(100).div(total).toFixed(1));
      return { text: title + "\n" + explanation, ids: [first.id] };
    }
    const totals = groups.map((row) => {
      const amount = row._sum.amount!;
      return botText("Jumlah {0}: {1} · {2} rekod", row.type === "INCOME" ? botText("pendapatan") : botText("belanja"), formatMyr(amount.toFixed(2)), row._count._all) +
        (row._count._all > 1 ? botText(" · purata {0} setiap transaksi", formatMyr(amount.div(row._count._all).toFixed(2))) : "");
    });
    const order = query.order === "LATEST" ? botText("terkini") : query.order === "LARGEST" ? botText("terbesar") : botText("terkecil");
    const lines = rows.map((row, index) => `${index + 1}. ${row.description.replace(/\s+/g, " ")} · ${row.type === "INCOME" ? "+" : "−"}${formatMyr(row.amount.toFixed(2))} · ${botCategory(row.category.name, row.categoryId)} · ${row.occurredOn.toISOString().slice(0, 10)}`);
    const text = [title, ...totals, "", botText("{0} transaksi {1} daripada {2}:", rows.length, order, count), ...lines,
      "", botText("Balas dengan nombor untuk butiran, atau tanya ‘yang paling mahal?’ atau ‘bulan lepas pula?’.")].join("\n");
    return { text, ids: rows.map((row) => row.id) };
  }, { isolationLevel: "RepeatableRead" });
}

export async function findLedgerRecords(userId: string, sender: string, search: LedgerSearch) {
  const where: Prisma.TransactionWhereInput = "expenseDate" in search ? { type: "EXPENSE", occurredOn: parseDate(search.expenseDate) }
    : "ids" in search ? { id: { in: search.ids } }
    : "name" in search ? {
      description: { contains: search.name.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" },
      ...(search.occurredOn ? { occurredOn: parseDate(search.occurredOn) } : {}),
    } : {};
  return getDatabase().$transaction(async (tx) => {
    await authorizeTelegram(tx, userId, sender);
    const rows = await tx.transaction.findMany({
      where: { userId, ...where }, include: { category: { select: { name: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: "last" in search ? 1 : 11,
    });
    if ("ids" in search) {
      const ordered = new Map(rows.map((row) => [row.id, row]));
      return search.ids.flatMap((id) => { const row = ordered.get(id); return row ? [serializeLedgerRecord(row)] : []; });
    }
    return rows.map(serializeLedgerRecord);
  });
}

export async function proposeLedgerChange(userId: string, sender: string, id: string, change: LedgerChange["change"]) {
  return getDatabase().$transaction(async (tx) => {
    await authorizeTelegram(tx, userId, sender);
    const row = await tx.transaction.findFirst({ where: { id, userId }, include: { category: { select: { name: true } } } });
    if (!row) return { error: botText("Transaksi itu sudah tiada. Pilih rekod lain.") };
    if (row.billId && change.mode === "date" && !paymentDateSchema.safeParse(change.occurredOn).success) {
      return { error: botText("Tarikh bayaran tidak boleh selepas hari ini.") };
    }
    if (change.mode === "category" && !await tx.category.findFirst({
      where: { userId, id: change.categoryId, transactionType: row.type, name: change.categoryName }, select: { id: true },
    })) return { error: botText("Kategori mesti sepadan dengan jenis transaksi. Taip /kategori untuk melihat pilihan.") };
    if (change.mode !== "undo") return { operation: "change_transaction" as const, change, record: serializeLedgerRecord(row) };
    const restoration = await getBillRestoration(tx, userId, row);
    if (restoration.kind === "LEGACY") return { error: botText("Rekod lama ini tiada maklumat pautan bil yang diperlukan untuk undo dengan selamat.") };
    if (restoration.kind === "BILL_NAME_IN_USE") return { error: botText("Nama bil aktif ini sudah digunakan. Pilih nama lain atau jeda bil sedia ada.") };
    if (restoration.kind === "BILL_CHANGED") return { error: botText("Jadual bil sudah berubah selepas bayaran ini. Bayaran dan jadual perlu disemak bersama di DuitFlow.") };
    const restore = restoration.kind === "RESTORE"
      ? { name: restoration.name, dueOn: restoration.due.toISOString().slice(0, 10), version: restoration.version } : undefined;
    return { operation: "change_transaction" as const, change, record: serializeLedgerRecord(row), restore };
  });
}

function budgetKey(userId: string, categoryId: string, period: string) {
  const { start } = monthRange(period);
  return { userId, categoryId, year: start.getUTCFullYear(), month: start.getUTCMonth() + 1 };
}

export async function proposeBudget(userId: string, sender: string, categoryId: string, period: string, amount: string | null, activeDay?: string) {
  return getDatabase().$transaction(async (tx) => {
    await authorizeTelegram(tx, userId, sender);
    const category = await tx.category.findFirst({ where: { id: categoryId, userId, transactionType: "EXPENSE" }, select: { name: true } });
    if (!category) throw new TelegramAccessError();
    const row = await tx.budget.findFirst({ where: budgetKey(userId, categoryId, period) });
    const label = !row && activeDay ? await activeBudgetMonth(tx, userId, activeDay) ?? period : period;
    const plan = row ? null : await readIntegrated(tx, userId, label);
    const linked = plan?.limits.find(limit => limit.id === categoryId);
    if (plan && linked && (amount === null || plan.closeAmount !== null)) {
      return { error: botText("Had ini dipautkan kepada Bajet Bulanan. Semak Had Kategori di web.") };
    }
    if (amount === null) {
      return row ? { operation: "delete_budget" as const, categoryId, categoryName: category.name, period,
        id: row.id, amount: row.limitAmount.toFixed(2), updatedAt: row.updatedAt.toISOString() }
        : { error: botText("Tiada bajet {0} bagi {1}.", category.name, period) };
    }
    return {
      operation: "set_budget" as const, categoryId, categoryName: category.name, period: plan && linked ? plan.month : period, amount,
      linked: plan && linked ? { revision: plan.revision, amount: linked.limit, warningAt: linked.warningAt } : undefined,
      previous: row ? { id: row.id, amount: row.limitAmount.toFixed(2), updatedAt: row.updatedAt.toISOString() } : null,
    };
  });
}

export async function getNotificationSettings(userId: string, sender: string) {
  return getDatabase().$transaction(async (tx) => {
    const { id } = await authorizeTelegram(tx, userId, sender);
    const row = await tx.telegramConnection.findFirstOrThrow({
      where: { id, userId }, select: { ...notificationFields, notificationVersion: true },
    });
    return { version: row.notificationVersion, settings: notificationSettingsSchema.parse({
      billReminderDays: row.billReminderDays, budgetReminderPercent: row.budgetReminderPercent, weeklyDigestDay: row.weeklyDigestDay, spendingAlerts: row.spendingAlerts,
    } satisfies NotificationSettings) };
  });
}

type BillMutation = Extract<FinanceMutation, { operation: "manage_bill" }>;

export async function proposeBillChange(userId: string, sender: string, target: { id: string } | { name: string }, change: BillMutation["change"]) {
  return getDatabase().$transaction(async (tx) => {
    await authorizeTelegram(tx, userId, sender);
    const rows = await tx.recurringBill.findMany({
      where: { userId, ...("id" in target ? { id: target.id } : { name: literalMatch(target.name) }) },
      select: { id: true, name: true, amount: true, nextDueOn: true, version: true, active: true, completed: true },
      take: 2,
    });
    if (rows.length !== 1) return { error: rows.length ? botText("Ada beberapa bil dengan nama itu. Pilih nombor dari /bills atau semak di DuitFlow.") : botText("Bil itu tidak ditemui. Semak nama penuh bil.") };
    const [bill] = rows;
    if (change.mode !== "delete" && bill.completed) return { error: botText("Jadual bil ini sudah tamat.") };
    if ((change.mode === "pause" && !bill.active) || (change.mode === "resume" && bill.active)) {
      return { error: bill.active ? botText("Bil itu sudah aktif.") : botText("Bil itu sudah dijeda.") };
    }
    return { operation: "manage_bill" as const, id: bill.id, name: bill.name, active: bill.active, version: bill.version,
      nextDueOn: bill.nextDueOn.toISOString().slice(0, 10), amount: bill.amount.toFixed(2), change };
  });
}

async function lockCategory(tx: Tx, userId: string, id: string, name: string, type: Transaction["type"]) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Category" WHERE "id" = ${id} AND "userId" = ${userId}
    AND "transactionType"::text = ${type} AND "name" = ${name} FOR SHARE`;
  return rows.length === 1;
}

// The approval DAL has already locked and authorized this specific connection
// and consumed the pending action in this transaction.
export async function applyFinanceMutation(tx: Tx, userId: string, connectionId: string, payload: FinanceMutation) {
  const stale = { kind: "RECORD_CHANGED" as const };
  if (payload.operation === "wallet_movement") {
    if (!await postMovement(tx, userId, payload)) return stale;
    return { kind: "MANAGED" as const, message: botText("Rekod dompet disimpan. Tiada wang sebenar dipindahkan.") };
  }
  if (payload.operation === "open_debt") {
    const row = await createDebt(tx, userId, payload.debt, undefined, payload.wallet?.id);
    return { kind: "MANAGED" as const, message: botText("Hutang direkod · {0} · {1}", row.person, formatMyr(row.amount.toFixed(2))) };
  }
  if (payload.operation === "repay_debt") {
    const result = await recordRepayment(tx, userId, payload.id, payload.version, payload.amount, payload.paidOn, payload.wallet?.id);
    if (!result) return stale;
    return { kind: "MANAGED" as const, message: botText("Bayaran direkod · {0} · {1} · Baki {2}",
      result.person, formatMyr(result.payment.amount.toFixed(2)), formatMyr(result.remaining)) };
  }
  if (payload.operation === "planning_memory") {
    const prior = await tx.telegramConnection.findFirst({ where: { id: connectionId, userId, planningVersion: payload.version },
      select: { planningMemory: true } });
    if (!prior) return stale;
    const changed = await tx.telegramConnection.updateMany({
      where: { id: connectionId, userId, planningVersion: payload.version },
      data: { planningMemory: Object.keys(payload.next).length ? payload.next : Prisma.DbNull, planningVersion: { increment: 1 },
        ...((payload.field === "extendedChat" || payload.field === "all") && !payload.next.extendedChat ? { dialogue: null } : {}) },
    });
    if (changed.count) {
      if (payload.field === "all") await clearChatSavings(tx, userId);
      else await trackChatSaving(tx, userId, connectionId, planningSchema.parse(prior.planningMemory ?? {}), payload.next);
    }
    if (changed.count && payload.field === "language") {
      return { kind: "MANAGED" as const, language: payload.next.language, message: payload.next.language === "en"
        ? "Language set to English. Type /help for examples or /bahasa ms for Bahasa Melayu."
        : "Bahasa Melayu dipilih. Taip /help untuk contoh atau /language en untuk English." };
    }
    return changed.count ? { kind: "MANAGED" as const, message: payload.field === "all"
      ? botText("Semua memori perancangan dipadam. Rekod kewangan dan bil kekal.") : botText("Memori perancangan dikemas kini. Taip /memori untuk semak.") } : stale;
  }
  if (payload.operation === "set_notifications") {
    const saved = await tx.telegramConnection.updateMany({
      where: { id: connectionId, userId, notificationVersion: payload.version, ...payload.previous },
      data: { ...payload.next, notificationVersion: { increment: 1 } },
    });
    return saved.count ? { kind: "NOTIFICATIONS_SAVED" as const, settings: payload.next } : stale;
  }
  if (payload.operation === "create_category" || payload.operation === "manage_category") {
    const { category } = payload;
    const label = category.name;
    if (payload.operation === "create_category") {
      const saved = await tx.category.createMany({ data: { ...category, userId }, skipDuplicates: true });
      return saved.count ? { kind: "MANAGED" as const, message: botText("Kategori {0} ditambah.", label) } : stale;
    }
    const where = { id: payload.id, userId, ...category };
    if (payload.change.mode === "delete") {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Category" WHERE "id" = ${where.id} AND "userId" = ${userId} FOR UPDATE`;
      if (!locked.length) return stale;
      const removed = await tx.category.deleteMany({ where: { ...where, transactions: { none: {} }, budgets: { none: {} }, recurringBills: { none: {} } } });
      return { kind: "MANAGED" as const, message: removed.count ? botText("Kategori {0} dipadam.", label) : botText("Kategori masih digunakan atau sudah berubah. Tiada perubahan dibuat.") };
    }
    const name = payload.change.name;
    if (await tx.category.findFirst({ where: { userId, name, transactionType: category.transactionType } })) return stale;
    const saved = await tx.category.updateMany({ where, data: { name } });
    return saved.count ? { kind: "MANAGED" as const, message: botText("Kategori {0} ditukar kepada {1}.", label, name) } : stale;
  }
  if (payload.operation === "manage_bill") {
    const { id, version, name, active, change } = payload;
    const where = { userId, id, version, active, name, amount: new Decimal(payload.amount), nextDueOn: parseDate(payload.nextDueOn) };
    if (await tx.transaction.findFirst({ where: { userId, billId:id, billSettlement:"partial", billDueOn:where.nextDueOn },
      select:{ id:true } })) return stale;
    if (change.mode === "delete") {
      const removed = await tx.recurringBill.deleteMany({ where });
      return removed.count ? { kind: "MANAGED" as const, message: botText("Jadual bil {0} dipadam. Transaksi lama kekal.", name) } : stale;
    }
    if (change.mode === "resume" && await activeBillNameTaken(tx, userId, name, id)) return { kind: "BILL_NAME_IN_USE" as const };
    const saved = await tx.recurringBill.updateMany({
      where: { ...where, completed: false },
      data: { version: { increment: 1 }, ...(change.mode === "amount" ? { amount: new Decimal(change.amount) } : { active: change.mode === "resume" }) },
    });
    return saved.count ? { kind: "MANAGED" as const, message: botText("Bil {0} {1}.", name, change.mode === "pause" ? botText("dijeda") : change.mode === "resume" ? botText("diaktifkan") : botText("dikemas kini")) } : stale;
  }
  if (payload.operation === "set_budget" || payload.operation === "delete_budget") {
    const key = budgetKey(userId, payload.categoryId, payload.period);
    if (!await lockCategory(tx, userId, payload.categoryId, payload.categoryName, "EXPENSE")) return stale;
    const limitAmount = new Decimal(payload.amount);
    if (payload.operation === "delete_budget") {
      const removed = await tx.budget.deleteMany({ where: { ...key, id: payload.id, updatedAt: new Date(payload.updatedAt), limitAmount } });
      return removed.count ? { kind: "MANAGED" as const, message: botText("Bajet {0} bagi {1} dipadam. Transaksi kekal.", botCategory(payload.categoryName, payload.categoryId), payload.period) } : stale;
    }
    if (payload.linked) {
      if (payload.previous || !await writeMonthlyLimit(tx, userId, {
        period: payload.period, categoryId: payload.categoryId, revision: payload.linked.revision, limitAmount: payload.amount,
      })) return stale;
      return { kind: "BUDGET_SAVED" as const, label: botCategory(payload.categoryName, payload.categoryId), period: payload.period, amount: payload.amount };
    }
    if (!payload.previous && (await readIntegrated(tx, userId, payload.period))?.limits.some(row => row.id === payload.categoryId)) return stale;
    const saved = payload.previous
      ? await tx.budget.updateMany({
        where: { ...key, id: payload.previous.id, updatedAt: new Date(payload.previous.updatedAt), limitAmount: new Decimal(payload.previous.amount) },
        data: { limitAmount },
      })
      : await tx.budget.createMany({ data: { ...key, limitAmount }, skipDuplicates: true });
    return saved.count ? { kind: "BUDGET_SAVED" as const, label: botCategory(payload.categoryName, payload.categoryId), period: payload.period, amount: payload.amount } : stale;
  }
  const { record, change } = payload;
  const current = await lockLedgerRecord(tx, userId, record.id);
  if (!current || current.updatedAt.toISOString() !== record.updatedAt || !current.amount.eq(record.amount)
    || current.description !== record.description || current.occurredOn.toISOString().slice(0, 10) !== record.occurredOn
    || current.type !== record.type || current.categoryId !== record.categoryId) return stale;
  const where = { userId, id: record.id };
  if (!await lockCategory(tx, userId, record.categoryId, record.categoryName, record.type)) return stale;
  if (change.mode !== "undo") {
    if (change.mode === "edit" && (current.billSettlement === "partial" || current.billSettlement === "permanent")) return stale;
    if (current.billId && change.mode === "date" && !paymentDateSchema.safeParse(change.occurredOn).success) return stale;
    if (change.mode === "category" && !await lockCategory(tx, userId, change.categoryId, change.categoryName, record.type)) return stale;
    const data = change.mode === "edit" ? { amount: new Decimal(change.amount) }
      : change.mode === "date" ? { occurredOn: parseDate(change.occurredOn) }
      : change.mode === "rename" ? { description: change.description } : { categoryId: change.categoryId };
    const saved = await tx.transaction.update({ where, data: { ...data, updatedAt: nextLedgerTimestamp(current.updatedAt) }, include: { category: { select: { name: true } } } });
    return { kind: "TRANSACTION_EDITED" as const, ...serializeLedgerRecord(saved) };
  }
  if (current.billSettlement === "partial") {
    const latest = await getBillRestoration(tx, userId, current);
    if (latest.kind !== "RESTORE" || latest.version !== payload.restore?.version) return stale;
  } else if (current.billPaidVersion !== (payload.restore?.version ?? null)) return stale;
  const status = await restoreBillPayment(tx, userId, current);
  if (status === "BILL_NAME_IN_USE") return { kind: status };
  if (status !== "OK") return stale;
  await tx.transaction.delete({ where });
  return { kind: "TRANSACTION_UNDONE" as const, description: record.description, restore: payload.restore };
}
