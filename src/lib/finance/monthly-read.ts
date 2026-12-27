import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { monthRange, parseDate, todayInMalaysia } from "./dates";
import { dailyAmount } from "./payday-balance";
import { Decimal } from "./money";
import type { MonthlyDraft, PlanLink } from "./monthly-draft";
import { projectMonth, type Activity } from "./monthly-projection";

type Tx = Prisma.TransactionClient;
const key = (userId: string, month: string) => ({ userId, period: monthRange(month).start });

// Scoped query bodies shared by the authorized web DAL and locked bot DAL.
export async function readPlan(tx: Tx, userId: string, month: string, integratedOnly = false) {
  const where = key(userId, month);
  const plan = await tx.monthlyPlan.findUnique({
    where: { userId_period: where, ...(integratedOnly ? { integrated: true } : {}) },
    include: { groups: { where, orderBy: { position: "asc" },
      include: { items: { where, orderBy: { position: "asc" } } } } },
  });
  if (!plan) return null;
  const draft: MonthlyDraft = { integrated: plan.integrated, salary: plan.salary?.toFixed(2) ?? "",
    groups: plan.groups.map(g => ({ name: g.name, saving: g.saving, categoryId: g.categoryId,
      items: g.items.map(i => ({ id: i.id, name: i.name, amount: i.amount.toFixed(2), paid: i.paid,
        ...(i.linkKind && i.linkId ? { link: { kind: i.linkKind as PlanLink["kind"], id: i.linkId } } : {}) })) })) };
  const receipts = plan.groups.flatMap(g => g.items.flatMap(i => i.receiptId ? [{ itemId: i.id, id: i.receiptId }] : []));
  return { draft, receipts, revision: plan.revision };
}

export function expenses(userId: string, month: string) {
  const { start, end } = monthRange(month);
  return { userId, type: "EXPENSE" as const, occurredOn: { gte: start, lt: end } };
}


export async function monthlyActivity(tx: Tx, userId: string, month: string,
  receipts: { id: string; itemId: string }[]): Promise<Activity> {
  const ids = receipts.map(r => r.id);
  const where = expenses(userId, month);
  const totals = await tx.transaction.groupBy({ by: ["categoryId", "billId"], where: { ...where, id: { notIn: ids } },
    _sum: { amount: true } });
  const linked = ids.length ? await tx.transaction.findMany({ where: { ...where, id: { in: ids } },
    select: { id: true, amount: true } }) : [];
  const income = await tx.transaction.aggregate({ where: { ...where, type: "INCOME" }, _sum: { amount: true } });
  const salary = await tx.salaryPlan.findUnique({ where: { userId }, select: { salary: true } });
  const debts = await tx.debtPayment.groupBy({ by: ["debtId"], where: {
    userId, debt: { userId, receivable: false }, paidOn: where.occurredOn }, _sum: { amount: true } });
  const savings = await tx.monthlySaving.findMany({ where: key(userId, month) });
  return { income: income._sum.amount?.toFixed(2) ?? "0.00", salary: salary?.salary.toFixed(2) ?? null,
    expenses: totals.map(t => ({ categoryId: t.categoryId, billId: t.billId, amount: t._sum.amount!.toFixed(2) })),
    receipts: receipts.map(r => ({ ...r, amount: linked.find(l => l.id === r.id)?.amount.toFixed(2) ?? null })),
    debts: debts.map(d => ({ id: d.debtId, amount: d._sum.amount!.toFixed(2) })),
    deposits: savings.map(s => ({ id: s.goalId, amount: s.amount.toFixed(2) })) };
}

export async function readIntegrated(tx: Tx, userId: string, month: string, today = todayInMalaysia()) {
  const plan = await readPlan(tx, userId, month, true);
  if (!plan) return null;
  const activity = await monthlyActivity(tx, userId, month, plan.receipts);
  const report = projectMonth(plan.draft, activity);
  const { end } = monthRange(month);
  const days = today.startsWith(month) ? (end.getTime() - parseDate(today).getTime()) / 86400000 : 0;
  return { ...report, month, days, end: end.toISOString().slice(0, 10),
    daily: days ? dailyAmount(new Decimal(report.projected), days) : null };
}
export type IntegratedReport = NonNullable<Awaited<ReturnType<typeof readIntegrated>>>;
