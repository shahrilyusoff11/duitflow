import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { monthRange, parseDate, shiftMonth, todayInMalaysia } from "./dates";
import { dailyAmount } from "./payday-balance";
import { Decimal } from "./money";
import { looseItems, type MonthlyDraft, type PlanItem, type PlanLink } from "./monthly-draft";
import { projectMonth, type Activity } from "./monthly-projection";
import { monthlyGoals } from "./monthly-sources";

type Tx = Prisma.TransactionClient;
const key = (userId: string, month: string) => ({ userId, period: monthRange(month).start });

// Scoped query bodies shared by the authorized web DAL and locked bot DAL.
export async function readPlan(tx: Tx, userId: string, month: string, integratedOnly = false) {
  const where = key(userId, month);
  const plan = await tx.monthlyPlan.findUnique({
    where: { userId_period: where, ...(integratedOnly ? { integrated: true } : {}) },
    include: { groups: { where, orderBy: { position: "asc" } },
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
    groups: [...(loose.length ? [looseItems(loose)] : []),
      ...plan.groups.map(g => ({ name: g.name, saving: g.saving, categoryId: g.categoryId,
        items: lines(g.position, g.saving) }))] };
  const receipts = plan.items.flatMap(i => i.receiptId ? [{ itemId: i.id, id: i.receiptId }] : []);
  return { draft, receipts, revision: plan.revision, closeChoice: plan.closeChoice, closeAmount: plan.closeAmount?.toFixed(2) ?? null };
}

export function expenses(userId: string, month: string) {
  const { start, end } = monthRange(month);
  return { userId, type: "EXPENSE" as const, occurredOn: { gte: start, lt: end } };
}


export async function monthlyActivity(tx: Tx, userId: string, month: string,
  receipts: { id: string; itemId: string }[], plan?: Awaited<ReturnType<typeof readPlan>>): Promise<Activity> {
  const ids = receipts.map(r => r.id);
  const where = expenses(userId, month);
  const totals = await tx.transaction.groupBy({ by: ["categoryId"], where: { ...where, billId: null, id: { notIn: ids } },
    _sum: { amount: true } });
  // Bill allocations follow the due month. Cash and wallets follow the payment
  // date. Move a cross-month row only if its due month really tracks this bill.
  const occurrences = await tx.transaction.findMany({ where: { userId, type: "EXPENSE", billId: { not: null },
    id: { notIn: ids }, OR: [{ occurredOn: where.occurredOn }, { billDueOn: where.occurredOn }] },
    select: { id: true, categoryId: true, amount: true, occurredOn: true, billDueOn: true, billId: true, billSettlement: true } });
  const cross = occurrences.filter(o => o.billDueOn && o.billDueOn.toISOString().slice(0,7) !== o.occurredOn.toISOString().slice(0,7));
  const allocated = new Set<string>();
  const pinned = new Set<string>();
  if (cross.length) {
    const links = await tx.monthlyItem.findMany({ where: { userId, OR: [
      { linkKind: "bill", linkId: { in: cross.map(o => o.billId!) },
        period: { in: cross.map(o => monthRange(o.billDueOn!.toISOString().slice(0,7)).start) },
        plan: { userId, integrated: true } },
      { receiptId: { in: cross.map(o => o.id) } },
    ] }, select: { period: true, linkId: true, receiptId: true } });
    for (const row of links) {
      if (row.receiptId) pinned.add(row.receiptId);
      else allocated.add(row.period.toISOString().slice(0,7) + ":" + row.linkId);
    }
  }
  const open = occurrences.filter(o => o.billSettlement === "partial" && o.billDueOn?.toISOString().startsWith(month));
  const partialBills = open.length ? await tx.recurringBill.findMany({ where: {
    userId, id: { in: open.map(o => o.billId!) }, nextDueOn: where.occurredOn },
    select: { id: true, amount: true } }) : [];
  const expensesByDue = occurrences.flatMap(o => {
    const due = o.billDueOn!.toISOString().slice(0,7);
    const cash = o.occurredOn.toISOString().slice(0,7);
    const linked = allocated.has(due + ":" + o.billId);
    if (pinned.has(o.id) || (linked ? due : cash) !== month) return [];
    return [{ categoryId: o.categoryId, billId: due === month ? o.billId : null, transactionId: o.id,
      amount: o.amount.toFixed(2), partial: o.billSettlement === "partial" }];
  });
  const previous = month > "2000-01" ? await tx.monthlyPlan.findFirst({
    where: { ...key(userId, shiftMonth(month, -1)), integrated: true, closeChoice: { in: ["carry","save"] } },
    select: { closeChoice: true, closeAmount: true } }) : null;
  const linked = ids.length ? await tx.transaction.findMany({ where: { ...where, id: { in: ids } },
    select: { id: true, amount: true } }) : [];
  const income = await tx.transaction.aggregate({ where: { ...where, type: "INCOME" }, _sum: { amount: true } });
  const salary = await tx.salaryPlan.findUnique({ where: { userId }, select: { salary: true } });
  const debts = await tx.debtPayment.groupBy({ by: ["debtId"], where: {
    userId, debt: { userId, receivable: false }, paidOn: where.occurredOn }, _sum: { amount: true } });
  const savings = await tx.monthlySaving.findMany({ where: key(userId, month) });
  const surplus = await tx.surplusContribution.aggregate({ where: key(userId, month), _sum: { amount: true } });
  const cash = occurrences.filter(o => o.occurredOn.toISOString().startsWith(month)).reduce((sum, o) => sum.plus(o.amount), new Decimal(0));
  const cashExpenses = totals.reduce((sum, t) => sum.plus(t._sum.amount!), cash).plus(linked.reduce((sum, t) => sum.plus(t.amount), new Decimal(0)));
  return { carry: previous?.closeChoice === "carry" ? previous.closeAmount!.toFixed(2) : "0.00",
    reserve: previous?.closeChoice === "save" ? previous.closeAmount!.toFixed(2) : "0.00",
    billPrices: Object.fromEntries(partialBills.map(b => [b.id,b.amount.toFixed(2)])),
    cashExpenses: cashExpenses.toFixed(2), closeChoice: plan?.closeChoice, closeAmount: plan?.closeAmount,
    income: income._sum.amount?.toFixed(2) ?? "0.00", salary: salary?.salary.toFixed(2) ?? null,
    expenses: [...totals.map(t => ({ categoryId: t.categoryId, billId: null, amount: t._sum.amount!.toFixed(2) })), ...expensesByDue],
    receipts: receipts.map(r => ({ ...r, amount: linked.find(l => l.id === r.id)?.amount.toFixed(2) ?? null })),
    debts: debts.map(d => ({ id: d.debtId, amount: d._sum.amount!.toFixed(2) })),
    surplusSaved: surplus._sum.amount?.toFixed(2) ?? "0.00",
    deposits: savings.map(s => ({ id: s.goalId, amount: s.amount.toFixed(2) })) };
}

async function integratedSnapshot(tx: Tx, userId: string, month: string, today: string) {
  const plan = await readPlan(tx, userId, month, true);
  if (!plan) return null;
  const activity = await monthlyActivity(tx, userId, month, plan.receipts, plan);
  const report = projectMonth(plan.draft, activity);
  const { end } = monthRange(month);
  const days = today.startsWith(month) ? (end.getTime() - parseDate(today).getTime()) / 86400000 : 0;
  const integrated = { ...report, month, days, end: end.toISOString().slice(0, 10), closeAmount: plan.closeAmount,
    daily: days ? dailyAmount(new Decimal(report.projected), days) : null };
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
  const canSave = month < today.slice(0, 7) && !plan.closeChoice && integrated.closable !== "0.00";
  const goals = canSave ? (await monthlyGoals(tx, userId)).filter(g => g.available !== "0.00") : [];
  return { integrated, budgetActions: { revision: plan.revision, closed: !!plan.closeChoice, transactions, goals,
    closeChoice: plan.closeChoice, canSave } };
}
export type DashboardBudgetActions = NonNullable<Awaited<ReturnType<typeof readDashboardMonth>>["budgetActions"]>;
