import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { monthRange, parseDate } from "./dates";
import { calendarPeriod, cycleChanges, isoDay, storedCycle, type BudgetCycle, type CycleContext } from "./budget-period";

type Tx = Prisma.TransactionClient;

// Internal reads within the caller's authenticated transaction.
export async function activeBudgetMonth(tx: Tx, userId: string, day: string) {
  const date = parseDate(day);
  const row = await tx.monthlyPlan.findFirst({
    where: { userId, integrated: true, OR: [
      { cycleStart: { lte: date }, cycleEnd: { gt: date } },
      { cycleStart: null, period: monthRange(day.slice(0, 7)).start },
    ] }, select: { period: true },
  });
  return row ? isoDay(row.period).slice(0, 7) : null;
}

export async function cycleContext(tx: Tx, userId: string, month: string): Promise<CycleContext> {
  const period = monthRange(month).start;
  async function neighbour(before: boolean) {
    const plan = await tx.monthlyPlan.findFirst({
      where: { userId, integrated: true, period: before ? { lt: period } : { gt: period } },
      orderBy: { period: before ? "desc" : "asc" },
    });
    if (!plan) return null;
    const label = isoDay(plan.period).slice(0, 7);
    const cycle = storedCycle(plan);
    return { month: label, revision: plan.revision, closed: !!plan.closeChoice, cycle: !!cycle,
      ...(cycle ?? calendarPeriod(label)) };
  }
  const opening = await tx.paydayBalance.findUnique({ where: { userId } });
  const decided = opening && await tx.paydayDecision.findUnique({
    where: { userId_revision: { userId, revision: opening.revision } }, select: { revision: true },
  });
  return { before: await neighbour(true), after: await neighbour(false),
    opening: opening && { revision: opening.revision, start: isoDay(opening.startsOn), payday: isoDay(opening.payday), decided: !!decided } };
}

export const cycleFields = (cycle?: BudgetCycle) => ({
  cycleStart: cycle ? parseDate(cycle.start) : null,
  cycleEnd: cycle ? parseDate(cycle.end) : null,
});

// All period changes hold the same user row lock, including the first plan
// for a new label. Check both neighbours before changing either of them.
export async function alignCycle(tx: Tx, userId: string, month: string, current: BudgetCycle | undefined,
  next: BudgetCycle | undefined, reviewed?: Partial<Record<keyof CycleContext, string>>) {
  const context = await cycleContext(tx, userId, month);
  const { invalid, conflict, review, openingBoundary } = cycleChanges(month, current, next, context);
  if (invalid) throw new Error("CYCLE_DATES");
  if (conflict) throw new Error("CYCLE_CONFLICT");
  for (const side of ["before", "after", "opening"] as const) {
    if (review[side] !== reviewed?.[side]) throw new Error(reviewed ? "STALE" : "CYCLE_CONFLICT");
  }
  const range = next ?? calendarPeriod(month);
  for (const side of ["before", "after"] as const) {
    const adjacent = context[side];
    if (!adjacent || !review[side]) continue;
    const dates = side === "before" ? { start: adjacent.start, end: range.start } : { start: range.end, end: adjacent.end };
    const changed = await tx.monthlyPlan.updateMany({
      where: { userId, period: monthRange(adjacent.month).start, revision: adjacent.revision, integrated: true, closeChoice: null },
      data: { ...cycleFields(dates), revision: crypto.randomUUID() },
    });
    if (!changed.count) throw new Error("STALE");
  }
  if (review.opening && openingBoundary) {
    const changed = await tx.paydayBalance.updateMany({ where: { userId, revision: review.opening },
      data: { payday: parseDate(openingBoundary), revision: crypto.randomUUID() } });
    if (!changed.count) throw new Error("STALE");
  }
}
