import "server-only";
import { balance } from "@/lib/finance/debts";
import { recordSystemError } from "@/lib/admin/events";
import { planningSchema } from "./schemas";
import { botCategory, botText, withBotLanguage } from "@/lib/i18n/bot";
import type { Prisma } from "@/generated/prisma/client";
import { getDatabase } from "@/lib/db";
import { billsDueBetween } from "@/lib/finance/bill-schedule";
import { monthRange, parseDate, todayInMalaysia } from "@/lib/finance/dates";
import { budgetPercent, Decimal, formatMyr } from "@/lib/finance/money";
import { authorizeTelegram, TelegramAccessError } from "./access";
import { notificationFields } from "./records";
import type { NotificationSettings } from "./schemas";
import { sendMessage, TelegramTransportError, TELEGRAM_FETCH_TIMEOUT_MS } from "./transport";

type Tx = Prisma.TransactionClient;
type Connection = { id: string; userId: string; telegramUserId: string };
type Event = { eventKey: string; text: string; expiresAt: Date; debt?: { id: string; version: number } };

const expenses = (userId: string, start: Date, end: Date) => ({
  userId, type: "EXPENSE" as const, occurredOn: { gte: start, lt: end },
});
const isoDate = (date: Date) => date.toISOString().slice(0, 10);
const money = (amount: Decimal) => formatMyr(amount.toFixed(2));
function plusDays(date: Date, count: number) {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + count);
  return result;
}

async function readBudgetRows(tx: Tx, userId: string, month: string, today: Date) {
  const { start } = monthRange(month);
  const budgets = await tx.budget.findMany({
    where: { userId, year: start.getUTCFullYear(), month: start.getUTCMonth() + 1 },
    select: { id: true, categoryId: true, limitAmount: true, category: { select: { name: true } } },
    orderBy: { id: "asc" },
  });
  const totals = await tx.transaction.groupBy({
    by: ["categoryId"],
    where: { ...expenses(userId, start, plusDays(today, 1)), categoryId: { in: budgets.map((row) => row.categoryId) } },
    _sum: { amount: true },
  });
  const spent = new Map(totals.map((row) => [row.categoryId, row._sum.amount ?? new Decimal(0)]));
  return budgets.map((row) => ({ ...row, spent: spent.get(row.categoryId) ?? new Decimal(0) }));
}

async function readUpcomingBills(tx: Tx, userId: string, start: Date, end: Date) {
  const schedules = await tx.recurringBill.findMany({
    where: { userId, active: true, completed: false, nextDueOn: { lt: end } },
    select: { id: true, name: true, amount: true, nextDueOn: true, cadence: true,
      dayOfMonth: true, paymentLimit: true, paymentsMade: true, endsOn: true },
  });
  return schedules.flatMap((bill) => billsDueBetween(bill, start, end).map((nextDueOn) =>
    ({ id: bill.id, name: bill.name, amount: bill.amount, nextDueOn })))
    .sort((a, b) => a.nextDueOn.getTime() - b.nextDueOn.getTime() || a.id.localeCompare(b.id));
}

async function readWeeklySpending(tx: Tx, userId: string, start: Date, end: Date) {
  const rows = await tx.transaction.groupBy({
    by: ["categoryId"], where: expenses(userId, start, end), _sum: { amount: true },
    orderBy: [{ _sum: { amount: "desc" } }, { categoryId: "asc" }],
  });
  const total = rows.reduce((sum, row) => sum.plus(row._sum.amount ?? 0), new Decimal(0));
  const top = rows[0];
  const category = top ? await tx.category.findFirst({ where: { id: top.categoryId, userId }, select: { name: true } }) : null;
  return { total, top: top?._sum.amount && category ? `${botCategory(category.name, top.categoryId)} · ${money(top._sum.amount)}` : botText("Tiada belanja direkod") };
}

