import { z } from "zod";
import { movementSchema, walletSnapshot } from "@/lib/finance/wallet-core";
import { debtProposal, repaymentProposal } from "@/lib/finance/debts";
import { billDetailsSchema, billPaymentSchema, billVersionValueSchema, categorySchema, dateSchema, idSchema, moneySchema, monthSchema, tagSchema, transactionSchema, typeSchema } from "@/lib/finance/validation";
import { billDueDate } from "@/lib/finance/bill-schedule";
import { parseDate } from "@/lib/finance/dates";

const project = { tags: z.array(tagSchema).min(1).max(1).optional() };
export const proposalSchema = z.object({ ...project, transactions: z.array(transactionSchema).min(1).max(10) }).strict();
export const partialTransactionSchema = z.object({
  type: typeSchema,
  description: z.string().trim().min(1).max(500),
  occurredOn: dateSchema.optional(),
  amount: moneySchema.optional(),
  categoryId: idSchema.optional(),
}).strict();
const accountChoice = { wallet: walletSnapshot.optional() };
export const clarificationSchema = z.object({
  ...accountChoice, ...project,
  transactions: z.array(partialTransactionSchema).min(1).max(10),
  field: z.enum(["amount", "category", "date", "wallet"]),
  choices: z.array(idSchema).max(20).optional(),
  index: z.number().int().min(0).max(9),
}).strict().refine((value) => value.index < value.transactions.length, "INVALID_CLARIFICATION");

export type Proposal = z.infer<typeof proposalSchema>;
export type Clarification = z.infer<typeof clarificationSchema>;
export type PartialTransaction = z.infer<typeof partialTransactionSchema>;

