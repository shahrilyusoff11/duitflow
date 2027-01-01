import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { payWindow } from "@/lib/telegram/forecast";
import { funds } from "@/lib/telegram/funds";
import { planningSchema } from "@/lib/telegram/schemas";
import { billsBefore, dailyAmount, pendingPayday, readBalanceWindow } from "./payday-balance";
import { chatGoalId } from "./monthly-sources";
import { activeBudgetMonth } from "./budget-cycles";
import { monthRange, parseDate } from "./dates";
import { Decimal } from "./money";

// Internal query bodies. Callers must first authorize a browser session or
// lock and verify a private Telegram connection inside their transaction.
type Tx = Prisma.TransactionClient;
const iso = (date: Date) => date.toISOString().slice(0, 10);
const total = (values: Decimal[]) => values.reduce((a, b) => a.plus(b), new Decimal(0));

export async function readGoals(tx: Tx, userId: string) {
  const link = await tx.telegramConnection.findUnique({
    where: { userId }, select: { id: true, planningVersion: true, planningMemory: true },
  });
  const memory = planningSchema.parse(link?.planningMemory ?? {});
  const web = await tx.savingsGoal.findMany({ where: { userId }, orderBy: { name: "asc" } });
  const goals = [
    ...web.map(g => ({ id: g.id, walletId: g.financialAccountId, version: g.version, name: g.name, target: g.target.toFixed(2),
      saved: g.saved?.toFixed(2), monthly: g.monthly?.toFixed(2), telegram: false })),
    ...funds(memory).map((g, i) => ({ ...g, walletId: null, version: link!.planningVersion, id: String(i), telegram: true })),
  ];
  return { goals, memory, link };
}

export async function readGoalProgress(tx: Tx, userId: string) {
  return goalProgress(await readGoals(tx, userId));
}

type Goals = Awaited<ReturnType<typeof readGoals>>;
function goalProgress({ goals, link }: Goals) {
  const rows = goals.map(g => {
    const remaining = Decimal.max(0, new Decimal(g.target).minus(g.saved ?? 0));
    return { ...g, remaining: remaining.toFixed(2),
      months: g.monthly ? remaining.div(g.monthly).ceil().toFixed(0) : null,
      percent: new Decimal(g.saved ?? 0).mul(100).div(g.target).clamp(0, 100).floor().toFixed(0) };
  });
  return { rows, saved: total(goals.map(g => new Decimal(g.saved ?? 0))).toFixed(2),
    remaining: total(rows.map(g => new Decimal(g.remaining))).toFixed(2),
    connection: link?.id, revision: link?.planningVersion };
}

function salaryPlan(tx: Tx, userId: string) {
  return tx.salaryPlan.findUnique({ where: { userId },
    include: { allocations: { where: { userId }, orderBy: { name: "asc" } } } });
}

export async function readSalary(tx: Tx, userId: string, today: string) {
  return salaryEstimate(tx, userId, today, await salaryPlan(tx, userId), await readGoals(tx, userId));
}

async function salaryEstimate(tx: Tx, userId: string, today: string,
  plan: Awaited<ReturnType<typeof salaryPlan>>, { memory, goals, link }: Goals) {
  const payday = plan?.payday ?? memory.payday ?? 1;
  const { start, end, days } = payWindow(today, payday);
  const expenses = await tx.transaction.groupBy({ by: ["type"], where: { userId,
    occurredOn: { gte: start, lte: parseDate(today) } }, _sum: { amount: true } });
  const actual = (type: "INCOME" | "EXPENSE") => expenses.find(r => r.type === type)?._sum.amount ?? new Decimal(0);
  const due = await billsBefore(tx, userId, end);
  // Reserve only the unpaid part of each goal. Standalone contributions
  // still reduce available cash, including after their goal is deleted.
  const deposits = await tx.savingDay.groupBy({ by:["goalId"], where:{
    userId, day:{gte:start,lte:parseDate(today)},
  }, _sum:{amount:true} });
  const paid = new Map(deposits.map(d=>[d.goalId,d._sum.amount!]));
  const savings = total([...paid.values()]).plus(total(goals.map(g=>{
    const key=g.telegram ? chatGoalId(link!.id,g.name) : g.id;
    const left=new Decimal(g.monthly??0).minus(paid.get(key)??0);
    return Decimal.max(0, Decimal.min(left, new Decimal(g.target).minus(g.saved??0)));
  }))).plus(!memory.goal && memory.monthly ? memory.monthly : 0);
  const reserved = total(plan?.allocations.map(a => a.amount) ?? []);
  const salary = plan?.salary ?? actual("INCOME");
  const remaining = salary.minus(actual("EXPENSE")).minus(due).minus(savings).minus(reserved);
  return { today, payday, start: iso(start), end: iso(end), days, salary: salary.toFixed(2), version: plan?.version,
    income: actual("INCOME").toFixed(2), spent: actual("EXPENSE").toFixed(2), due: due.toFixed(2), savings: savings.toFixed(2),
    allocations: plan?.allocations.map(a => ({ name: a.name, walletId: a.financialAccountId, amount: a.amount.toFixed(2) })) ?? [],
    reserved: reserved.toFixed(2), remaining: remaining.toFixed(2), daily: dailyAmount(remaining, days) };
}

