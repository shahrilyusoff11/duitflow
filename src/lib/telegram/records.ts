import "server-only";
import { Prisma, type Transaction } from "@/generated/prisma/client";
import { getDatabase } from "@/lib/db";
import { getBillRestoration, lockLedgerRecord, nextLedgerTimestamp, restoreBillPayment } from "@/lib/finance/bill-payments";
import { paymentDateSchema } from "@/lib/finance/validation";
import { monthRange, parseDate } from "@/lib/finance/dates";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { historySchema, type HistoryQuery } from "@/lib/ai/schemas";
import { renderRecordedNet } from "@/lib/ai/render";
import { authorizeTelegram, TelegramAccessError } from "./access";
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

export async function searchHistory(userId: string, sender: string, input: HistoryQuery) {
  const query = historySchema.parse(input);
  return getDatabase().$transaction(async (tx) => {
    await authorizeTelegram(tx, userId, sender);
    const category = query.categoryName && await tx.category.findFirst({
      where: { userId, name: query.categoryName, transactionType: query.type ?? "EXPENSE" }, select: { id: true },
    });
    if (query.categoryName && !category) return { text: "Kategori tidak ditemui. Taip /kategori dan pilih nama yang sepadan.", ids: [] };
    const where: Prisma.TransactionWhereInput = {
      userId, type: query.type, occurredOn: { gte: parseDate(query.from), lte: parseDate(query.to) },
      ...(category ? { categoryId: category.id } : {}),
      ...(query.keyword ? { description: { contains: query.keyword.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } } : {}),
    };
    const groups = await tx.transaction.groupBy({ by: ["type"], where, _sum: { amount: true }, _count: { _all: true } });
    const count = groups.reduce((sum, group) => sum + group._count._all, 0);
    const range = query.from === query.to ? query.from : `${query.from} hingga ${query.to}`;
    if (query.view === "NET") {
      const sum = (type: "INCOME" | "EXPENSE") => groups.find((row) => row.type === type)?._sum.amount ?? new Decimal(0);
      const income = sum("INCOME"), expense = sum("EXPENSE");
      return { text: renderRecordedNet(range, {
        income: income.toFixed(2), expense: expense.toFixed(2), net: income.minus(expense).toFixed(2),
      }), ids: [] };
    }
    const filter = query.keyword ? ` · keterangan “${query.keyword}”` : query.categoryName ? ` · ${query.categoryName}` : "";
    const label = query.type === "INCOME" ? "Pendapatan" : query.type === "EXPENSE" ? "Belanja" : "Transaksi";
    const title = `${label} · ${range}${filter}`;
    if (!count) return { text: `${title}\nTiada rekod sepadan. Cuba tempoh lain atau kata kunci yang lebih pendek.`, ids: [] };
    const orderBy: Prisma.TransactionOrderByWithRelationInput[] = [{ occurredOn: "desc" }, { createdAt: "desc" }, { id: "desc" }];
    if (query.order !== "LATEST") orderBy.unshift({ amount: query.order === "LARGEST" ? "desc" : "asc" });
    const rows = await tx.transaction.findMany({
      where, orderBy, take: 5, select: { id: true, amount: true, type: true, occurredOn: true, description: true, category: { select: { name: true } } },
    });
    const totals = groups.map((row) => {
      const amount = row._sum.amount!;
      return `Jumlah ${row.type === "INCOME" ? "pendapatan" : "belanja"}: ${formatMyr(amount.toFixed(2))} · ${row._count._all} rekod` +
        (row._count._all > 1 ? ` · purata ${formatMyr(amount.div(row._count._all).toFixed(2))} setiap transaksi` : "");
    });
    const order = query.order === "LATEST" ? "terkini" : query.order === "LARGEST" ? "terbesar" : "terkecil";
    const lines = rows.map((row, index) => `${index + 1}. ${row.description.replace(/\s+/g, " ")} · ${row.type === "INCOME" ? "+" : "−"}${formatMyr(row.amount.toFixed(2))} · ${row.category.name} · ${row.occurredOn.toISOString().slice(0, 10)}`);
    const text = [title, ...totals, "", `${rows.length} transaksi ${order} daripada ${count}:`, ...lines,
      "", "Balas dengan nombor untuk butiran, atau tanya ‘yang paling mahal?’ atau ‘bulan lepas pula?’."].join("\n");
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
    if (!row) return { error: "Transaksi itu sudah tiada. Pilih rekod lain." };
    if (row.billId && change.mode === "date" && !paymentDateSchema.safeParse(change.occurredOn).success) {
      return { error: "Tarikh bayaran tidak boleh selepas hari ini." };
    }
    if (change.mode === "category" && !await tx.category.findFirst({
      where: { userId, id: change.categoryId, transactionType: row.type, name: change.categoryName }, select: { id: true },
    })) return { error: "Kategori mesti sepadan dengan jenis transaksi. Taip /kategori untuk melihat pilihan." };
    if (change.mode !== "undo") return { operation: "change_transaction" as const, change, record: serializeLedgerRecord(row) };
    const restoration = await getBillRestoration(tx, userId, row);
    if (restoration.kind === "LEGACY") return { error: "Rekod lama ini tiada maklumat pautan bil yang diperlukan untuk undo dengan selamat." };
    if (restoration.kind === "BILL_CHANGED") return { error: "Jadual bil sudah berubah selepas bayaran ini. Bayaran dan jadual perlu disemak bersama di DuitFlow." };
    const restore = restoration.kind === "RESTORE"
      ? { name: restoration.name, dueOn: restoration.due.toISOString().slice(0, 10), version: restoration.version } : undefined;
    return { operation: "change_transaction" as const, change, record: serializeLedgerRecord(row), restore };
  });
}

