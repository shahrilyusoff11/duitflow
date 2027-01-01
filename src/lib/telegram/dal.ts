import "server-only";
import { sameSnapshot, snapshot, walletBook } from "@/lib/finance/wallet-core";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { Prisma, type TelegramAiMode } from "@/generated/prisma/client";
import { allowsTelegramAi, superAdminMatch } from "@/lib/auth/access";
import { requireUser, AccessError } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db";
import { dialogueLimits, interpretationLimits } from "@/lib/config/ai";
import { getTelegramConfig } from "@/lib/config/telegram";
import { matchedMonthRanges, monthRange, parseDate, shiftMonth, todayInMalaysia } from "@/lib/finance/dates";
import { literalMatch, transactionKey } from "@/lib/finance/duplicates";
import { budgetPercent, Decimal } from "@/lib/finance/money";
import { readIntegrated } from "@/lib/finance/monthly-read";
import { activeBudgetMonth } from "@/lib/finance/budget-cycles";
import { clearChatSavings } from "@/lib/finance/monthly-sources";
import { categoryUpdate, readBotLimits } from "./monthly";
import { idSchema, monthSchema, transactionSchema } from "@/lib/finance/validation";
import { botCategory, botLanguage } from "@/lib/i18n/bot";
import { readLanguage } from "@/lib/i18n/language";
import { pendingClarificationSchema, pendingProposalSchema, type Proposal } from "./schemas";
import { financeQuerySchema, financeTopicSchema, type DetailOffer } from "@/lib/ai/schemas";
import { matchCategory } from "@/lib/ai/interpret";
import { billAfterPayment, billForecastWindow, billScheduleLabel } from "@/lib/finance/bill-schedule";
import { amountsDue, PaymentMatch, activeBillNameTaken, saveBillPayment } from "@/lib/finance/bill-payments";
import { authorizeTelegram, lockUser, telegramId, TelegramAccessError } from "./access";
import { applyFinanceMutation } from "./records";
import { editedSearch, latestFinanceTurn, superseded, turnFields } from "./turn";

export { TelegramAccessError } from "./access";
const linkToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const actionId = z.uuid();
const ttl = 10 * 60 * 1000;
type Tx = Prisma.TransactionClient;

async function authorizeBrowser(userId: string) {
  await requireUser(userId);
  idSchema.parse(userId);
}

export async function getTelegramSettings(userId: string) {
  await authorizeBrowser(userId);
  const row = await getDatabase().telegramConnection.findUnique({ where: { userId }, select: { telegramUserId: true, linkedAt: true } });
  return { telegramUserId: row?.telegramUserId ?? null, linkedAt: row?.linkedAt.toISOString() ?? null };
}

export async function createLinkToken(userId: string) {
  await authorizeBrowser(userId);
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + ttl);
  await getDatabase().$transaction(async (tx) => {
    const user = await lockUser(tx, userId);
    if (!user || user.isDemo) throw new AccessError("FORBIDDEN");
    if (await tx.telegramConnection.findUnique({ where: { userId }, select: { id: true } })) throw new AccessError("FORBIDDEN");
    await tx.telegramLinkToken.updateMany({ where: { userId, consumedAt: null }, data: { consumedAt: new Date(), pendingTelegramUserId: null } });
    await tx.telegramLinkToken.create({ data: { userId, hashedToken: hashToken(token), expiresAt } });
  });
  // The raw bearer token is returned once, never stored, logged or put in a URL
  // in this app. Only the user's explicit Telegram deep link contains it.
  return { token, expiresAt: expiresAt.toISOString() };
}

function hashToken(token: string) { return createHash("sha256").update(token).digest("hex"); }

function linkCode(hash: string, sender: string) {
  const { webhookSecret } = getTelegramConfig(process.env);
  return createHmac("sha256", webhookSecret).update(`telegram-link-confirmation:${hash}:${sender}`).digest().subarray(0, 12).toString("base64url");
}

export async function redeemLinkToken(token: string, sender: string): Promise<{ code: string } | "INVALID" | "CONFLICT"> {
  if (!linkToken.safeParse(token).success || !telegramId.safeParse(sender).success) return "INVALID";
  const hashedToken = hashToken(token);
  return getDatabase().$transaction(async (tx) => {
    const owner = await tx.telegramLinkToken.findUnique({ where: { hashedToken }, select: { userId: true } });
    if (!owner) return "INVALID";
    const user = await lockUser(tx, owner.userId);
    const row = await tx.telegramLinkToken.findUnique({ where: { hashedToken } });
    const now = new Date();
    if (!user || user.isDemo || !row || row.consumedAt || row.expiresAt <= now) return "INVALID";
    const existing = await tx.telegramConnection.findFirst({ where: { OR: [{ userId: row.userId }, { telegramUserId: sender }] }, select: { id: true } });
    if (existing || (row.pendingTelegramUserId && row.pendingTelegramUserId !== sender)) return "CONFLICT";
    if (!row.pendingTelegramUserId) await tx.telegramLinkToken.update({ where: { id: row.id }, data: { pendingTelegramUserId: sender } });
    return { code: linkCode(hashedToken, sender) };
  });
}

