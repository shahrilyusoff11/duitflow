import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { monthRange, parseDate, shiftMonth, todayInMalaysia } from "./dates";
import { amountsDue } from "./bill-payments";
import { billsDueBetween } from "./bill-schedule";
import { dailyAmount } from "./payday-balance";
import { Decimal } from "./money";
import { looseItems, type MonthlyDraft, type PlanItem, type PlanLink } from "./monthly-draft";
import { linkedLimits, projectMonth, type Activity } from "./monthly-projection";
import { monthlyGoals } from "./monthly-sources";
import { calendarPeriod, inPeriod, isoDay, periodDays, storedCycle, type BudgetCycle } from "./budget-period";

type Tx = Prisma.TransactionClient;
const key = (userId: string, month: string) => ({ userId, period: monthRange(month).start });

// Scoped query bodies shared by the authorized web DAL and locked bot DAL.
export async function readPlan(tx: Tx, userId: string, month: string, integratedOnly = false) {
  const where = key(userId, month);
  const plan = await tx.monthlyPlan.findUnique({
    where: { userId_period: where, ...(integratedOnly ? { integrated: true } : {}) },
    include: { limits: { where, select: { categoryId: true, limitAmount: true, warningAt: true } },
      groups: { where, orderBy: { position: "asc" } },
      items: { where, orderBy: { position: "asc" } } },
  });
  if (!plan) return null;
  const lines = (index: number | null, saving: boolean): PlanItem[] => plan.items
    .filter(i => i.groupIndex === index).map(i => ({
      id: i.id, name: i.name, amount: i.amount.toFixed(2), paid: i.paid,
      ...(i.saving !== null && i.saving !== saving ? { saving: i.saving } : {}),
      ...(i.spendingType === "fixed" || i.spendingType === "flexible" ? { spendingType: i.spendingType } : {}),
      ...(i.linkKind && i.linkId ? { link: { kind: i.linkKind as PlanLink["kind"], id: i.linkId } } : {}),
    }));
  const loose = lines(null, false);
  const draft: MonthlyDraft = { integrated: plan.integrated, salary: plan.salary?.toFixed(2) ?? "",
    ...(storedCycle(plan) && { cycle: storedCycle(plan) }),
    groups: [...(loose.length ? [looseItems(loose)] : []),
      ...plan.groups.map(g => ({ name: g.name, saving: g.saving, categoryId: g.categoryId,
        items: lines(g.position, g.saving) }))] };
  const receipts = plan.items.flatMap(i => i.receiptId ? [{ itemId: i.id, id: i.receiptId }] : []);
  return { draft, receipts, limits: plan.limits, inheritSalary:plan.inheritSalary, revision: plan.revision, closeChoice: plan.closeChoice, closeAmount: plan.closeAmount?.toFixed(2) ?? null };
}

export function expenses(userId: string, month: string, cycle?: BudgetCycle) {
  const { start, end } = cycle ? { start: parseDate(cycle.start), end: parseDate(cycle.end) } : monthRange(month);
  return { userId, type: "EXPENSE" as const, occurredOn: { gte: start, lt: end } };
}

// Only income already present in this budget can overlap the opening funds.
// Re-evaluate that overlap when the owner changes a saved budget's dates.
async function paydayFunds(tx: Tx, userId: string, dates: { gte: Date; lt: Date }) {
  const start = dates.gte;
  const rows = await tx.paydayDecision.findMany({
    where: { userId, choice: "budget", payday: dates },
    select: { payday: true, amount: true, includedIncome: true },
  });
  let amount = new Decimal(0), overlap = new Decimal(0);
  for (const row of rows) {
    amount = amount.plus(row.amount);
    if (!row.includedIncome || row.payday <= start) continue;
    if (isoDay(start) <= isoDay(row.payday).slice(0, 7) + "-01") {
      overlap = overlap.plus(row.includedIncome);
    } else {
      const income = await tx.transaction.aggregate({ where: { userId, type: "INCOME",
        occurredOn: { gte: start, lt: row.payday } }, _sum: { amount: true } });
      overlap = overlap.plus(Decimal.min(row.includedIncome, income._sum.amount ?? 0));
    }
  }
  return { amount, overlap };
}

export async function calendarDeposits(tx: Tx, userId: string, month: string) {
  const { start, end } = monthRange(month);
  const legacy = await tx.monthlySaving.aggregate({ where: key(userId, month), _sum: { amount: true } });
  const dated = await tx.savingDay.aggregate({ where: { userId, day: { gte: start, lt: end } }, _sum: { amount: true } });
  const surplus = await tx.surplusContribution.aggregate({ where: key(userId, month), _sum: { amount: true } });
  return new Decimal(legacy._sum.amount ?? 0).plus(dated._sum.amount ?? 0).plus(surplus._sum.amount ?? 0).toFixed(2);
}

