import "server-only";
import type { Prisma, Transaction } from "@/generated/prisma/client";
import { literalMatch } from "./duplicates";
import { parseDate } from "./dates";
import { Decimal } from "./money";
import { billAfterPayment } from "./bill-schedule";
import type { billPaymentSchema } from "./validation";
import type { z } from "zod";

type Tx = Prisma.TransactionClient;
type Receipt = Pick<Transaction, "billId" | "billDueOn" | "billPaidVersion" | "billSettlement" | "billPreviousAmount" | "paymentTrackingKnown">;

// The owner is locked before creating or reactivating a schedule on either channel.
export async function activeBillNameTaken(tx: Tx, userId: string, name: string, exceptId?: string) {
  return !!await tx.recurringBill.findFirst({
    where: { userId, active: true, name: literalMatch(name), ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
}

type Scheduled = { id: string; nextDueOn: Date; amount: Decimal };
export async function amountsDue(tx: Pick<Tx,"transaction" | "billStatement">, userId: string, bills: Scheduled[]) {
  const statements = bills.length ? await tx.billStatement.findMany({
    where: { userId, billId: { in: bills.map(b => b.id) }, bill: { variable: true } },
  }) : [];
  const prices = new Map(statements.map(s => [s.billId + "/" + s.dueOn.getTime(),s.amount]));
  const price = (bill: Scheduled, due: Date) => prices.get(bill.id + "/" + due.getTime());
  const amounts = new Map(bills.map(b => [b.id, new Decimal(price(b,b.nextDueOn) ?? b.amount)]));
  const result = Object.assign(amounts, { price, atDate(bill: Scheduled, due: Date) {
    return due.getTime() === bill.nextDueOn.getTime() ? amounts.get(bill.id)! : price(bill,due) ?? bill.amount;
  } });
  if (!bills.length) return result;
  const rows = await tx.transaction.groupBy({ by: ["billId","billDueOn"],
    where: { userId, billSettlement: "partial", billId: { in: bills.map(b => b.id) },
      billDueOn: { in: bills.map(b => b.nextDueOn) } }, _sum: { amount: true } });
  const dates = new Map(bills.map(b => [b.id, b.nextDueOn.getTime()]));
  for (const row of rows) if (row.billId && dates.get(row.billId) === row.billDueOn?.getTime()) {
    amounts.set(row.billId, Decimal.max(0, amounts.get(row.billId)!.minus(row._sum.amount!)));
  }
  return result;
}

export class PaymentMatch extends Error {
  constructor(public token: string, public reusable: boolean) { super("PAYMENT_MATCH"); }
}

// Call inside the same transaction that claims the web form or Telegram action.
export async function saveBillPayment(
  tx: Tx, userId: string, billId: string, version: number, payment: z.output<typeof billPaymentSchema>,
  source: Transaction["source"], expectedDue?: string, financialAccountId?: string | null,
) {
  const where = { id: billId, userId, active: true, version, ...(expectedDue ? { nextDueOn: parseDate(expectedDue) } : {}) };
  const bill = await tx.recurringBill.findFirst({ where });
  if (!bill) return null;
  const { settlement = "full", reviewedMatch, ...details } = payment;
  const amount = new Decimal(payment.amount);
  const remaining = (await amountsDue(tx, userId, [bill])).get(bill.id)!;
  const partial = settlement === "partial";
  const permanent = settlement === "permanent";
  if ((partial || settlement === "discount") && amount.gte(remaining)) return null;
  if (permanent && (bill.variable || !remaining.eq(bill.amount))) return null;
  const occurredOn = parseDate(payment.occurredOn);
  const match = await tx.transaction.findFirst({ where: { userId, type: "EXPENSE", occurredOn, amount,
    OR: [{ billId, billDueOn: bill.nextDueOn }, { billId: null, description: literalMatch(bill.name) }, { billId: null, description: literalMatch(details.description) }] },
    orderBy: { updatedAt: "desc" },
    select: { id: true, updatedAt: true, billId: true, categoryId: true, financialAccountId: true } });
  let reuse = false;
  if (match) {
    const token = match.id + "@" + match.updatedAt.toISOString();
    const reusable = !match.billId && match.financialAccountId === (financialAccountId ?? null)
      && !await tx.monthlyItem.findFirst({ where: { userId, receiptId: match.id }, select: { id: true } });
    reuse = reusable && reviewedMatch === "reuse:" + token;
    if (!reuse && reviewedMatch !== "new:" + token) throw new PaymentMatch(token, reusable);
  } else if (reviewedMatch) return null;
  const schedule = partial ? { active: true, nextDueOn: bill.nextDueOn } : billAfterPayment(bill);
  const claimed = await tx.recurringBill.updateMany({ where, data: {
    ...schedule, ...(permanent ? { amount } : {}), version: { increment: 1 } } });
  if (!claimed.count) return null;
  const fields = { billId, billDueOn: bill.nextDueOn, billPaidVersion: version + 1, billSettlement: settlement,
    billPreviousAmount: permanent ? bill.amount : null, categoryId: bill.categoryId };
  if (reuse && match) {
    const updated = await tx.transaction.update({ where: { id: match.id, userId, updatedAt: match.updatedAt, billId: null },
      data: { ...fields, paymentTrackingKnown: true, updatedAt: nextLedgerTimestamp(match.updatedAt) },
      include: { category: { select: { name: true } } } });
    return { record: updated, nextDueOn: schedule.active ? schedule.nextDueOn : null };
  }
  const record = await tx.transaction.create({
    data: { ...details, userId, source, financialAccountId, type: "EXPENSE", amount, occurredOn, ...fields },
    include: { category: { select: { name: true } } },
  });
  return { record, nextDueOn: schedule.active ? schedule.nextDueOn : null };
}

export async function lockLedgerRecord(tx: Tx, userId: string, id: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Transaction" WHERE "id" = ${id} AND "userId" = ${userId} FOR UPDATE`;
  return rows.length ? tx.transaction.findFirst({ where: { userId, id } }) : null;
}

// updatedAt is also the web form's revision. Even two edits in the same
// millisecond must produce distinct revisions while the row is locked.
export function nextLedgerTimestamp(previous: Date) {
  return new Date(Math.max(Date.now(), previous.getTime() + 1));
}

export async function getBillRestoration(tx: Tx, userId: string, record: Receipt) {
  if (!record.paymentTrackingKnown) return { kind: "LEGACY" as const };
  if (!record.billId || !record.billDueOn || record.billPaidVersion === null) return { kind: "ORDINARY" as const };
  const bill = await tx.recurringBill.findFirst({
    where: { id: record.billId, userId, ...(record.billSettlement === "partial"
      ? { nextDueOn: record.billDueOn, active: true } : { version: record.billPaidVersion, paymentsMade: { gt: 0 } }) },
    select: { id: true, name: true, version: true, active: true },
  });
  if (!bill) return { kind: "BILL_CHANGED" as const };
  if (!bill.active && await activeBillNameTaken(tx, userId, bill.name)) return { kind: "BILL_NAME_IN_USE" as const };
  return { kind: "RESTORE" as const, id: bill.id, name: bill.name, version: bill.version, due: record.billDueOn };
}

// The caller locks the ledger row. A later payment or schedule edit makes the
// version stale, so neither the ledger nor the schedule is changed.
export async function restoreBillPayment(tx: Tx, userId: string, record: Receipt): Promise<"OK" | "BILL_CHANGED" | "BILL_NAME_IN_USE"> {
  const restoration = await getBillRestoration(tx, userId, record);
  if (restoration.kind === "ORDINARY") return "OK";
  if (restoration.kind === "LEGACY") return "BILL_CHANGED";
  if (restoration.kind !== "RESTORE") return restoration.kind;
  if (record.billSettlement === "partial") {
    const write = await tx.recurringBill.updateMany({ where: { userId, id: restoration.id, version: restoration.version },
      data: { version: { increment: 1 } } });
    return write.count ? "OK" : "BILL_CHANGED";
  }
  const result = await tx.recurringBill.updateMany({
    where: { userId, id: restoration.id, version: restoration.version },
    data: { ...(record.billPreviousAmount ? { amount: record.billPreviousAmount } : {}), active: true, completed: false, nextDueOn: restoration.due, paymentsMade: { decrement: 1 }, version: { increment: 1 } },
  });
  return result.count === 1 ? "OK" : "BILL_CHANGED";
}