export async function confirmTelegramLink(userId: string, input: unknown): Promise<boolean> {
  await authorizeBrowser(userId);
  const code = z.string().trim().regex(/^[A-Za-z0-9_-]{16}$/).parse(input);
  try {
    return await getDatabase().$transaction(async (tx) => {
      const user = await lockUser(tx, userId);
      const now = new Date();
      if (!user || user.isDemo) return false;
      const row = await tx.telegramLinkToken.findFirst({ where: { userId, consumedAt: null, expiresAt: { gt: now }, pendingTelegramUserId: { not: null } } });
      const sender = row?.pendingTelegramUserId;
      if (!row || !sender || !timingSafeEqual(Buffer.from(code), Buffer.from(linkCode(row.hashedToken, sender)))) return false;
      await tx.telegramConnection.create({ data: { userId, telegramUserId: sender, planningMemory:{language:"en"} } });
      await tx.telegramLinkToken.updateMany({ where: { userId, consumedAt: null }, data: { consumedAt: now, pendingTelegramUserId: null } });
      return true;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return false;
    throw error;
  }
}

export async function unlinkTelegram(userId: string) {
  await authorizeBrowser(userId);
  await getDatabase().$transaction(async (tx) => {
    if (!await lockUser(tx, userId, true)) throw new AccessError("UNAUTHENTICATED");
    await tx.pendingTelegramAction.updateMany({ where: { userId, consumedAt: null }, data: { consumedAt: new Date(), payload: Prisma.JsonNull } });
    await tx.telegramLinkToken.updateMany({ where: { userId, consumedAt: null }, data: { consumedAt: new Date(), pendingTelegramUserId: null } });
    await tx.debt.updateMany({ where: { userId, reminderConnectionId: { not: null } },
      data: { reminderConnectionId: null, version: { increment: 1 } } });
    await clearChatSavings(tx, userId);
    await tx.telegramConnection.deleteMany({ where: { userId } });
  });
}

// The only identity lookup before a userId exists. The sender comes from the
// secret-authenticated private Telegram update, never from a browser form.
export async function resolveTelegramUser(sender: string) {
  telegramId.parse(sender);
  // Project just the language preference, never the financial planning profile.
  const [connection] = await getDatabase().$queryRaw<Array<{
    id: string; connectionId: string; language: string | null; assistant: boolean; freeChat: boolean; walletsEnabled: boolean;
    aiMode: TelegramAiMode; admin: boolean;
  }>>`
    SELECT c."userId" AS "id", c."id" AS "connectionId", c."planningMemory"->>'language' AS "language",
      s."aiMode", ${superAdminMatch()} AS "admin", u."deepseekAssistantEnabled" AS "assistant",
      u."deepseekFreeChatEnabled" AS "freeChat", u."walletsEnabled"
    FROM "TelegramConnection" c JOIN "User" u ON u."id" = c."userId"
    CROSS JOIN "SystemSettings" s
    WHERE c."telegramUserId" = ${sender} AND NOT u."isDemo" AND NOT u."suspended"
      AND s."id" = 1 AND s."telegramEnabled" AND NOT s."maintenance"`;
  if (!connection) return null;
  const { admin, aiMode, assistant, freeChat, language, ...identity } = connection;
  const aiEnabled = allowsTelegramAi(aiMode, admin);
  return { ...identity, language: readLanguage(language ?? "ms"), aiEnabled, assistant: aiEnabled && assistant, freeChat: aiEnabled && freeChat };
}

// Called only after authorizeTelegram locks the live user and connection.
// Order quota reservations against mode changes without holding a lock over HTTP.
async function aiAllowedForLinkedUser(tx: Tx, userId: string) {
  const [policy] = await tx.$queryRaw<{ aiMode: TelegramAiMode; admin: boolean }[]>`
    SELECT s."aiMode", ${superAdminMatch()} AS "admin"
    FROM "SystemSettings" s CROSS JOIN "User" u
    WHERE s."id" = 1 AND s."telegramEnabled" AND NOT s."maintenance"
      AND u."id" = ${userId} AND NOT u."isDemo" AND NOT u."suspended"
    FOR SHARE OF s`;
  return !!policy && allowsTelegramAi(policy.aiMode, policy.admin);
}

export async function getTelegramCategories(userId: string, sender: string) {
  return getDatabase().$transaction(async (tx) => {
    await authorizeTelegram(tx, userId, sender);
    return tx.category.findMany({ where: { userId }, select: { id: true, name: true, transactionType: true }, orderBy: { name: "asc" } });
  });
}

export async function consumeTelegramAiAttempt(userId: string, sender: string, minuteLimit: number, dailyLimit: number, connectionId?: string, assistant = false, freeChat = false,
  onLimit?: (window: "minute" | "day") => void) {
  z.number().int().min(1).max(2).parse(minuteLimit);
  z.number().int().min(1).max(30).parse(dailyLimit);
  return getDatabase().$transaction(async (tx) => {
    // One project lock protects both shared and per-user windows across workers.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('duitflow:ai:quota'))`;
    const connection = await authorizeTelegram(tx, userId, sender);
    if (connectionId && connection.id !== connectionId) throw new TelegramAccessError();
    if (!await aiAllowedForLinkedUser(tx, userId)) return false;
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { deepseekChatEnabled: true, deepseekAssistantEnabled: true, deepseekFreeChatEnabled: true } });
    if (!user.deepseekChatEnabled || (assistant && !user.deepseekAssistantEnabled)) return false;
    if (freeChat && (!assistant || !connectionId || !user.deepseekFreeChatEnabled)) return false;
    const bucket = freeChat ? "ai:dialogue" : "ai:parse";
    const key = createHash("sha256").update(`ai-user:${userId}`).digest("hex");
    const projectKey = createHash("sha256").update("ai-project:deepseek").digest("hex");
    const now = new Date();
    const day = new Date(now.getTime() - 86_400_000), minute = new Date(now.getTime() - 60_000);
    const limits = freeChat
      ? [[key, dialogueLimits.minute, dialogueLimits.day], [projectKey, dialogueLimits.projectMinute, dialogueLimits.projectDay]] as const
      : [[key, minuteLimit, dailyLimit], [projectKey, interpretationLimits.projectMinute, interpretationLimits.projectDay]] as const;
    for (const [identity, perMinute, perDay] of limits) {
      if (await tx.rateLimitEvent.count({ where: { key: identity, bucket, createdAt: { gte: minute } } }) >= perMinute) {
        onLimit?.("minute");
        return false;
      }
      if (await tx.rateLimitEvent.count({ where: { key: identity, bucket, createdAt: { gte: day } } }) >= perDay) {
        onLimit?.("day");
        return false;
      }
    }
    await tx.rateLimitEvent.createMany({ data: [{ key, bucket, createdAt: now }, { key: projectKey, bucket, createdAt: now }] });
    await tx.$executeRaw`DELETE FROM "RateLimitEvent" WHERE "id" IN (
      SELECT "id" FROM "RateLimitEvent" WHERE "createdAt" < now() - interval '1 day' LIMIT 100
    )`;
    return true;
  });
}