export async function monthlyActivity(tx: Tx, userId: string, month: string,
  receipts: { id: string; itemId: string }[], plan?: Awaited<ReturnType<typeof readPlan>>,
  cycle: BudgetCycle | null | undefined = plan?.draft.integrated ? plan.draft.cycle : undefined, today = todayInMalaysia()): Promise<Activity> {
  const ids = receipts.map(r => r.id);
  const range = cycle ?? calendarPeriod(month);
  const where = expenses(userId, month, cycle ?? undefined);
  const totals = await tx.transaction.groupBy({ by: ["categoryId"], where: { ...where, billId: null, id: { notIn: ids } },
    _sum: { amount: true } });
  // Linked bills follow the due period. Cash and wallets follow the payment date.
  const occurrences = await tx.transaction.findMany({ where: { userId, type: "EXPENSE", billId: { not: null },
    id: { notIn: ids }, OR: [{ occurredOn: where.occurredOn }, { billDueOn: where.occurredOn }] },
    select: { id: true, categoryId: true, amount: true, occurredOn: true, billDueOn: true, billId: true, billSettlement: true } });
  const cross = occurrences.filter(o => o.billDueOn && inPeriod(range, isoDay(o.billDueOn)) !== inPeriod(range, isoDay(o.occurredOn)));
  const allocated = new Set<string>();
  const pinned = new Set<string>();
  if (cross.length) {
    const links = await tx.monthlyItem.findMany({ where: { userId, OR: [
      { linkKind: "bill", linkId: { in: cross.map(o => o.billId!) },
        plan: { userId, integrated: true } },
      { receiptId: { in: cross.map(o => o.id) } },
    ] }, select: { period: true, linkId: true, receiptId: true, plan: { select: { cycleStart: true, cycleEnd: true } } } });
    for (const row of links) {
      if (row.receiptId) pinned.add(row.receiptId);
      else {
        const label = isoDay(row.period).slice(0, 7);
        const window = label === month ? range : storedCycle(row.plan) ?? calendarPeriod(label);
        for (const o of cross) if (row.linkId === o.billId && inPeriod(window, isoDay(o.billDueOn!))) allocated.add(o.id);
      }
    }
  }
  // One plan row can span multiple due dates. Only open occurrences still need funding.
  const schedules = await tx.recurringBill.findMany({where:{userId,active:true,nextDueOn:{lt:where.occurredOn.lt}}});
  const due = await amountsDue(tx,userId,schedules);
  const billOpen: Record<string,string> = {};
  for (const bill of schedules) {
    const dates = billsDueBetween(bill, where.occurredOn.gte,where.occurredOn.lt);
    if (dates.length) billOpen[bill.id] = dates.reduce((sum,d)=>sum.plus(due.atDate(bill,d)),new Decimal(0)).toFixed(2);
  }
  const expensesByDue = occurrences.flatMap(o => {
    const due = !!o.billDueOn && inPeriod(range, isoDay(o.billDueOn));
    const cash = inPeriod(range, isoDay(o.occurredOn));
    if (pinned.has(o.id) || !(allocated.has(o.id) ? due : cash)) return [];
    return [{ categoryId: o.categoryId, billId: due ? o.billId : null, transactionId: o.id,
      amount: o.amount.toFixed(2), partial: o.billSettlement === "partial" }];
  });
  const previous = month > "2000-01" ? await tx.monthlyPlan.findFirst({
    where: { ...key(userId, shiftMonth(month, -1)), integrated: true, closeChoice: { in: ["carry","save"] } },
    select: { closeChoice: true, closeAmount: true } }) : null;
  const linked = ids.length ? await tx.transaction.findMany({ where: { ...where, id: { in: ids } },
    select: { id: true, amount: true } }) : [];
  const income = await tx.transaction.aggregate({ where: { ...where, type: "INCOME" }, _sum: { amount: true } });
  const future = range.end > today ? await tx.transaction.aggregate({where:{userId,type:"INCOME",
    occurredOn:{...where.occurredOn,gt:parseDate(today)}},_sum:{amount:true}}) : null;
  const salary = await tx.salaryPlan.findUnique({ where: { userId }, select: { salary: true, payday: true } });
  const debts = await tx.debtPayment.groupBy({ by: ["debtId"], where: {
    userId, debt: { userId, receivable: false }, paidOn: where.occurredOn }, _sum: { amount: true } });
  // Older undated monthly totals stay on their original budget label.
  const legacy = await tx.monthlySaving.findMany({ where: key(userId, month) });
  const dated = await tx.savingDay.groupBy({ by: ["goalId"], where: { userId, day: where.occurredOn }, _sum: { amount: true } });
  const savings = new Map(legacy.map(row => [row.goalId, row.amount]));
  for (const row of dated) savings.set(row.goalId, row._sum.amount!.plus(savings.get(row.goalId) ?? 0));
  const surplus = await tx.surplusContribution.aggregate({ where: key(userId, month), _sum: { amount: true } });
  const payday = await paydayFunds(tx, userId, where.occurredOn);
  const cash = occurrences.filter(o => inPeriod(range, isoDay(o.occurredOn))).reduce((sum, o) => sum.plus(o.amount), new Decimal(0));
  const cashExpenses = totals.reduce((sum, t) => sum.plus(t._sum.amount!), cash).plus(linked.reduce((sum, t) => sum.plus(t.amount), new Decimal(0)));
  const carried = previous?.closeChoice === "carry" ? previous.closeAmount! : new Decimal(0);
  return { carry: carried.plus(payday.amount).toFixed(2),
    paydaySurplus: payday.amount.toFixed(2),
    paydayIncome: payday.overlap.toFixed(2),
    reserve: previous?.closeChoice === "save" ? previous.closeAmount!.toFixed(2) : "0.00",
    billOpen, futureIncome: future?._sum.amount?.toFixed(2) ?? "0.00",
    cashExpenses: cashExpenses.toFixed(2), closeChoice: plan?.closeChoice, closeAmount: plan?.closeAmount,
    income: income._sum.amount?.toFixed(2) ?? "0.00", template: salary?.salary.toFixed(2), payday: salary?.payday,
    salary: plan?.inheritSalary ? salary?.salary.toFixed(2) ?? null : null,
    expenses: [...totals.map(t => ({ categoryId: t.categoryId, billId: null, amount: t._sum.amount!.toFixed(2) })), ...expensesByDue],
    receipts: receipts.map(r => ({ ...r, amount: linked.find(l => l.id === r.id)?.amount.toFixed(2) ?? null })),
    debts: debts.map(d => ({ id: d.debtId, amount: d._sum.amount!.toFixed(2) })),
    surplusSaved: surplus._sum.amount?.toFixed(2) ?? "0.00",
    deposits: Array.from(savings, ([id, amount]) => ({ id, amount: amount.toFixed(2) })) };
}