// Current state only. Keep payment histories, contacts and the Telegram profile
// out of the dashboard result. Share goal reads with the salary calculation.
export async function readDashboardPlanning(tx: Tx, userId: string, today: string) {
  const goals = await readGoals(tx, userId);
  const { rows } = goalProgress(goals);
  const { estimate: balance, partial, expired } = await readBalanceWindow(tx, userId, today);
  const surplus = expired ? await pendingPayday(tx, userId, today) : null;
  const budgetMonth = surplus && await activeBudgetMonth(tx, userId, surplus.payday);
  const budget = budgetMonth ? await tx.monthlyPlan.findFirst({
    where: { userId, period: monthRange(budgetMonth).start, integrated: true, closeChoice: null },
    select: { revision: true },
  }) : null;
  const plan = balance ? null : await salaryPlan(tx, userId);
  const estimate = plan ? await salaryEstimate(tx, userId, today, plan, goals) : null;
  const [debts] = await tx.$queryRaw<{ incoming: string; outgoing: string; overdue: number }[]>`
    SELECT coalesce(sum(balance) FILTER (WHERE receivable), 0)::text AS incoming,
           coalesce(sum(balance) FILTER (WHERE NOT receivable), 0)::text AS outgoing,
           count(*) FILTER (WHERE "dueOn" < ${parseDate(today)}::date)::int AS overdue
    FROM (
      SELECT d.receivable, d."dueOn", d.amount - coalesce(sum(p.amount), 0) AS balance
      FROM "Debt" d LEFT JOIN "DebtPayment" p ON p."debtId" = d.id AND p."userId" = d."userId"
      WHERE d."userId" = ${userId} GROUP BY d.id
    ) open_debts WHERE balance > 0`;
  return {
    partialMonth: partial,
    paydaySurplus: surplus && {
      ...surplus, budgetMonth: budgetMonth ?? surplus.payday.slice(0, 7), budgetRevision: budget?.revision ?? null,
      goals: rows.filter(g => g.remaining !== "0.00").map(g => ({
        id: g.telegram ? chatGoalId(goals.link!.id, g.name) : g.id, name: g.name, telegram: g.telegram,
        version: g.version, remaining: g.remaining,
      })),
    },
    paydayBalance: balance && { daily: balance.daily, days: balance.days, end: balance.end, remaining: balance.remaining },
    salary: estimate && {
      daily: dailyAmount(new Decimal(estimate.remaining).minus(
        Decimal.max(0,new Decimal(estimate.salary).minus(estimate.income))),estimate.days),
      days: estimate.days, end: estimate.end,
    },
    debts: new Decimal(debts.incoming).plus(debts.outgoing).gt(0) ? {
      incoming: new Decimal(debts.incoming).toFixed(2), outgoing: new Decimal(debts.outgoing).toFixed(2), overdue: debts.overdue,
    } : null,
    reachedGoal: rows.some(g => g.remaining === "0.00"),
    goals: rows.filter(g => g.remaining !== "0.00")
      .sort((a, b) => Number(b.percent) - Number(a.percent)).slice(0, 2)
      .map(({ name, telegram, saved, target, percent }) => ({ name, telegram, saved: saved ?? "0.00", target, percent })),
  };
}