export async function getTelegramFinanceTopic(userId: string, sender: string, connectionId: string, updateId: number, now = new Date()) {
  return (await getTelegramFinanceTurn(userId, sender, connectionId, updateId, now))?.query ?? null;
}

export async function getTelegramFinanceTurn(userId: string, sender: string, connectionId: string, updateId: number, now = new Date()) {
  return getDatabase().$transaction(async (tx) => {
    const connection = await authorizeTelegram(tx, userId, sender);
    if (connection.id !== connectionId) throw new TelegramAccessError();
    const row = await tx.telegramConnection.findFirst({
      where: { id: connectionId, userId, financeTopicExpiresAt: { gt: now } },
      select: turnFields,
    });
    return row && latestFinanceTurn(row, updateId, now);
  });
}

// The provider call runs outside the user lock. A cancellation, a newer
// result or a change of consent while it was running takes precedence.
export async function canUseAiResult(userId: string, sender: string, turn: PendingTurn, mode: "chat" | "assistant" | "free") {
  return getDatabase().$transaction(async (tx) => {
    const link = await authorizeTelegram(tx, userId, sender);
    if (link.id !== turn.connectionId) return false;
    if (!await aiAllowedForLinkedUser(tx, userId)) return false;
    const row = await tx.telegramConnection.findFirst({
      where: { userId, id: link.id, user: {
        deepseekChatEnabled: true,
        ...(mode !== "chat" && { deepseekAssistantEnabled: true }),
        ...(mode === "free" && { deepseekFreeChatEnabled: true }),
      } },
      select: turnFields,
    });
    return Boolean(row && !superseded(row, turn.updateId, new Date()));
  });
}

export async function setTelegramFinanceTopic(userId: string, sender: string, connectionId: string, updateId: number, query: unknown, now = new Date(), offer?: DetailOffer) {
  const topic = financeTopicSchema.parse({ updateId, query, ...(offer ? { offer } : {}) });
  await getDatabase().$transaction(async (tx) => {
    const connection = await authorizeTelegram(tx, userId, sender);
    if (connection.id !== connectionId) throw new TelegramAccessError();
    if (topic.query === null) return clearTemporaryContext(tx, userId, { connectionId, updateId }, now);
    const existing = await tx.telegramConnection.findFirst({
      where: { id: connectionId, userId, financeTopicExpiresAt: { gt: now } },
      select: { financeTopic: true },
    });
    const previous = financeTopicSchema.safeParse(existing?.financeTopic);
    if (previous.success && previous.data.updateId >= updateId) return;
    const owner = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { deepseekAssistantEnabled: true } });
    const lifetime = owner.deepseekAssistantEnabled ? 86_400_000 : ttl;
    await tx.telegramConnection.update({
      where: { id: connectionId, userId },
      data: { financeTopic: topic, financeTopicExpiresAt: new Date(now.getTime() + lifetime) },
    });
  });
}

function recordedRange(month: string, today: string) {
  const range = monthRange(month);
  if (month !== today.slice(0, 7)) return range;
  const end = parseDate(today);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start: range.start, end };
}

async function readMonthlyAnalysis(tx: Tx, userId: string, month: string, today: string) {
  const { start, end } = recordedRange(month, today);
  const where = { userId, occurredOn: { gte: start, lt: end } };
  const totals = await tx.transaction.groupBy({ by: ["type"], where, _sum: { amount: true } });
  const income = totals.find((row) => row.type === "INCOME")?._sum.amount ?? new Decimal(0);
  const expense = totals.find((row) => row.type === "EXPENSE")?._sum.amount ?? new Decimal(0);
  const top = await tx.transaction.groupBy({
    by: ["categoryId"], where: { ...where, type: "EXPENSE" }, _sum: { amount: true },
    orderBy: [{ _sum: { amount: "desc" } }, { categoryId: "asc" }], take: 1,
  });
  const category = top[0] && await tx.category.findFirst({
    where: { id: top[0].categoryId, userId, transactionType: "EXPENSE" }, select: { name: true },
  });
  const warnings = await tx.$queryRaw<Array<{ categoryId: string; categoryName: string; limit: Decimal; spent: Decimal }>>`
    SELECT c."id" AS "categoryId", c."name" AS "categoryName", b."limitAmount" AS "limit", SUM(t."amount") AS "spent"
    FROM "Budget" b
    JOIN "Category" c ON c."id" = b."categoryId" AND c."userId" = b."userId"
    JOIN "Transaction" t ON t."userId" = b."userId" AND t."categoryId" = b."categoryId"
      AND t."type" = 'EXPENSE' AND t."occurredOn" >= ${start.toISOString().slice(0, 10)}::date
      AND t."occurredOn" < ${end.toISOString().slice(0, 10)}::date
    WHERE b."userId" = ${userId} AND b."year" = ${start.getUTCFullYear()} AND b."month" = ${start.getUTCMonth() + 1}
    GROUP BY b."id", c."id", c."name"
    HAVING SUM(t."amount") * 100 >= b."limitAmount" * b."warningAt"
    ORDER BY SUM(t."amount") / b."limitAmount" DESC, c."name" ASC, b."id" ASC
    LIMIT 3`;
  const monthToDate = month === today.slice(0, 7);
  const previousMonth = shiftMonth(month, -1);
  const matched = monthToDate ? matchedMonthRanges(today) : null;
  let previousExpense: Decimal | null = null;
  let comparableExpense = expense;
  if (previousMonth >= "2000-01") {
    const sumExpense = async (range: { start: Date; end: Date }) => (await tx.transaction.aggregate({
      where: { userId, type: "EXPENSE", occurredOn: { gte: range.start, lt: range.end } },
      _sum: { amount: true },
    }))._sum.amount;
    previousExpense = await sumExpense(matched?.previous ?? monthRange(previousMonth));
    if (matched && matched.current.end < end) comparableExpense = await sumExpense(matched.current) ?? new Decimal(0);
  }
  return {
    monthToDate, hasRecords: totals.length > 0,
    income: income.toFixed(2), expense: expense.toFixed(2), net: income.minus(expense).toFixed(2),
    top: category ? { name: botCategory(category.name, top[0].categoryId), amount: top[0]._sum.amount!.toFixed(2) } : null,
    warnings: warnings.map((row) => ({
      categoryName: botCategory(row.categoryName, row.categoryId), limit: row.limit.toFixed(2), spent: row.spent.toFixed(2),
      remaining: row.limit.minus(row.spent).toFixed(2),
    })),
    previousMonth,
    previousExpense: previousExpense?.toFixed(2) ?? null,
    comparisonDays: matched?.days,
    change: previousExpense === null ? null : comparableExpense.minus(previousExpense).toFixed(2),
  };
}

