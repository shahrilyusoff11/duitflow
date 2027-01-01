import "server-only";
import type { PaydayBalance, Prisma } from "@/generated/prisma/client";
import { amountsDue } from "./bill-payments";
import { billsDueBetween } from "./bill-schedule";
import { parseDate } from "./dates";
import { Decimal } from "./money";

type Tx = Prisma.TransactionClient;

// Internal reads inside an authorized web snapshot or a locked Telegram connection.
export async function billForecast(tx: Tx, userId: string, end: Date) {
  const bills = await tx.recurringBill.findMany({
    where: { userId, active: true, completed: false, nextDueOn: { lt: end } },
  });
  const current = await amountsDue(tx,userId,bills);
  let count = 0, total = new Decimal(0);
  for (const bill of bills) {
    for (const due of billsDueBetween(bill, bill.nextDueOn, end)) {
      count++;
      total = total.plus(current.atDate(bill, due));
    }
  }
  return { count, total };
}

export async function billsBefore(tx: Tx,userId:string,end:Date) {
  return (await billForecast(tx,userId,end)).total;
}

export function dailyAmount(remaining: Decimal, days: number) {
  return Decimal.max(0, remaining).div(days).toFixed(2, Decimal.ROUND_DOWN);
}

// Payday ends the allowance. The first of the next calendar month ends
// the partial-month dashboard. Either can happen first.
export function isPartialStart(startsOn: Date, today: string) {
  const start = startsOn.toISOString().slice(0, 10);
  return startsOn.getUTCDate() !== 1 && start <= today && start.slice(0, 7) === today.slice(0, 7);
}

// The opening already includes earlier entries on the starting day. Use
// local dates for the range and the database timestamp only to split day one.
async function windowCash(tx: Tx, userId: string, plan: PaydayBalance, date: Date) {
  const { startsOn, createdAt } = plan;
  const [changes] = await tx.$queryRaw<{ incoming: Decimal; outgoing: Decimal; income: Decimal; spent: Decimal; paydayIncome: Decimal }[]>`
    SELECT coalesce(sum(amount) FILTER (WHERE credit), 0) AS incoming,
           coalesce(sum(amount) FILTER (WHERE NOT credit), 0) AS outgoing,
           coalesce(sum(amount) FILTER (WHERE ledger AND credit), 0) AS income,
           coalesce(sum(amount) FILTER (WHERE ledger AND credit AND day >= date_trunc('month', ${plan.payday}::date)::date), 0) AS "paydayIncome",
           coalesce(sum(amount) FILTER (WHERE ledger AND NOT credit), 0) AS spent
    FROM (
      SELECT amount, type = 'INCOME' AS credit, "occurredOn" AS day, "createdAt", true AS ledger
      FROM "Transaction" WHERE "userId" = ${userId}
      UNION ALL
      SELECT amount, NOT receivable, "openedOn", "createdAt", false
      FROM "Debt" WHERE "userId" = ${userId}
      UNION ALL
      SELECT p.amount, d.receivable, p."paidOn", p."createdAt", false
      FROM "DebtPayment" p JOIN "Debt" d ON d.id = p."debtId" AND d."userId" = p."userId"
      WHERE p."userId" = ${userId}
      UNION ALL
      SELECT amount, false, day, "createdAt", false FROM "SavingEntry" WHERE "userId" = ${userId}
    ) entries
    WHERE day BETWEEN ${startsOn}::date AND ${date}::date
      AND (day > ${startsOn}::date OR "createdAt" > ${createdAt})`;
  const opening = new Decimal(plan.opening ?? 0);
  const balance = opening.plus(changes.incoming).minus(changes.outgoing);
  return { changes, opening, balance };
}

// The window ends before payday even when reviewed much later. Re-read on
// confirmation so a corrected, backdated entry invalidates the old amount.
export async function pendingPayday(tx: Tx, userId: string, today: string) {
  const plan = await tx.paydayBalance.findUnique({ where: { userId, payday: { lte: parseDate(today) } } });
  if (!plan || await tx.paydayDecision.findUnique({
    where: { userId_revision: { userId, revision: plan.revision } }, select: { revision: true },
  })) return null;
  const end = new Date(plan.payday);
  end.setUTCDate(end.getUTCDate() - 1);
  const { balance, changes } = await windowCash(tx, userId, plan, end);
  if (balance.lte(plan.reserved ?? 0)) return null;
  const unpaid = await billsBefore(tx, userId, plan.payday);
  // A late settlement releases a bill from today's schedule but it was
  // still reserved at the cutoff. It isn't in the cash movements above.
  const late = await tx.transaction.aggregate({ where: {
    userId, billDueOn: { lt: plan.payday }, occurredOn: { gte: plan.payday }, type: "EXPENSE",
  }, _sum: { amount: true } });
  const bills = unpaid.plus(late._sum.amount ?? 0);
  const amount = balance.minus(plan.reserved ?? 0).minus(bills);
  if (amount.lte(0)) return null;
  return {
    revision: plan.revision, start: plan.startsOn.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10),
    payday: plan.payday.toISOString().slice(0, 10), amount: amount.toFixed(2), balance: balance.toFixed(2),
    bills: bills.toFixed(2), reserved: plan.reserved?.toFixed(2) ?? "0.00",
    includedIncome: Decimal.min(changes.paydayIncome, amount).toFixed(2),
  };
}

export async function readBalanceWindow(tx: Tx, userId: string, today: string) {
  const date = parseDate(today);
  const plan = await tx.paydayBalance.findUnique({ where: { userId, startsOn: { lte: date } } });
  if (!plan || (plan.payday <= date && !isPartialStart(plan.startsOn, today))) {
    return { estimate: null, partial: null, expired: !!plan };
  }

  const { startsOn, payday } = plan;
  const { changes, opening, balance } = await windowCash(tx, userId, plan, date);
  const start = startsOn.toISOString().slice(0, 10);
  const partial = isPartialStart(startsOn, today) ? {
    start, balance: balance.toFixed(2), income: changes.income.toFixed(2), spent: changes.spent.toFixed(2),
  } : null;
  if (payday <= date) return { partial, estimate: null, expired: true, expiredRevision: plan.revision };

  const due = await billsBefore(tx, userId, payday);
  const reserved = new Decimal(plan.reserved ?? 0);
  const remaining = balance.minus(due).minus(reserved);
  const days = (payday.getTime() - date.getTime()) / 86_400_000;
  const estimate = {
    revision: plan.revision, start, end: payday.toISOString().slice(0, 10), days,
    opening: opening.toFixed(2), incoming: changes.incoming.toFixed(2), outgoing: changes.outgoing.toFixed(2),
    balance: balance.toFixed(2), due: due.toFixed(2), reserved: reserved.toFixed(2),
    remaining: remaining.toFixed(2), daily: dailyAmount(remaining, days),
  };
  return { partial, estimate };
}
