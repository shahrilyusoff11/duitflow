import { categoryIcons, categoryColours } from "./category-style";
import { z } from "zod";
import { parseMoney } from "./money";
import { monthRange, parseDate, todayInMalaysia } from "./dates";

export const idSchema = z.string().min(1).max(100);
export const typeSchema = z.enum(["INCOME", "EXPENSE"]);
export const moneySchema = z.string().max(80).transform((value, ctx) => {
  try { return parseMoney(value).toFixed(2); }
  catch { ctx.addIssue({ code: "custom", message: "Amaun tidak sah. Gunakan contohnya RM12.50; maksimum RM10,000,000." }); return z.NEVER; }
});
export const dateSchema = z.string().refine((value) => { try { parseDate(value); return true; } catch { return false; } }, "Tarikh tidak sah (2000–2100).");
export const monthSchema = z.string().refine((value) => { try { monthRange(value); return true; } catch { return false; } }, "Bulan tidak sah (2000–2100).");
export const categorySchema = z.object({ name: z.string().trim().min(1).max(80), transactionType: typeSchema,
  icon:z.enum(categoryIcons).nullish(),colour:z.enum(categoryColours).nullish() }).strict();
export const tagSchema = z.string().trim().min(1).max(40).regex(/^[^,\p{Cc}]+$/u);
export const tagListSchema = z.string().max(350).transform(text => text.trim() ? text.split(",").map(tag => tag.trim()) : [])
  .pipe(z.array(tagSchema).max(8)).transform(tags => [...new Set(tags)]);
export const transactionSchema = z.object({
  amount: moneySchema, type: typeSchema, categoryId: idSchema, description: z.string().trim().min(1).max(500),
  occurredOn: dateSchema,
}).strict();
export const webTransactionSchema = transactionSchema.extend({ tags: tagListSchema.optional() });
export const budgetSchema = z.object({ categoryId: idSchema, period: monthSchema, limitAmount: moneySchema, warningAt: z.coerce.number().int().min(1).max(99) }).strict();
export const budgetVersionSchema = z.iso.datetime({ precision: 3 }).transform((value) => new Date(value));
export const budgetCopyLimit = 100;
export const budgetCopySchema = z.object({
  period: monthSchema.refine((period) => period > "2000-01"),
  selections: z.array(z.string().min(1).max(1200)).min(1).max(budgetCopyLimit)
    .refine((rows) => new Set(rows).size === rows.length),
}).strict();
export const billDetailsSchema = z.object({
  name: z.string().trim().min(1).max(80),
  amount: moneySchema,
  categoryId: idSchema,
  cadence: z.enum(["MONTHLY", "YEARLY"]),
  nextDueOn: dateSchema,
}).strict();
export const billSchema = billDetailsSchema.extend({ variable: z.boolean().optional(), active: z.enum(["yes", "no"]).transform((value) => value === "yes") });
export const billVersionValueSchema = z.number().int().min(0).max(2_147_483_647);
export const billVersionSchema = z.string().regex(/^\d{1,10}$/).transform(Number).pipe(billVersionValueSchema);
export const paymentDateSchema = dateSchema.refine((date) => date <= todayInMalaysia(), "Tarikh bayaran tidak boleh selepas hari ini.");
export const settlementFields = {
  settlement: z.enum(["full","discount","partial","permanent","other"]).optional(),
  reviewedMatch: z.string().max(200).optional(),
};
export const billPaymentSchema = transactionSchema.omit({ type: true, categoryId: true }).extend({ occurredOn: paymentDateSchema, ...settlementFields });
export const filterSchema = z.object({
  tag: tagSchema.optional(), walletId: idSchema.optional(),
  from: dateSchema.optional(), to: dateSchema.optional(), categoryId: idSchema.optional(), type: typeSchema.optional(),
  search: z.string().trim().max(100).optional(), page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
}).strict().refine((value) => !value.from || !value.to || value.from <= value.to, "Julat tarikh tidak sah.");