async function readSpendingTrend(tx: Tx, userId: string, endingMonth: string, count: number, today: string) {
  const periods = Array.from({ length: count }, (_, index) => shiftMonth(endingMonth, index - count + 1))
    .filter((period) => period >= "2000-01");
  const start = monthRange(periods[0]).start;
  const { end } = recordedRange(endingMonth, today);
  const rows = await tx.$queryRaw<Array<{ month: string; amount: Decimal }>>`
    SELECT to_char("occurredOn", 'YYYY-MM') AS "month", SUM("amount") AS "amount"
    FROM "Transaction"
    WHERE "userId" = ${userId} AND "type" = 'EXPENSE'
      AND "occurredOn" >= ${start.toISOString().slice(0, 10)}::date AND "occurredOn" < ${end.toISOString().slice(0, 10)}::date
    GROUP BY 1`;
  const byMonth = new Map(rows.map((row) => [row.month, row.amount.toFixed(2)]));
  return periods.map((month) => ({ month, amount: byMonth.get(month) ?? "0.00", partial: month === today.slice(0, 7) }));
}

// A fixed dispatch table over scoped queries. The model supplies no SQL,
// identity, totals or response prose. Render only values read from PostgreSQL.
export async function queryTelegramFinance(userId: string, sender: string, input: unknown, now = new Date()) {
  const query = financeQuerySchema.parse(input);
  const today = todayInMalaysia(now);
  const currentMonth = today.slice(0, 7);
  const month = "period" in query ? monthSchema.parse(query.period === "this_month" ? currentMonth : query.period === "last_month" ? shiftMonth(currentMonth, -1) : query.period) : null;
  if (query.operation === "report_for_period") {
    return { kind: "REPORT" as const, month: month!, view: query.view, report: await getTelegramReport(userId, sender, month!) };
  }
  return getDatabase().$transaction(async (tx) => {
    await authorizeTelegram(tx, userId, sender);
    const range = month ? monthRange(month) : null;
    const where = { userId, ...(range ? { occurredOn: { gte: range.start, lt: range.end } } : {}) };
    if (month && month > currentMonth && (query.operation === "analyze_for_period" || query.operation === "spending_trend" || query.operation === "purchase_check")) {
      return { kind: "FUTURE_PERIOD" as const };
    }
    let categoryId: string | undefined;
    let categoryName: string | undefined;
    if ("categoryName" in query && query.categoryName) {
      const categories = await tx.category.findMany({ where: { userId, transactionType: "EXPENSE" }, select: { id: true, name: true, transactionType: true } });
      const category = matchCategory(query.categoryName, categories, "EXPENSE");
      if (!category) return { kind: "UNKNOWN_CATEGORY" as const };
      categoryId = category.id;
      categoryName = category.name;
    }
    switch (query.operation) {
      case "analyze_for_period":
        return { kind: "ANALYSIS" as const, month: month!, focus: query.focus, ...await readMonthlyAnalysis(tx, userId, month!, today) };
      case "spending_trend":
        return { kind: "TREND" as const, month: month!, rows: await readSpendingTrend(tx, userId, month!, query.months, today) };
      case "purchase_check": {
        if (!categoryId || !categoryName) return { kind: "PURCHASE_DETAILS" as const };
        if (!query.amount) return { kind: "PURCHASE_AMOUNT" as const, month: month!, categoryName, categoryId };
        const [budget] = await readBotLimits(tx, userId, month!, categoryId, undefined, month === currentMonth ? today : undefined);
        const result = { kind: "PURCHASE" as const, month: month!, categoryName, categoryId, amount: query.amount };
        if (!budget) return { ...result, budget: null };
        const spent = budget.spent;
        const remaining = budget.limitAmount.minus(spent);
        return { ...result, budget: { limit: budget.limitAmount.toFixed(2), spent: spent.toFixed(2),
          remaining: remaining.toFixed(2), after: remaining.minus(query.amount).toFixed(2) } };
      }
      case "net_for_period": {
        const totals = await tx.transaction.groupBy({ by: ["type"], where, _sum: { amount: true } });
        const income = totals.find((row) => row.type === "INCOME")?._sum.amount ?? new Decimal(0);
        const expense = totals.find((row) => row.type === "EXPENSE")?._sum.amount ?? new Decimal(0);
        return { kind: "NET" as const, month: month!, income: income.toFixed(2), expense: expense.toFixed(2), net: income.minus(expense).toFixed(2) };
      }
      case "spend_by_category": {
        const total = await tx.transaction.aggregate({ where: { ...where, categoryId, type: "EXPENSE" }, _sum: { amount: true } });
        return { kind: "SPEND" as const, month: month!, categoryName: botCategory(categoryName!, categoryId!), amount: (total._sum.amount ?? new Decimal(0)).toFixed(2) };
      }
      case "total_for_period": {
        const total = await tx.transaction.aggregate({ where: { ...where, type: query.type }, _sum: { amount: true } });
        return { kind: "TOTAL" as const, month: month!, type: query.type, amount: (total._sum.amount ?? new Decimal(0)).toFixed(2) };
      }
      case "top_categories": {
        const totals = await tx.transaction.groupBy({ by: ["categoryId"], where: { ...where, type: "EXPENSE" }, _sum: { amount: true }, orderBy: { _sum: { amount: "desc" } }, take: query.limit });
        const categories = await tx.category.findMany({ where: { userId, id: { in: totals.map((row) => row.categoryId) } }, select: { id: true, name: true } });
        return { kind: "TOP" as const, month: month!, rows: totals.map((row) => ({ categoryName: botCategory(categories.find((item) => item.id === row.categoryId)!.name, row.categoryId), amount: row._sum.amount!.toFixed(2) })) };
      }
      case "budget_status": {
        const budgets = await readBotLimits(tx, userId, month!, categoryId, undefined, month === currentMonth ? today : undefined);
        return { kind: "BUDGET" as const, month: month!, rows: budgets.slice(0, 20).map((row) => {
          const spent = row.spent;
          return { categoryName: botCategory(row.category.name, row.categoryId), limit: row.limitAmount.toFixed(2), spent: spent.toFixed(2), remaining: row.limitAmount.minus(spent).toFixed(2), percent: budgetPercent(spent.dividedBy(row.limitAmount).times(100), 2) };
        }) };
      }
      case "recent_transactions": {
        const rows = await tx.transaction.findMany({ where: { userId }, orderBy: [{ occurredOn: "desc" }, { id: "desc" }], take: query.limit, select: { id: true, description: true, amount: true, type: true, occurredOn: true } });
        return { kind: "RECENT" as const, rows: rows.map((row) => ({ ...row, amount: row.amount.toFixed(2), occurredOn: row.occurredOn.toISOString().slice(0, 10) })) };
      }
    }
  }, { isolationLevel: "RepeatableRead" });
}