async function integratedSnapshot(tx: Tx, userId: string, month: string, today: string) {
  const plan = await readPlan(tx, userId, month, true);
  if (!plan) return null;
  const activity = await monthlyActivity(tx, userId, month, plan.receipts, plan, plan.draft.cycle, today);
  const report = projectMonth(plan.draft, activity);
  const range = plan.draft.cycle ?? calendarPeriod(month);
  const days = inPeriod(range, today) ? periodDays({ start: today, end: range.end }) : 0;
  // A category warning never changes the amount allocated or the daily forecast.
  const settings = new Map(plan.limits.map(row => [row.categoryId, row]));
  const limits = linkedLimits(report).map(row => {
    const setting = settings.get(row.id);
    return { ...row, allocation: row.limit, follows: !setting?.limitAmount, configured: !!setting,
      limit: setting?.limitAmount?.toFixed(2) ?? row.limit, warningAt: setting?.warningAt ?? 80 };
  });
  const integrated = { ...report, limits, revision: plan.revision, month, days, ...range, cycle: plan.draft.cycle, closeAmount: plan.closeAmount,
    daily: days ? dailyAmount(new Decimal(report.everyday), days) : null };
  return { integrated, activity, plan };
}

export async function readIntegrated(tx: Tx, userId: string, month: string, today = todayInMalaysia()) {
  return (await integratedSnapshot(tx, userId, month, today))?.integrated ?? null;
}
export type IntegratedReport = NonNullable<Awaited<ReturnType<typeof readIntegrated>>>;

export async function readDashboardMonth(tx: Tx, userId: string, month: string, today: string) {
  const snapshot = await integratedSnapshot(tx, userId, month, today);
  if (!snapshot) return { integrated: null, budgetActions: null };
  const { integrated, activity, plan } = snapshot;
  // Keep the same due-month and pinned-receipt rules as the amounts above.
  const transactions: Record<string, string[]> = {};
  const bills = new Map(integrated.groups.flatMap(g => g.items.flatMap(i =>
    i.link?.kind === "bill" ? [[i.link.id, i.id] as const] : [])));
  for (const row of activity.expenses) {
    const itemId = row.billId && bills.get(row.billId);
    if (itemId && row.transactionId) (transactions[itemId] ??= []).push(row.transactionId);
  }
  for (const receipt of activity.receipts) if (receipt.amount) transactions[receipt.itemId] = [receipt.id];
  const canSave = integrated.end <= today && !plan.closeChoice && integrated.closable !== "0.00";
  const goals = canSave ? (await monthlyGoals(tx, userId)).filter(g => g.available !== "0.00") : [];
  const warningByCategory = Object.fromEntries(integrated.limits.map(limit => [limit.id, limit.warningAt]));
  return { integrated, budgetActions: { revision: plan.revision, closed: !!plan.closeChoice, transactions, goals, warningByCategory,
    closeChoice: plan.closeChoice, canSave } };
}
export type DashboardBudgetActions = NonNullable<Awaited<ReturnType<typeof readDashboardMonth>>["budgetActions"]>;