// Compare the same number of Malaysian calendar days, even across February.
// Prefer a specific recurring description when its increase ties the category.
async function spendingSpike(tx: Tx, userId: string, month: string, today: Date): Promise<Event | undefined> {
  const { start, end } = monthRange(month);
  const previous = new Date(start);
  previous.setUTCMonth(previous.getUTCMonth() - 1);
  const days = Math.min(today.getUTCDate(), plusDays(start, -1).getUTCDate());
  async function totals(from: Date) {
    const rows = await tx.transaction.groupBy({
      by: ["description", "categoryId"], where: expenses(userId, from, plusDays(from, days)), _sum: { amount: true },
    });
    const values = new Map<string, Decimal>();
    for (const row of rows) {
      const label = row.description.trim().replace(/\s+/g, " ").toLowerCase();
      for (const key of [`item:${label}`, `category:${row.categoryId}`]) {
        values.set(key, (values.get(key) ?? new Decimal(0)).plus(row._sum.amount ?? 0));
      }
    }
    return values;
  }
  const prior = await totals(previous);
  const current = await totals(start);
  let top: { key: string; diff: Decimal; before: Decimal; amount: Decimal } | undefined;
  for (const [key, amount] of current) {
    const before = prior.get(key);
    if (!before?.gt(0)) continue;
    const diff = amount.minus(before);
    if (diff.lt(50) || diff.times(2).lt(before)) continue;
    if (!top || diff.gt(top.diff) || (diff.eq(top.diff) && key.startsWith("item:") && !top.key.startsWith("item:"))) {
      top = { key, diff, before, amount };
    }
  }
  if (!top) return;
  const label = top.key.startsWith("item:") ? top.key.slice(5, 85)
    : (await tx.category.findFirst({ where: { userId, id: top.key.slice(9) }, select: { name: true } }))?.name;
  if (!label) return;
  return {
    eventKey: `spike:${month}`, expiresAt: plusDays(end, 14),
    text: [botText("Belanja meningkat · {0}", top.key.startsWith("category:") ? botCategory(label, top.key.slice(9)) : label),
      botText("Hari 1–{0} · {1} berbanding {2}", days, isoDate(previous).slice(0, 7), month),
      botText("{0} → {1} · naik {2} ({3}%)", money(top.before), money(top.amount), money(top.diff), top.diff.times(100).div(top.before).toFixed(1)),
      botText("Semak /carta atau hentikan amaran dengan /amaran off.")].join("\n"),
  };
}