export async function getPendingAction(userId: string, sender: string) {
  return getDatabase().$transaction(async (tx) => {
    await authorizeTelegram(tx, userId, sender);
    return tx.pendingTelegramAction.findFirst({ where: { userId, telegramUserId: sender, consumedAt: null, expiresAt: { gt: new Date() } } });
  });
}

export async function getTelegramBills(userId: string, sender: string, filter?: { name: string; includeCompleted?: boolean } | { next: true; installmentsOnly?: boolean } | { ids: string[] } | { all: true }, now = new Date()) {
  const billName = filter && "name" in filter ? z.string().trim().min(1).max(80).parse(filter.name) : undefined;
  const next = filter && "next" in filter;
  const { start, end } = billForecastWindow(todayInMalaysia(now));
  const ids = filter && "ids" in filter ? filter.ids.map((id) => idSchema.parse(id)) : undefined;
  const selection: Prisma.RecurringBillWhereInput = ids ? { id: { in: ids } }
    : billName ? { name: literalMatch(billName) }
    : filter && "all" in filter ? {} : { nextDueOn: next ? { gte: start } : { lt: end } };
  const allowCompleted = ids || (filter && "name" in filter && filter.includeCompleted);
  return getDatabase().$transaction(async (tx) => {
    await authorizeTelegram(tx, userId, sender);
    const rows = await tx.recurringBill.findMany({
      where: {
        userId, ...(allowCompleted ? { OR: [{ active: true }, { completed: true }] } : { active: true }), ...selection,
        ...(filter && "next" in filter && filter.installmentsOnly ? { OR: [{ paymentLimit: { gt: 1 } }, { endsOn: { not: null } }] } : {}),
      },
      select: { id: true, categoryId: true, name: true, amount: true, nextDueOn: true, cadence: true, version: true, dayOfMonth: true,
        active: true, completed: true, paymentLimit: true, endsOn: true, paymentsMade: true },
      orderBy: [{ nextDueOn: "asc" }, { id: "asc" }], take: next ? 1 : 11,
    });
    const due = await amountsDue(tx,userId,rows);
    return rows.map((row) => {
      const next = row.active ? billAfterPayment(row) : null;
      const endsOn = row.endsOn?.toISOString().slice(0, 10) ?? null;
      return {
        ...row, regular: row.amount.toFixed(2), amount: due.get(row.id)!.toFixed(2), nextDueOn: row.nextDueOn.toISOString().slice(0, 10), endsOn,
        progress: row.paymentLimit || endsOn ? billScheduleLabel({ ...row, endsOn }, botLanguage()) : "",
        scheduleAfter: next ? {
          nextDueOn: next.active ? next.nextDueOn.toISOString().slice(0, 10) : null,
          progress: row.paymentLimit || endsOn ? billScheduleLabel({ ...row, endsOn, paymentsMade: next.paymentsMade }, botLanguage()) : "",
        } : undefined,
      };
    });
  });
}