function budgetKey(userId: string, categoryId: string, period: string) {
  const { start } = monthRange(period);
  return { userId, categoryId, year: start.getUTCFullYear(), month: start.getUTCMonth() + 1 };
}

export async function proposeBudget(userId: string, sender: string, categoryId: string, period: string, amount: string | null) {
  return getDatabase().$transaction(async (tx) => {
    await authorizeTelegram(tx, userId, sender);
    const category = await tx.category.findFirst({ where: { id: categoryId, userId, transactionType: "EXPENSE" }, select: { name: true } });
    if (!category) throw new TelegramAccessError();
    const row = await tx.budget.findFirst({ where: budgetKey(userId, categoryId, period) });
    if (amount === null) {
      return row ? { operation: "delete_budget" as const, categoryId, categoryName: category.name, period,
        id: row.id, amount: row.limitAmount.toFixed(2), updatedAt: row.updatedAt.toISOString() }
        : { error: `Tiada bajet ${category.name} bagi ${period}.` };
    }
    return {
      operation: "set_budget" as const, categoryId, categoryName: category.name, period, amount,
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
      where: { userId, ...("id" in target ? { id: target.id } : { name: { equals: target.name, mode: "insensitive" } }) },
      select: { id: true, name: true, amount: true, nextDueOn: true, version: true, active: true, completed: true },
      take: 2,
    });
    if (rows.length !== 1) return { error: rows.length ? "Ada beberapa bil dengan nama itu. Pilih nombor dari /bills atau semak di DuitFlow." : "Bil itu tidak ditemui. Semak nama penuh bil." };
    const [bill] = rows;
    if (change.mode !== "delete" && bill.completed) return { error: "Jadual bil ini sudah tamat." };
    if ((change.mode === "pause" && !bill.active) || (change.mode === "resume" && bill.active)) {
      return { error: bill.active ? "Bil itu sudah aktif." : "Bil itu sudah dijeda." };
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
  if (payload.operation === "planning_memory") {
    const changed = await tx.telegramConnection.updateMany({
      where: { id: connectionId, userId, planningVersion: payload.version },
      data: { planningMemory: Object.keys(payload.next).length ? payload.next : Prisma.DbNull, planningVersion: { increment: 1 },
        ...((payload.field === "extendedChat" || payload.field === "all") && !payload.next.extendedChat ? { dialogue: null } : {}) },
    });
    return changed.count ? { kind: "MANAGED" as const, message: payload.field === "all"
      ? "Semua memori perancangan dipadam. Rekod kewangan dan bil kekal." : "Memori perancangan dikemas kini. Taip /memori untuk semak." } : stale;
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
      return saved.count ? { kind: "MANAGED" as const, message: `Kategori ${label} ditambah.` } : stale;
    }
    const where = { id: payload.id, userId, ...category };
    if (payload.change.mode === "delete") {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Category" WHERE "id" = ${where.id} AND "userId" = ${userId} FOR UPDATE`;
      if (!locked.length) return stale;
      const removed = await tx.category.deleteMany({ where: { ...where, transactions: { none: {} }, budgets: { none: {} }, recurringBills: { none: {} } } });
      return { kind: "MANAGED" as const, message: removed.count ? `Kategori ${label} dipadam.` : "Kategori masih digunakan atau sudah berubah. Tiada perubahan dibuat." };
    }
    const name = payload.change.name;
    if (await tx.category.findFirst({ where: { userId, name, transactionType: category.transactionType } })) return stale;
    const saved = await tx.category.updateMany({ where, data: { name } });
    return saved.count ? { kind: "MANAGED" as const, message: `Kategori ${label} ditukar kepada ${name}.` } : stale;
  }
  if (payload.operation === "manage_bill") {
    const { id, version, name, active, change } = payload;
    const where = { userId, id, version, active, name, amount: new Decimal(payload.amount), nextDueOn: parseDate(payload.nextDueOn) };
    if (change.mode === "delete") {
      const removed = await tx.recurringBill.deleteMany({ where });
      return removed.count ? { kind: "MANAGED" as const, message: `Jadual bil ${name} dipadam. Transaksi lama kekal.` } : stale;
    }
    const saved = await tx.recurringBill.updateMany({
      where: { ...where, completed: false },
      data: { version: { increment: 1 }, ...(change.mode === "amount" ? { amount: new Decimal(change.amount) } : { active: change.mode === "resume" }) },
    });
    return saved.count ? { kind: "MANAGED" as const, message: `Bil ${name} ${change.mode === "pause" ? "dijeda" : change.mode === "resume" ? "diaktifkan" : "dikemas kini"}.` } : stale;
  }
  if (payload.operation === "set_budget" || payload.operation === "delete_budget") {
    const key = budgetKey(userId, payload.categoryId, payload.period);
    if (!await lockCategory(tx, userId, payload.categoryId, payload.categoryName, "EXPENSE")) return stale;
    const limitAmount = new Decimal(payload.amount);
    if (payload.operation === "delete_budget") {
      const removed = await tx.budget.deleteMany({ where: { ...key, id: payload.id, updatedAt: new Date(payload.updatedAt), limitAmount } });
      return removed.count ? { kind: "MANAGED" as const, message: `Bajet ${payload.categoryName} bagi ${payload.period} dipadam. Transaksi kekal.` } : stale;
    }
    const saved = payload.previous
      ? await tx.budget.updateMany({
        where: { ...key, id: payload.previous.id, updatedAt: new Date(payload.previous.updatedAt), limitAmount: new Decimal(payload.previous.amount) },
        data: { limitAmount },
      })
      : await tx.budget.createMany({ data: { ...key, limitAmount }, skipDuplicates: true });
    return saved.count ? { kind: "BUDGET_SAVED" as const, label: payload.categoryName, period: payload.period, amount: payload.amount } : stale;
  }
  const { record, change } = payload;
  const current = await lockLedgerRecord(tx, userId, record.id);
  if (!current || current.updatedAt.toISOString() !== record.updatedAt || !current.amount.eq(record.amount)
    || current.description !== record.description || current.occurredOn.toISOString().slice(0, 10) !== record.occurredOn
    || current.type !== record.type || current.categoryId !== record.categoryId) return stale;
  const where = { userId, id: record.id };
  if (!await lockCategory(tx, userId, record.categoryId, record.categoryName, record.type)) return stale;
  if (change.mode !== "undo") {
    if (current.billId && change.mode === "date" && !paymentDateSchema.safeParse(change.occurredOn).success) return stale;
    if (change.mode === "category" && !await lockCategory(tx, userId, change.categoryId, change.categoryName, record.type)) return stale;
    const data = change.mode === "edit" ? { amount: new Decimal(change.amount) }
      : change.mode === "date" ? { occurredOn: parseDate(change.occurredOn) }
      : change.mode === "rename" ? { description: change.description } : { categoryId: change.categoryId };
    const saved = await tx.transaction.update({ where, data: { ...data, updatedAt: nextLedgerTimestamp(current.updatedAt) }, include: { category: { select: { name: true } } } });
    return { kind: "TRANSACTION_EDITED" as const, ...serializeLedgerRecord(saved) };
  }
  if (current.billPaidVersion !== (payload.restore?.version ?? null)
    || !await restoreBillPayment(tx, userId, current)) return stale;
  await tx.transaction.delete({ where });
  return { kind: "TRANSACTION_UNDONE" as const, description: record.description, restore: payload.restore };
}