async function collectEvents(tx: Tx, userId: string, settings: NotificationSettings, today: Date, connectionId: string): Promise<Event[]> {
  const events: Event[] = [];
  const debts = await tx.debt.findMany({ where: { userId, reminderConnectionId: connectionId, dueOn: today },
    include: { payments: { where: { userId } } } });
  for (const d of debts) {
    const remaining = balance(d);
    if (remaining.gt(0)) events.push({
      eventKey: `debt:${d.id}:${isoDate(today)}`, expiresAt: plusDays(today, 14),
      debt: { id: d.id, version: d.version },
      text: [botText("Hutang matang hari ini"), botText(d.receivable ? "Saya terima" : "Saya bayar"), d.person, money(remaining)].join(" · "),
    });
  }
  const month = isoDate(today).slice(0, 7);
  const day = today.getUTCDay() || 7;
  const wantsDigest = settings.weeklyDigestDay !== null && day >= settings.weeklyDigestDay;
  const budgets = wantsDigest || settings.budgetReminderPercent !== null ? await readBudgetRows(tx, userId, month, today) : [];
  const reminderDays = settings.billReminderDays === null ? 0 : settings.billReminderDays + 1;
  const horizon = Math.max(reminderDays, wantsDigest ? 7 : 0);
  const occurrences = horizon ? await readUpcomingBills(tx, userId, today, plusDays(today, horizon)) : [];
  if (settings.billReminderDays !== null) {
    const end = plusDays(today, reminderDays);
    for (const bill of occurrences) {
      if (bill.nextDueOn >= end) break;
      const due = isoDate(bill.nextDueOn);
      events.push({ eventKey: `bill:${bill.id}:${due}`, expiresAt: plusDays(bill.nextDueOn, 31),
        text: botText("Peringatan bil\n{0} · {1} · matang {2}", bill.name, money(bill.amount), due) });
    }
  }
  if (settings.budgetReminderPercent !== null) {
    for (const budget of budgets) {
      const percent = budget.spent.times(100).div(budget.limitAmount);
      if (percent.lt(settings.budgetReminderPercent)) continue;
      events.push({ eventKey: `budget:${budget.id}:${month}`, expiresAt: plusDays(monthRange(month).end, 14),
        text: botText("Peringatan bajet · {0}\n{1} · {2}% daripada had\n{3} / {4} · Baki {5}", month, botCategory(budget.category.name, budget.categoryId), budgetPercent(percent), money(budget.spent), money(budget.limitAmount), money(budget.limitAmount.minus(budget.spent))) });
    }
  }
  if (settings.spendingAlerts) {
    const spike = await spendingSpike(tx, userId, month, today);
    if (spike) events.push(spike);
  }
  if (wantsDigest) {
    const monday = plusDays(today, 1 - day);
    const start = plusDays(monday, -7);
    const spending = await readWeeklySpending(tx, userId, start, monday);
    const end = plusDays(today, 7);
    const upcoming = occurrences.filter((bill) => bill.nextDueOn < end);
    const remaining = budgets.slice(0, 10).map((row) => `• ${botCategory(row.category.name, row.categoryId)}: ${money(row.limitAmount.minus(row.spent))}`);
    const bills = upcoming.slice(0, 10).map((bill) => `• ${bill.name} · ${money(bill.amount)} · ${isoDate(bill.nextDueOn)}`);
    events.push({
      eventKey: `week:${isoDate(monday)}`, expiresAt: plusDays(monday, 21),
      text: [
        botText("Ringkasan mingguan · {0} hingga {1}", isoDate(start), isoDate(plusDays(monday, -1))),
        botText("Jumlah belanja direkod: {0}", money(spending.total)),
        botText("Kategori tertinggi: {0}", spending.top),
        botText("Baki bajet {0} setakat {1}", month, isoDate(today)), ...(remaining.length ? remaining : [botText("Tiada bajet bulan ini.")]),
        botText("Bil dalam 7 hari"), ...(bills.length ? bills : [botText("Tiada bil akan datang.")]),
        ...(budgets.length > 10 || upcoming.length > 10 ? [botText("Lihat senarai penuh di DuitFlow.")] : []),
      ].join("\n"),
    });
  }
  return events;
}

async function scopedConnection(tx: Tx, connection: Connection) {
  const { id } = await authorizeTelegram(tx, connection.userId, connection.telegramUserId);
  if (id !== connection.id) throw new TelegramAccessError();
  return tx.telegramConnection.findFirstOrThrow({
    where: { id, userId: connection.userId }, select: { ...notificationFields, notificationVersion: true, planningMemory: true },
  });
}

async function claimDelivery(connection: Connection, version: number, event: Event, now: Date) {
  return getDatabase().$transaction(async (tx) => {
    if ((await scopedConnection(tx, connection)).notificationVersion !== version) return null;
    if (event.debt && !await tx.debt.findFirst({ where: {
      ...event.debt, userId: connection.userId, reminderConnectionId: connection.id,
    } })) return null;
    const key = { connectionId: connection.id, eventKey: event.eventKey };
    const created = await tx.telegramDelivery.createMany({
      data: { ...key, expiresAt: event.expiresAt }, skipDuplicates: true,
    });
    if (created.count) return 1;
    const previous = await tx.telegramDelivery.findFirst({
      where: { ...key, retryAt: { lte: now }, attempts: { lt: 3 } }, select: { attempts: true },
    });
    if (!previous) return null;
    await tx.telegramDelivery.update({ where: { connectionId_eventKey: key }, data: { retryAt: null, attempts: { increment: 1 } } });
    return previous.attempts + 1;
  });
}

