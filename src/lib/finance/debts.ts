import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { parseDate } from "./dates";
import { Decimal } from "./money";
import { billVersionValueSchema, dateSchema, idSchema, moneySchema, paymentDateSchema } from "./validation";

export const shortName = z.string().trim().min(1).max(60).regex(/^[^\p{Cc}]+$/u);
export const debtInput = z.object({
  person: shortName, receivable: z.boolean(), amount: moneySchema,
  openedOn: paymentDateSchema, dueOn: dateSchema.optional(), note: z.string().trim().max(120),
}).strict().refine(row => !row.dueOn || row.openedOn <= row.dueOn);
export const debtProposal = z.object({
  operation: z.literal("open_debt"), debt: debtInput,
}).strict();
export const repaymentProposal = z.object({
  operation: z.literal("repay_debt"), id: idSchema, version: billVersionValueSchema,
  person: shortName, receivable: z.boolean(), amount: moneySchema, remaining: moneySchema, paidOn: paymentDateSchema,
}).strict();

type Tx = Prisma.TransactionClient;
type WithPayments = { amount: Decimal; payments: { amount: Decimal }[] };

export function balance(row: WithPayments) {
  return row.payments.reduce((amount, payment) => amount.minus(payment.amount), row.amount);
}

// The payer and each guest receive one share. Allocate spare sen in list order.
export function splitShares(total: string, guests: string[]) {
  const names = z.array(shortName).min(1).max(20).parse(guests);
  if (new Set(names.map(n => n.toLowerCase())).size !== names.length) throw new Error("GUESTS");
  const sen = new Decimal(moneySchema.parse(total)).mul(100);
  const count = names.length + 1;
  const base = sen.divToInt(count);
  if (base.lt(1)) throw new Error("GUESTS");
  const extra = sen.mod(count);
  const share = (index: number) => base.plus(extra.gt(index) ? 1 : 0).div(100).toFixed(2);
  return { own: share(0), others: names.map((person, i) => ({ person, amount: share(i + 1) })) };
}

// Called inside an authorized web transaction or a claimed Telegram approval.
export function createDebt(tx: Tx, userId: string, input: z.output<typeof debtInput>, reminderConnectionId?: string, financialAccountId?: string | null) {
  const row = debtInput.parse(input);
  return tx.debt.create({ data: {
    ...row, userId, reminderConnectionId, financialAccountId, openedOn: parseDate(row.openedOn), dueOn: row.dueOn ? parseDate(row.dueOn) : null,
  } });
}

export async function recordRepayment(tx: Tx, userId: string, id: string, version: number, amount: string, paidOn: string, financialAccountId?: string | null) {
  const where = { userId, id, version };
  const debt = await tx.debt.findFirst({ where, include: { payments: { where: { userId } } } });
  const date = parseDate(paymentDateSchema.parse(paidOn));
  if (!debt || debt.openedOn > date) return null;
  const remaining = balance(debt).minus(moneySchema.parse(amount));
  if (remaining.lt(0)) return null;
  // Only one concurrent payment can consume this revision, even across web and chat.
  const claimed = await tx.debt.updateMany({ where, data: { version: { increment: 1 } } });
  if (!claimed.count) return null;
  const payment = await tx.debtPayment.create({ data: { userId, financialAccountId, debtId: id, paidOn: date, amount } });
  return { payment, remaining: remaining.toFixed(2), person: debt.person };
}
