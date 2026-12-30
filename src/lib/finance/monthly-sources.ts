import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { planningSchema, type PlanningMemory } from "@/lib/telegram/schemas";
import { funds, withFunds } from "@/lib/telegram/funds";
import { balance, recordRepayment } from "./debts";
import type { z } from "zod";
import type { billPaymentSchema } from "./validation";
import { amountsDue, saveBillPayment } from "./bill-payments";
import { monthRange, parseDate, todayInMalaysia } from "./dates";
import type { BudgetCycle } from "./budget-period";
import { Decimal } from "./money";
import { moneySchema } from "./validation";
import type { Target } from "./monthly-projection";
import { billsDueBetween } from "./bill-schedule";

type Tx = Prisma.TransactionClient;

// Transaction helpers only. Invoked after web authorization or under the
// locked private chat connection. Never use mutable Telegram list positions.
export function chatGoalId(connection: string, name: string) {
  return "tg:" + createHash("sha256").update(JSON.stringify([connection, name])).digest("hex");
}

export async function clearChatSavings(tx: Tx, userId: string) {
  const where = { userId, goalId: { startsWith: "tg:" } };
  await tx.monthlySaving.deleteMany({ where });
  await tx.savingDay.deleteMany({ where });
  // Keep the web close amount without storing any link back to the cleared profile.
  await tx.surplusContribution.updateMany({ where, data: { goalId: null } });
  await tx.paydayDecision.updateMany({ where, data: { goalId: null } });
}

export async function trackSaving(tx: Tx, userId: string, goalId: string, value: string, date = todayInMalaysia()) {
  const key = { userId, goalId, day: parseDate(date) };
  const amount = moneySchema.parse(value);
  await tx.savingDay.upsert({ where: { userId_day_goalId: key }, create: { ...key, amount },
    update: { amount: { increment: amount } } });
}

export async function trackChatSaving(tx: Tx, userId: string, connection: string, before: PlanningMemory, after: PlanningMemory) {
  const original = funds(before);
  for (const goal of funds(after)) {
    const prior = original.find(g => g.name === goal.name);
    if (!prior) continue;
    const delta = new Decimal(goal.saved ?? 0).minus(prior.saved ?? 0);
    if (delta.gt(0)) await trackSaving(tx, userId, chatGoalId(connection, goal.name), delta.toFixed(2));
  }
}

// Existing web and chat goals keep their original source and revision.
export async function monthlyTargets(tx: Tx, userId: string, month?: string, cycle?: BudgetCycle): Promise<Target[]> {
  const range = cycle ? { start: parseDate(cycle.start), end: parseDate(cycle.end) } : month ? monthRange(month) : null;
  const bills = await tx.recurringBill.findMany({ where: { userId }, orderBy: { name: "asc" } });
  const due = await amountsDue(tx, userId, bills);
  const debts = await tx.debt.findMany({ where: { userId, receivable: false },
    include: { payments: { where: { userId }, select: { amount: true } } }, orderBy: { person: "asc" } });
  return [
    ...bills.map(b => ({ kind: "bill" as const, id: b.id, name: b.name, version: b.version,
      scheduled: range && b.active ? billsDueBetween(b, range.start, range.end)[0]?.toISOString().slice(0, 10) : undefined,
      expected: b.amount.toFixed(2), outstanding: due.get(b.id)!.toFixed(2), completed: b.completed, active: b.active, wallet: b.financialAccountId,
      due: b.active && !b.completed ? b.nextDueOn.toISOString().slice(0, 10) : undefined })),
    ...debts.map(d => ({ kind: "debt" as const, id: d.id, name: d.person, version: d.version,
      wallet: d.financialAccountId, available: balance(d).toFixed(2) })),
    ...await monthlyGoals(tx, userId),
  ];
}

export async function monthlyGoals(tx: Tx, userId: string) {
  const goals = await tx.savingsGoal.findMany({ where: { userId }, orderBy: { name: "asc" } });
  const chat = await tx.telegramConnection.findUnique({ where: { userId },
    select: { id: true, planningVersion: true, planningMemory: true } });
  return [
    ...goals.map(g => ({ kind: "goal" as const, id: g.id, name: g.name, version: g.version, expected: g.monthly?.toFixed(2),
      available: Decimal.max(0, g.target.minus(g.saved ?? 0)).toFixed(2) })),
    ...(chat ? funds(planningSchema.parse(chat.planningMemory ?? {})).map(g => ({
      kind: "goal" as const, telegram: true, version: chat.planningVersion, name: g.name,
      id: chatGoalId(chat.id, g.name), expected: g.monthly, available: Decimal.max(0, new Decimal(g.target).minus(g.saved ?? 0)).toFixed(2),
    })) : []),
  ];
}

export async function postSource(tx: Tx, userId: string, target: Target, date: string, amount: string, wallet?: string | null,
  options: Pick<z.output<typeof billPaymentSchema>, "settlement" | "reviewedMatch"> = {}) {
  const { id, version } = target;
  if (target.kind === "debt") {
    if (!await recordRepayment(tx, userId, id, version, amount, date, wallet)) throw new Error("STALE");
    return;
  }
  if (target.kind === "bill") {
    if (!target.due || !await saveBillPayment(tx, userId, id, version,
      { description: target.name, occurredOn: date, amount, ...options }, "WEB", target.due, wallet)) throw new Error("STALE");
    return;
  }
  await creditGoal(tx, userId, target, amount);
  await trackSaving(tx, userId, id, amount, date);
}

// The caller records either a regular deposit or a month-end contribution in the same transaction.
export async function creditGoal(tx: Tx, userId: string, target: Target, amount: string) {
  const { id, version } = target;
  if (target.kind !== "goal" || !target.available || new Decimal(amount).gt(target.available)) throw new Error("STALE");
  if (target.telegram) {
    const connection = await tx.telegramConnection.findFirstOrThrow({ where: { userId, planningVersion: version } });
    const profile = planningSchema.parse(connection.planningMemory ?? {});
    const list = funds(profile);
    const goal = list.find(g => chatGoalId(connection.id, g.name) === id);
    if (!goal) throw new Error("STALE");
    goal.saved = new Decimal(goal.saved ?? 0).plus(amount).toFixed(2);
    const updated = await tx.telegramConnection.updateMany({ where: { userId, id: connection.id, planningVersion: version },
      data: { planningMemory: planningSchema.parse(withFunds(profile, list)), planningVersion: { increment: 1 } } });
    if (!updated.count) throw new Error("STALE");
  } else {
    const where = { userId, id, version };
    const goal = await tx.savingsGoal.findFirstOrThrow({ where });
    const saved = moneySchema.parse(new Decimal(goal.saved ?? 0).plus(amount).toFixed(2));
    if (!(await tx.savingsGoal.updateMany({ where, data: { saved, version: { increment: 1 } } })).count) throw new Error("STALE");
  }
}
