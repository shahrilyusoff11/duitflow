import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { sensitiveInput } from "@/lib/telegram/text";
import { activeBillNameTaken } from "./bill-payments";
import { parseDate } from "./dates";
import { calendarPeriod, inPeriod } from "./budget-period";
import { shortName } from "./debts";
import { literalMatch } from "./duplicates";
import type { MonthlyDraft } from "./monthly-draft";
import { isSaving } from "./monthly-draft";
import { billDetailsSchema, idSchema, moneySchema } from "./validation";

const categoryName = z.string().trim().min(1).max(80).regex(/^[^\p{Cc}]+$/u);
export const newSource = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("category"), name: categoryName }),
  z.strictObject({ kind: z.literal("goal"), target: moneySchema }),
  z.strictObject({ kind: z.literal("bill"), cadence: billDetailsSchema.shape.cadence,
    nextDueOn: billDetailsSchema.shape.nextDueOn, categoryId: idSchema.optional(), categoryName: categoryName.optional() })
    .refine(b => !!b.categoryId !== !!b.categoryName),
]);

// Only called on a parsed, claimed draft under the owner's lock. Creating and
// linking a source must roll back together with a failed plan save.
export async function createDraftSources(tx: Prisma.TransactionClient, userId: string, month: string, draft: MonthlyDraft) {
  const created = new Map<string, string>();
  async function category(name: string) {
    const key = name.toLowerCase();
    const existing = created.get(key);
    if (existing) return existing;
    if (await tx.category.findFirst({ where: { userId, transactionType: "EXPENSE", name: literalMatch(name) },
      select: { id: true } })) throw new Error("SOURCE_EXISTS");
    const row = await tx.category.create({ data: { userId, transactionType: "EXPENSE", name }, select: { id: true } });
    created.set(key, row.id);
    return row.id;
  }
  for (const group of draft.groups) for (const item of group.items) {
    const source = item.create;
    if (!source) continue;
    if (!draft.integrated || item.link || item.paid || (source.kind === "goal") !== isSaving(group, item)) {
      throw new Error("INVALID");
    }
    if (source.kind === "category") {
      item.link = { kind: "category", id: await category(source.name) };
    } else if (source.kind === "goal") {
      const name = shortName.refine(value => !sensitiveInput.test(value)).parse(item.name);
      if (await tx.savingsGoal.findFirst({ where: { userId, name: literalMatch(name) }, select: { id: true } })) {
        throw new Error("SOURCE_EXISTS");
      }
      const goal = await tx.savingsGoal.create({ data: { userId, name, target: source.target, monthly: item.amount },
        select: { id: true } });
      item.link = { kind: "goal", id: goal.id };
    } else {
      const categoryId = source.categoryId ?? await category(source.categoryName!);
      const data = billDetailsSchema.parse({ categoryId, name: item.name, amount: item.amount,
        cadence: source.cadence, nextDueOn: source.nextDueOn });
      if (!inPeriod(draft.cycle ?? calendarPeriod(month), data.nextDueOn) || !await tx.category.findFirst({
        where: { userId, id: categoryId, transactionType: "EXPENSE" }, select: { id: true },
      })) throw new Error("INVALID");
      if (await activeBillNameTaken(tx, userId, data.name)) throw new Error("SOURCE_EXISTS");
      const nextDueOn = parseDate(data.nextDueOn);
      const bill = await tx.recurringBill.create({ data: { ...data, userId, nextDueOn, dayOfMonth: nextDueOn.getUTCDate() },
        select: { id: true } });
      item.link = { kind: "bill", id: bill.id };
    }
    delete item.create;
  }
}