async function sendClaimedEvent(connection: Connection, version: number, event: Event, now: Date, attempt: number) {
  const current = await getDatabase().telegramConnection.findFirst({
    where: { ...connection, notificationVersion: version, user: { isDemo: false, suspended: false } }, select: { id: true },
  });
  if (!current || !await getDatabase().systemSettings.count({ where: { id: 1, telegramEnabled: true, maintenance: false } })) return "skipped";
  try {
    await sendMessage(connection.telegramUserId, event.text);
    return "sent";
  } catch (error) {
    // A timeout may mean Telegram already delivered. Only an explicit rate
    // limit is proof of rejection, so only that response reopens a claim.
    if (error instanceof TelegramTransportError && error.retryAfterSeconds && attempt < 3) {
      await getDatabase().telegramDelivery.updateMany({
        where: { connectionId: connection.id, eventKey: event.eventKey, attempts: attempt, connection: { userId: connection.userId } },
        data: { retryAt: new Date(now.getTime() + error.retryAfterSeconds * 1000) },
      });
    }
    await recordSystemError("DELIVERY_FAILED");
    return "failed";
  }
}

export async function runTelegramNotifications(now = new Date()) {
  const db = getDatabase();
  const today = parseDate(todayInMalaysia(now));
  const summary = { sent: 0, failed: 0, truncated: false };
  const deadline = performance.now() + 48_000;
  const hasTime = () => performance.now() + TELEGRAM_FETCH_TIMEOUT_MS < deadline;
  // The daily job also sweeps expired web undo snapshots, independently of bot opt-in.
  await db.$executeRaw`DELETE FROM "TransactionUndo" WHERE "expiresAt" <= now() AND "token" IN (
    SELECT "token" FROM "TransactionUndo" WHERE "expiresAt" <= now() ORDER BY "expiresAt" LIMIT 500
  )`;
  await db.$executeRaw`DELETE FROM "TelegramDelivery" WHERE ("connectionId", "eventKey") IN (
    SELECT "connectionId", "eventKey" FROM "TelegramDelivery" WHERE "expiresAt" < ${now} LIMIT 500
  )`;
  let cursor = "";
  while (hasTime()) {
    if (!await db.systemSettings.count({ where: { id: 1, telegramEnabled: true, maintenance: false } })) return summary;
    // This scan discovers opted-in identities only. Each account's data and
    // delivery claims are read under the same connection authorization as chat.
    const connections = await db.telegramConnection.findMany({
      where: { id: { gt: cursor }, user: { isDemo: false, suspended: false }, OR: [
        { billReminderDays: { not: null } }, { budgetReminderPercent: { not: null } }, { weeklyDigestDay: { not: null } }, { spendingAlerts: true },
        { user: { debts: { some: { dueOn: today, reminderConnectionId: { not: null } } } } },
      ] },
      select: { id: true, userId: true, telegramUserId: true }, orderBy: { id: "asc" }, take: 50,
    });
    if (!connections.length) return summary;
    for (const connection of connections) {
      if (!hasTime()) break;
      try {
        const { version, events } = await db.$transaction(async (tx) => {
          const settings = await scopedConnection(tx, connection);
          const language = planningSchema.safeParse(settings.planningMemory).data?.language ?? "ms";
          const events = await withBotLanguage(language, () => collectEvents(tx, connection.userId, settings, today, connection.id));
          return { version: settings.notificationVersion, events };
        }, { isolationLevel: "RepeatableRead" });
        for (const event of events) {
          if (!hasTime()) break;
          const attempt = await claimDelivery(connection, version, event, now);
          if (attempt === null) continue;
          const status = await sendClaimedEvent(connection, version, event, now, attempt);
          if (status !== "skipped") summary[status]++;
        }
      } catch (error) {
        if (!(error instanceof TelegramAccessError)) throw error;
      }
      cursor = connection.id;
    }
  }
  return { ...summary, truncated: true };
}