function pendingIdForUpdate(sender: string, updateId: number) {
  telegramId.parse(sender);
  z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).parse(updateId);
  // A stable UUID is an idempotency key, never an authorization credential.
  const bytes = createHash("sha256").update(`duitflow:telegram-action:${sender}:${updateId}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function getActionForUpdate(userId: string, sender: string, updateId: number) {
  const id = pendingIdForUpdate(sender, updateId);
  return getDatabase().$transaction(async (tx) => {
    await authorizeTelegram(tx, userId, sender);
    return tx.pendingTelegramAction.findFirst({ where: { id, userId, telegramUserId: sender } });
  });
}

// Compare only this owner's transactions. A matching amount and date alone
// are insufficient. Also catch repetitions inside a single proposed batch.
async function duplicateItems(tx: Tx, userId: string, items: Proposal["transactions"], walletId?: string) {
  const where = items.map(({ type, occurredOn, description, amount }) => ({
    type, occurredOn: parseDate(occurredOn), amount: new Decimal(amount),
    description: literalMatch(description),
  }));
  const matches = await tx.transaction.groupBy({
    by: ["type", "occurredOn", "amount", "description"], where: { userId, financialAccountId: walletId, OR: where },
  });
  const seen = new Set(matches.map(row => transactionKey(row.type, row.occurredOn.toISOString().slice(0, 10), row.amount.toFixed(2), row.description, walletId)));
  const duplicates: number[] = [];
  for (const [index, item] of items.entries()) {
    const id = transactionKey(item.type, item.occurredOn, item.amount, item.description, walletId);
    if (seen.has(id)) duplicates.push(index + 1);
    seen.add(id);
  }
  return duplicates;
}

type PendingTurn = { connectionId: string; updateId: number };
type PendingGuard = { pendingId: string | null; revision?: boolean } | { clarificationId: string };

// Each kind of temporary context can be newer than the last proposal. Clear
// them with /cancel under the same link lock, preserving later replies.
async function clearTemporaryContext(tx: Tx, userId: string, { connectionId, updateId }: PendingTurn, now: Date) {
  const where = { id: connectionId, userId };
  const state = await tx.telegramConnection.findUniqueOrThrow({
    where, select: {
      financeTopic: true, financeTopicExpiresAt: true, dialogueUpdateId: true, dialogueExpiresAt: true,
      recordContextUpdateId: true, recordContextExpiresAt: true,
    },
  });
  const topic = financeTopicSchema.safeParse(state.financeTopic);
  const id = BigInt(updateId);
  const expiresAt = new Date(now.getTime() + ttl);
  const clearTopic = !topic.success || topic.data.updateId < updateId || !state.financeTopicExpiresAt || state.financeTopicExpiresAt <= now;
  const clearDialogue = state.dialogueUpdateId === null || state.dialogueUpdateId < id || !state.dialogueExpiresAt || state.dialogueExpiresAt <= now;
  const clearRecords = state.recordContextUpdateId === null || state.recordContextUpdateId < id ||
    (state.recordContextExpiresAt && state.recordContextExpiresAt.getTime() <= expiresAt.getTime() - 7 * 86_400_000);
  await tx.telegramConnection.update({ where, data: {
    ...(clearTopic && { financeTopic: { updateId, query: null }, financeTopicExpiresAt: expiresAt }),
    ...(clearDialogue && { dialogue: null, dialogueUpdateId: id, dialogueExpiresAt: expiresAt }),
    ...(clearRecords && { recordContext: Prisma.DbNull, recordContextUpdateId: id, recordContextExpiresAt: expiresAt }),
  } });
}

// Called under the live connection lock, in the same transaction as the
// mutation. Equal IDs may retry delivery; after a week Telegram can reseed IDs.
async function claimPendingTurn(tx: Tx, userId: string, turn: PendingTurn, now: Date) {
  const updateId = BigInt(z.number().int().nonnegative().parse(turn.updateId));
  const result = await tx.telegramConnection.updateMany({
    where: { id: turn.connectionId, userId, OR: [
      { pendingUpdateId: null }, { pendingUpdateId: { lte: updateId } },
      { pendingUpdatedAt: { lte: new Date(now.getTime() - 7 * 86_400_000) } },
    ] },
    data: { pendingUpdateId: updateId, pendingUpdatedAt: now },
  });
  return result.count === 1;
}

async function walletForEdit(tx: Tx, userId: string, id: string) {
  const row = await tx.transaction.findFirst({ where: { userId, id }, select: { financialAccountId: true } });
  return row?.financialAccountId ? snapshot(await walletBook(tx, userId), row.financialAccountId) : undefined;
}

export async function replacePendingAction(userId: string, sender: string, kind: "PROPOSAL" | "CLARIFICATION", input: unknown, turn: PendingTurn, guard?: PendingGuard) {
  const payload = kind === "PROPOSAL" ? pendingProposalSchema.parse(input) : pendingClarificationSchema.parse(input);
  const id = pendingIdForUpdate(sender, turn.updateId);
  return getDatabase().$transaction(async (tx) => {
    const connection = await authorizeTelegram(tx, userId, sender);
    if (connection.id !== turn.connectionId) throw new TelegramAccessError();
    const existing = await tx.pendingTelegramAction.findFirst({ where: { id, userId, telegramUserId: sender } });
    if (existing) return existing;
    const now = new Date();
    let expiresAt = new Date(now.getTime() + ttl);
    if (guard) {
      const active = await tx.pendingTelegramAction.findFirst({
        where: { userId, telegramUserId: sender, consumedAt: null, expiresAt: { gt: now } },
        select: { id: true, kind: true, expiresAt: true, payload: true },
      });
      if ("clarificationId" in guard) {
        if (active?.kind !== "CLARIFICATION" || active.id !== guard.clarificationId) return null;
        const before = pendingClarificationSchema.parse(active.payload);
        if ("operation" in before && before.operation === "edit_draft") expiresAt = active.expiresAt;
        if ("transactions" in payload) {
          if ("transactions" in before && before.wallet && !payload.wallet) payload.wallet = before.wallet;
          if ("transactions" in before && before.tags && !payload.tags) payload.tags = before.tags;
        } else if (payload.operation === "pay_bill" && !payload.wallet) {
          if ("operation" in before && before.operation === "pay_bill" && before.wallet) payload.wallet = before.wallet;
        }
      } else {
        if ((active?.id ?? null) !== guard.pendingId) return null;
        if (guard.revision) {
          if (active?.kind !== "PROPOSAL") return null;
          expiresAt = active.expiresAt;
        }
      }
    }
    if (!await claimPendingTurn(tx, userId, turn, now)) return null;
    if ("field" in payload && "transactions" in payload && payload.field === "category") {
      const choices = await tx.category.findMany({ where: { userId, transactionType: payload.transactions[payload.index].type },
        orderBy: [{ name: "asc" }, { id: "asc" }], select: { id: true }, take: 20 });
      payload.choices = choices.map(c => c.id);
    }
    if ("operation" in payload && payload.operation === "change_transaction") {
      const account = await walletForEdit(tx, userId, payload.record.id);
      if (payload.wallet && !sameSnapshot(payload.wallet, account)) return null;
      if (account) payload.wallet = account;
    }
    if ("transactions" in payload && !("field" in payload && payload.field === "wallet") || ("operation" in payload && (payload.operation === "open_debt"
      || payload.operation === "repay_debt" || (payload.operation === "pay_bill" && "billId" in payload)))) {
      const book = await walletBook(tx, userId);
      let preferred = payload.wallet?.id;
      if (!preferred && book.enabled && "billId" in payload) {
        preferred = (await tx.recurringBill.findFirst({ where: { userId, id: payload.billId },
          select: { financialAccountId: true } }))?.financialAccountId ?? undefined;
      }
      if (!preferred && book.enabled && "operation" in payload && payload.operation === "repay_debt") {
        preferred = (await tx.debt.findFirst({ where: { userId, id: payload.id },
          select: { financialAccountId: true } }))?.financialAccountId ?? undefined;
      }
      const account = snapshot(book, preferred);
      if (payload.wallet && !sameSnapshot(payload.wallet, account)) return null;
      if (account) payload.wallet = account;
    }
    if (kind === "PROPOSAL" && "transactions" in payload) {
      const draft = pendingProposalSchema.parse(payload);
      if ("transactions" in draft) {
        if ("billMatch" in payload) delete payload.billMatch;
        const single = draft.transactions.length === 1 && draft.transactions[0];
        if (single && single.type === "EXPENSE" && single.description.length <= 80 && single.occurredOn <= todayInMalaysia()) {
          const candidate = await tx.recurringBill.findFirst({ where: { userId, active: true, name: literalMatch(single.description) },
            select: { id: true, name: true, nextDueOn: true } });
          if (candidate) Object.assign(payload, { billMatch: { ...candidate, nextDueOn: candidate.nextDueOn.toISOString().slice(0,10) } });
        }
        const duplicates = await duplicateItems(tx, userId, draft.transactions, draft.wallet?.id);
        if ("duplicates" in payload) delete payload.duplicates;
        if (duplicates.length) Object.assign(payload, { duplicates });
      }
    }
    await tx.pendingTelegramAction.updateMany({ where: { userId, consumedAt: null }, data: { consumedAt: now, payload: Prisma.JsonNull } });
    return tx.pendingTelegramAction.create({ data: { id, userId, telegramUserId: sender, kind, payload, expiresAt } });
  });
}

export async function cancelPendingAction(userId: string, sender: string, turn: PendingTurn, id?: string) {
  if (id !== undefined) actionId.parse(id);
  return getDatabase().$transaction(async (tx) => {
    const connection = await authorizeTelegram(tx, userId, sender);
    if (connection.id !== turn.connectionId) throw new TelegramAccessError();
    const now = new Date();
    const where = { userId, telegramUserId: sender, consumedAt: null, ...(id ? { id, expiresAt: { gt: now } } : {}) };
    if (id && !await tx.pendingTelegramAction.findFirst({ where, select: { id: true } })) return { count: 0 };
    if (!await claimPendingTurn(tx, userId, turn, now)) return { count: 0, stale: true };
    if (!id) await clearTemporaryContext(tx, userId, turn, now);
    return tx.pendingTelegramAction.updateMany({ where, data: { consumedAt: now, payload: Prisma.JsonNull } });
  });
}

async function insertTelegramTransaction(tx: Tx, userId: string, proposed: z.output<typeof transactionSchema>, createdAt: Date, financialAccountId?: string, tags?: string[]) {
  if (!await tx.category.findFirst({ where: { id: proposed.categoryId, userId, transactionType: proposed.type }, select: { id: true } })) throw new TelegramAccessError();
  const record = await tx.transaction.create({
    data: { ...proposed, tags, financialAccountId, amount: new Decimal(proposed.amount), occurredOn: parseDate(proposed.occurredOn), createdAt, userId, source: "TELEGRAM" },
    include: { category: { select: { name: true } } },
  });
  return { id: record.id, categoryName: botCategory(record.category.name, record.categoryId), amount: record.amount.toFixed(2), type: record.type, description: record.description, occurredOn: record.occurredOn.toISOString().slice(0, 10) };
}

// Keep the intake UUID stable for webhook replays. The short action code binds
// a duplicate override to the exact (monotonically growing) warning set shown.
export function duplicateApprovalCode(id: string, duplicates: number[]) {
  return "d" + createHash("sha256").update(`${id}:${duplicates.join(",")}`).digest("hex").slice(0, 16);
}

export async function approvePendingAction(userId: string, sender: string, turn: PendingTurn, id: string, duplicateCode?: string) {
  actionId.parse(id);
  return getDatabase().$transaction(async (tx) => {
    const connection = await authorizeTelegram(tx, userId, sender);
    if (connection.id !== turn.connectionId) throw new TelegramAccessError();
    const now = new Date();
    const where = { id, userId, telegramUserId: sender, kind: "PROPOSAL" as const, consumedAt: null, expiresAt: { gt: now } };
    const row = await tx.pendingTelegramAction.findFirst({ where });
    if (!row) return null;
    const payload = pendingProposalSchema.parse(row.payload);
    if ("operation" in payload && payload.operation === "pay_bill" && payload.amountDue &&
        !new Decimal(payload.amountDue).eq(payload.payment.amount) && !payload.payment.settlement) return null;
    if (duplicateCode !== undefined && (!("transactions" in payload) || !payload.duplicates?.length)) return null;
    if (!await claimPendingTurn(tx, userId, turn, now)) return null;
    if ("transactions" in payload) {
      const categories = await tx.category.findMany({
        where: { userId, id: { in: payload.transactions.map((item) => item.categoryId) } },
        select: { id: true, transactionType: true },
      });
      if (payload.transactions.some((item) => !categories.some((row) => row.id === item.categoryId && row.transactionType === item.type))) {
        throw new TelegramAccessError();
      }
      const current = await duplicateItems(tx, userId, payload.transactions, payload.wallet?.id);
      const flagged = [...new Set([...(payload.duplicates ?? []), ...current])];
      if (flagged.length > (payload.duplicates?.length ?? 0)) {
        const pending = await tx.pendingTelegramAction.update({
          where: { id, userId, telegramUserId: sender }, data: { payload: { ...payload, duplicates: flagged } },
        });
        return { kind: "DUPLICATE_REVIEW" as const, pending };
      }
      if (flagged.length && duplicateCode !== duplicateApprovalCode(id, flagged)) {
        // A failed delivery can retry the old callback after the warning changed.
        return { kind: "DUPLICATE_REVIEW" as const, pending: row };
      }
    }
    const claimed = await tx.pendingTelegramAction.updateMany({ where, data: { consumedAt: now, payload: Prisma.JsonNull } });
    if (claimed.count !== 1) return null;
    if ("operation" in payload && payload.operation === "change_transaction"
      && !sameSnapshot(payload.wallet, await walletForEdit(tx, userId, payload.record.id))) return { kind: "RECORD_CHANGED" as const };
    if ("transactions" in payload || payload.operation === "pay_bill" || payload.operation === "open_debt" || payload.operation === "repay_debt") {
      const book = await walletBook(tx, userId);
      if (!sameSnapshot(payload.wallet, snapshot(book, payload.wallet?.id))) return { kind: "RECORD_CHANGED" as const };
    }
    if ("operation" in payload) {
      if (payload.operation === "create_bill") {
        const bill = payload.bill;
        if (!await tx.category.findFirst({ where: { id: bill.categoryId, userId, transactionType: "EXPENSE" }, select: { id: true } })) throw new TelegramAccessError();
        if (await activeBillNameTaken(tx, userId, bill.name)) return { kind: "BILL_NAME_IN_USE" as const };
        const nextDueOn = parseDate(bill.nextDueOn);
        const created = await tx.recurringBill.create({
          data: { ...bill, userId, active: true, amount: new Decimal(bill.amount), nextDueOn,
            endsOn: bill.endsOn ? parseDate(bill.endsOn) : null, dayOfMonth: nextDueOn.getUTCDate() },
          select: { id: true, name: true, amount: true, nextDueOn: true },
        });
        return { kind: "BILL_CREATED" as const, id: created.id, name: created.name, amount: created.amount.toFixed(2), nextDueOn: created.nextDueOn.toISOString().slice(0, 10) };
      }
      if (payload.operation === "pay_bill") {
        let result;
        try {
          result = await saveBillPayment(tx, userId, payload.billId, payload.version, payload.payment, "TELEGRAM", payload.nextDueOn, payload.wallet?.id);
        } catch (e) {
          if (e instanceof PaymentMatch) return { kind: "PAYMENT_MATCH" as const };
          throw e;
        }
        if (!result) return { kind: "BILL_CHANGED" as const };
        return {
          kind: "BILL_PAID" as const, billId: payload.billId,
          remaining: payload.payment.settlement === "partial" && payload.amountDue
            ? new Decimal(payload.amountDue).minus(result.record.amount).toFixed(2) : null,
          payment: { id: result.record.id, description: result.record.description, amount: result.record.amount.toFixed(2),
            occurredOn: result.record.occurredOn.toISOString().slice(0, 10) },
          nextDueOn: result.nextDueOn?.toISOString().slice(0, 10) ?? null,
        };
      }
      const result = await applyFinanceMutation(tx, userId, connection.id, payload);
      if (result.kind === "TRANSACTION_EDITED") {
        const state = await tx.telegramConnection.findUniqueOrThrow({
          where: { userId, id: connection.id }, select: { ...turnFields, recordContext: true },
        });
        const query = editedSearch(state, result.id, turn.updateId, now);
        if (query) await tx.telegramConnection.update({
          where: { userId, id: connection.id },
          data: { financeTopic: { updateId: turn.updateId, query } },
        });
      }
      return result;
    }
    const saved = [];
    for (const [index, proposed] of payload.transactions.entries()) {
      saved.push(await insertTelegramTransaction(tx, userId, proposed, new Date(now.getTime() - payload.transactions.length + index + 1), payload.wallet?.id, payload.tags));
    }
    // Compute feedback from the same authorized, locked snapshot as the write.
    const last = payload.transactions.findLast(t => t.type === "EXPENSE");
    const label = last && await activeBudgetMonth(tx, userId, last.occurredOn);
    const report = label && await readIntegrated(tx, userId, label);
    return saved.map((row, i) => ({ ...row, feedback: report && last && payload.transactions[i] === last
      ? categoryUpdate(report, last.categoryId) : undefined }));
  }, { timeout: 15000 });
}

export async function getTelegramReport(userId: string, sender: string, month: string) {
  const { start, end } = monthRange(monthSchema.parse(month));
  return getDatabase().$transaction(async (tx) => {
    await authorizeTelegram(tx, userId, sender);
    const where = { userId, occurredOn: { gte: start, lt: end } };
    const totals = await tx.transaction.groupBy({ by: ["type"], where, _sum: { amount: true } });
    const income = totals.find((row) => row.type === "INCOME")?._sum.amount ?? new Decimal(0);
    const expense = totals.find((row) => row.type === "EXPENSE")?._sum.amount ?? new Decimal(0);
    const grouped = await tx.transaction.groupBy({ by: ["categoryId"], where: { ...where, type: "EXPENSE" }, _sum: { amount: true }, orderBy: { _sum: { amount: "desc" } }, take: 10 });
    const categories = await tx.category.findMany({ where: { userId, id: { in: grouped.map((row) => row.categoryId) } }, select: { id: true, name: true } });
    const recent = await tx.transaction.findMany({ where, orderBy: [{ occurredOn: "desc" }, { id: "desc" }], take: 5, select: { id: true, amount: true, type: true, description: true, occurredOn: true } });
    return { income: income.toFixed(2), expense: expense.toFixed(2), net: income.minus(expense).toFixed(2),
      breakdown: grouped.map((row) => ({ categoryName: botCategory(categories.find((category) => category.id === row.categoryId)!.name, row.categoryId), amount: row._sum.amount!.toFixed(2) })),
      recent: recent.map((row) => ({ ...row, amount: row.amount.toFixed(2), occurredOn: row.occurredOn.toISOString().slice(0, 10) })) };
  }, { isolationLevel: "RepeatableRead" });
}

export async function getTelegramBudgets(userId: string, sender: string, month: string, activeDay?: string) {
  const period = monthSchema.parse(month);
  return getDatabase().$transaction(async (tx) => {
    await authorizeTelegram(tx, userId, sender);
    const budgets = await readBotLimits(tx, userId, period, undefined, undefined, activeDay);
    return budgets.slice(0, 20).map(row => ({
      ...(row.cycle && { cycle: row.cycle }),
      categoryName: botCategory(row.category.name, row.categoryId), limitAmount: row.limitAmount.toFixed(2),
      spent: row.spent.toFixed(2), remaining: row.limitAmount.minus(row.spent).toFixed(2),
    }));
  }, { isolationLevel: "RepeatableRead", timeout: 15000 });
}