const scheduledBillDetailsSchema = billDetailsSchema.extend({
  paymentLimit: z.number().int().min(1).max(1200).optional(),
  endsOn: dateSchema.optional(),
});
function validBillSchedule(bill: Partial<z.output<typeof scheduledBillDetailsSchema>>) {
  if (bill.paymentLimit && bill.endsOn) return false;
  if (!bill.nextDueOn) return true;
  if (bill.endsOn) return bill.endsOn >= bill.nextDueOn;
  if (!bill.paymentLimit || !bill.cadence) return true;
  if (!dateSchema.safeParse(bill.nextDueOn).success) return false;
  const nextDueOn = parseDate(bill.nextDueOn);
  const schedule = { cadence: bill.cadence, nextDueOn, dayOfMonth: nextDueOn.getUTCDate() };
  return billDueDate(schedule, bill.paymentLimit - 1).getUTCFullYear() <= 2100;
}
export const billDraftSchema = scheduledBillDetailsSchema.partial().refine(validBillSchedule);
export const billClarificationSchema = z.object({ operation: z.literal("create_bill"), bill: billDraftSchema }).strict();
export const billPaymentClarificationSchema = z.object({
  ...accountChoice,
  operation: z.literal("pay_bill"),
  payment: billPaymentSchema.omit({ description: true }).partial({ amount: true }),
  choices: z.array(idSchema).min(1).max(10).optional(),
}).strict();
export const billProposalSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("create_bill"), bill: scheduledBillDetailsSchema.refine(validBillSchedule) }).strict(),
  z.object({
    ...accountChoice, operation: z.literal("pay_bill"), billId: idSchema, version: billVersionValueSchema,
    name: billDetailsSchema.shape.name, nextDueOn: dateSchema, payment: billPaymentSchema, amountDue: moneySchema.optional(), regular: moneySchema.optional(),
    scheduleAfter: z.object({ nextDueOn: dateSchema.nullable(), progress: z.string().max(140) }).strict().optional(),
  }).strict(),
]);
const transactionChoice = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("edit"), amount: moneySchema }).strict(),
  z.object({ mode: z.literal("undo") }).strict(),
  z.object({ mode: z.literal("date"), occurredOn: dateSchema }).strict(),
  z.object({ mode: z.literal("rename"), description: transactionSchema.shape.description }).strict(),
  z.object({ mode: z.literal("category"), categoryId: idSchema, categoryName: categorySchema.shape.name }).strict(),
]);
export type TransactionChoice = z.output<typeof transactionChoice>;
export const transactionSelectionSchema = z.object({
  operation: z.literal("choose_transaction"), change: transactionChoice, choices: z.array(idSchema).min(1).max(10),
}).strict();
const dateTime = z.iso.datetime({ precision: 3 });
export const notificationSettingsSchema = z.object({
  billReminderDays: z.number().int().min(0).max(30).nullable(),
  budgetReminderPercent: z.number().int().min(1).max(100).nullable(),
  spendingAlerts: z.boolean().default(false),
  weeklyDigestDay: z.number().int().min(1).max(7).nullable(),
}).strict();
const goalSchema = z.object({ name: z.string().trim().min(1).max(60), target: moneySchema }).strict();
export const fundSchema = goalSchema.extend({ saved: moneySchema.optional(), monthly: moneySchema.optional() });
export type Fund = z.output<typeof fundSchema>;
export const purchaseSchema = z.object({
  operation: z.literal("plan_purchase"), item: goalSchema.shape.name, amount: moneySchema.optional(),
  months: z.number().int().min(1).max(120),
}).strict();
export type Purchase = z.output<typeof purchaseSchema>;
export const planningSchema = z.object({
  language: z.enum(["ms", "en"]).optional(),
  payday: z.number().int().min(1).max(31).optional(),
  goal: goalSchema.optional(),
  funds: z.array(fundSchema).max(7).optional(),
  extendedChat: z.literal(true).optional(),
  saved: moneySchema.optional(),
  monthly: moneySchema.optional(),
  priority: z.enum(["simpanan", "bil", "hutang"]).optional(),
  style: z.enum(["ringkas", "santai", "formal"]).optional(),
}).strict();
export type PlanningMemory = z.output<typeof planningSchema>;
export const financeMutationSchema = z.discriminatedUnion("operation", [
  movementSchema, debtProposal.extend(accountChoice), repaymentProposal.extend(accountChoice),
  z.object({
    operation: z.literal("planning_memory"), version: billVersionValueSchema,
    fundChange: z.object({ name: goalSchema.shape.name, remove: z.boolean() }).strict().optional(),
    next: planningSchema, field: z.enum(["payday", "goal", "saved", "monthly", "priority", "style", "funds", "extendedChat", "language", "all"]),
  }).strict(),
  z.object({
    operation: z.literal("delete_budget"), categoryId: idSchema, categoryName: categorySchema.shape.name,
    period: monthSchema, id: idSchema, amount: moneySchema, updatedAt: dateTime,
  }).strict(),
  z.object({
    operation: z.literal("manage_bill"), id: idSchema, version: billVersionValueSchema, name: billDetailsSchema.shape.name,
    nextDueOn: dateSchema, amount: moneySchema, active: z.boolean(),
    change: z.discriminatedUnion("mode", [
      z.object({ mode: z.literal("amount"), amount: moneySchema }).strict(),
      z.object({ mode: z.enum(["pause", "resume", "delete"]) }).strict(),
    ]),
  }).strict(),
  z.object({ operation: z.literal("create_category"), category: categorySchema }).strict(),
  z.object({ operation: z.literal("manage_category"), id: idSchema, category: categorySchema,
    change: z.discriminatedUnion("mode", [
      z.object({ mode: z.literal("rename"), name: categorySchema.shape.name }).strict(),
      z.object({ mode: z.literal("delete") }).strict(),
    ]),
  }).strict(),
  z.object({
    ...accountChoice, operation: z.literal("change_transaction"), change: transactionChoice,
    record: transactionSchema.extend({ id: idSchema, updatedAt: dateTime, categoryName: z.string().max(80) }),
    restore: z.object({ name: billDetailsSchema.shape.name, dueOn: dateSchema, version: billVersionValueSchema }).strict().optional(),
  }).strict(),
  z.object({
    operation: z.literal("set_budget"), categoryId: idSchema, categoryName: z.string().max(80),
    linked: z.strictObject({ revision: z.uuid(), amount: z.string().regex(/^\d{1,12}\.\d{2}$/), warningAt: z.number().int().min(1).max(99) }).optional(),
    period: z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/), amount: moneySchema,
    previous: z.object({ id: idSchema, amount: moneySchema, updatedAt: dateTime }).strict().nullable(),
  }).strict(),
  z.object({
    operation: z.literal("set_notifications"), version: billVersionValueSchema,
    previous: notificationSettingsSchema, next: notificationSettingsSchema,
  }).strict(),
]);
export const recordContextSchema = z.object({
  kind: z.enum(["bill", "transaction"]), ids: z.array(idSchema).min(1).max(10),
  relatedBillId: idSchema.optional(),
}).strict();
export const pendingProposalSchema = z.union([proposalSchema.extend({ ...accountChoice, billMatch: z.object({ id: idSchema, name: billDetailsSchema.shape.name, nextDueOn: dateSchema }).strict().optional(), duplicates: z.array(z.number().int().min(1).max(10)).max(10).optional() }), billProposalSchema, financeMutationSchema]);
// A selected field is a question, never an approvable financial change.
export const draftEditSchema = z.object({
  operation: z.literal("edit_draft"), draft: pendingProposalSchema,
  field: z.enum(["amount", "date", "category", "name", "wallet"]),
  index: z.number().int().min(0).max(9), choices: z.array(idSchema).max(6).optional(),
}).strict().refine(({ draft, index, field }) => "transactions" in draft
  ? index < draft.transactions.length : index === 0 && field === "amount");
export type DraftEdit = z.output<typeof draftEditSchema>;
export const pendingClarificationSchema = z.union([purchaseSchema, clarificationSchema, billClarificationSchema, billPaymentClarificationSchema, transactionSelectionSchema, draftEditSchema]);
export type BillDraft = z.infer<typeof billDraftSchema>;
export type BillProposal = z.infer<typeof billProposalSchema>;
export type BillClarification = z.infer<typeof billClarificationSchema>;
export type BillPaymentDraft = z.infer<typeof billPaymentClarificationSchema>["payment"];
export type FinanceMutation = z.infer<typeof financeMutationSchema>;
export type NotificationSettings = z.infer<typeof notificationSettingsSchema>;
export type RecordContext = z.infer<typeof recordContextSchema>;