export const yearSchema = z.string().regex(/^(?:20\d\d|2100)$/);
export function yearDates(year: string) {
  const start = parseDate(`${yearSchema.parse(year)}-01-01`);
  const end = new Date(start);
  end.setUTCFullYear(start.getUTCFullYear() + 1);
  return { gte: start, lt: end };
}

export async function readYear(tx: Tx, userId: string, year: string) {
  const occurredOn = yearDates(year);
  const accounts = await tx.financialAccount.findMany({ where: { userId, user: { walletsEnabled: true } },
    select: { id: true, name: true }, orderBy: { name: "asc" } });
  const byWallet = accounts.length ? await tx.transaction.groupBy({
    by: ["financialAccountId", "type"], where: { userId, occurredOn }, _sum: { amount: true },
  }) : [];
  const entries = await tx.transaction.groupBy({
    by: ["occurredOn", "type"], where: { userId, occurredOn }, _sum: { amount: true }, _count: { _all: true },
  });
  const categories = await tx.transaction.groupBy({
    by: ["categoryId"], where: { userId, occurredOn, type: "EXPENSE" }, _sum: { amount: true },
    orderBy: [{ _sum: { amount: "desc" } }, { categoryId: "asc" }],
  });
  const names = await tx.category.findMany({ where: { userId, transactionType: "EXPENSE" }, select: { name: true, id: true } });
  const months = Array.from({ length: 12 }, (_, i) => ({
    period: `${year}-${String(i + 1).padStart(2, "0")}`, INCOME: new Decimal(0), EXPENSE: new Decimal(0), count: 0,
  }));
  let income = new Decimal(0), expense = new Decimal(0);
  for (const entry of entries) {
    const month = months[entry.occurredOn.getUTCMonth()];
    const amount = entry._sum.amount ?? new Decimal(0);
    month[entry.type] = month[entry.type].plus(amount);
    month.count += entry._count._all;
    if (entry.type === "INCOME") income = income.plus(amount);
    else expense = expense.plus(amount);
  }
  const net = income.minus(expense);
  const peak = Decimal.max(1, ...months.flatMap(m => [m.INCOME, m.EXPENSE]));
  return {
    wallets: [...accounts, { id: null, name: null }].flatMap(a => {
      const groups = byWallet.filter(g => g.financialAccountId === a.id);
      const amount = (type: string) => groups.find(g => g.type === type)?._sum.amount?.toFixed(2) ?? "0.00";
      return groups.length ? [{ ...a, income: amount("INCOME"), expense: amount("EXPENSE") }] : [];
    }),
    year, income: income.toFixed(2), expense: expense.toFixed(2), net: net.toFixed(2),
    rate: income.gt(0) ? net.mul(100).div(income).toFixed(1) : null,
    months: months.map(m => ({ period: m.period, count: m.count, income: m.INCOME.toFixed(2), expense: m.EXPENSE.toFixed(2),
      net: m.INCOME.minus(m.EXPENSE).toFixed(2), incomeHeight: m.INCOME.mul(100).div(peak).toFixed(2),
      expenseHeight: m.EXPENSE.mul(100).div(peak).toFixed(2) })),
    categories: categories.map(c => ({ id: c.categoryId, name: names.find(n => n.id === c.categoryId)!.name,
      amount: c._sum.amount!.toFixed(2), share: c._sum.amount!.mul(100).div(expense).toFixed(1) })),
  };
}

export async function readProjects(tx: Tx, userId: string) {
  // Aggregate on the database. One record contributes once to each distinct tag.
  return tx.$queryRaw<{ tag: string; count: number; income: string; expense: string; net: string }[]>`
    SELECT tag, count(*)::int AS count,
      coalesce(sum("amount") FILTER (WHERE "type" = 'INCOME'), 0)::text AS income,
      coalesce(sum("amount") FILTER (WHERE "type" = 'EXPENSE'), 0)::text AS expense,
      sum(CASE WHEN "type" = 'INCOME' THEN "amount" ELSE -"amount" END)::text AS net
    FROM "Transaction" CROSS JOIN LATERAL unnest("tags") AS tag
    WHERE "userId" = ${userId} GROUP BY tag ORDER BY max("occurredOn") DESC, tag`;
}
