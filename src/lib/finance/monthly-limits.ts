import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { monthRange } from "./dates";
import { Decimal } from "./money";
import { readIntegrated } from "./monthly-read";

type Edit = {
  period: string; categoryId: string; revision: string; limitAmount: string | null;
  // A Telegram amount edit keeps the reviewed category warning.
  warningAt?: number;
};

// Internal to an authenticated web write or a confirmed private-chat action.
// Both callers hold the user lock. Claim the plan revision before upserting.
export async function writeMonthlyLimit(tx: Prisma.TransactionClient, userId: string, edit: Edit) {
  const { categoryId, revision } = edit;
  const plan = await readIntegrated(tx, userId, edit.period);
  const current = plan?.limits.find(row => row.id === categoryId);
  if (!plan || !current || plan.revision !== revision || plan.closeAmount !== null) return false;
  const period = monthRange(edit.period).start;
  if (await tx.budget.findFirst({ where: { userId, categoryId, year: period.getUTCFullYear(), month: period.getUTCMonth() + 1 } })) return false;
  if (!await tx.category.findFirst({ where: { userId, id: categoryId, transactionType: "EXPENSE" } })) return false;
  const changed = await tx.monthlyPlan.updateMany({
    where: { userId, period, revision, integrated: true, closeChoice: null }, data: { revision: crypto.randomUUID() },
  });
  if (!changed.count) return false;
  const key = { userId, period, categoryId };
  const settings = {
    warningAt: edit.warningAt ?? current.warningAt,
    limitAmount: edit.limitAmount === null ? null : new Decimal(edit.limitAmount),
  };
  await tx.monthlyCategoryLimit.upsert({
    where: { userId_period_categoryId: key }, create: { ...key, ...settings }, update: settings,
  });
  return true;
}
