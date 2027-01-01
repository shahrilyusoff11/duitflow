import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { parseDate, todayInMalaysia } from "./dates";
import { Decimal } from "./money";
import { billVersionSchema, idSchema, moneySchema } from "./validation";

type Tx = Prisma.TransactionClient;
export class WalletError extends Error {
  constructor(readonly code: "CHANGED" | "DUPLICATE" | "FUNDS" | "LIMIT" | "MATCH" | "IN_USE" = "CHANGED") {
    super(code);
  }
}

export const walletFields = {
  walletId: z.union([z.literal(""), idSchema]).optional(),
  walletVersion: billVersionSchema.optional(),
};

export async function lockWalletOwner(tx: Tx, userId: string) {
  const [owner] = await tx.$queryRaw<{ walletsEnabled: boolean; walletVersion: number }[]>`
    SELECT "walletsEnabled", "walletVersion" FROM "User" WHERE "id" = ${userId} AND NOT "isDemo" FOR UPDATE`;
  if (!owner) throw new WalletError();
  return owner;
}

// A missing field on an OFF edit must preserve any earlier association. An
// explicitly empty choice while ON clears an optional association.
export async function selectWallet(tx: Tx, userId: string, selection: { walletVersion?: number; walletId?: string }, required = false) {
  const owner = await lockWalletOwner(tx, userId);
  if (selection.walletVersion === undefined && selection.walletId === undefined) {
    if (required && owner.walletsEnabled && await tx.financialAccount.count({ where: { userId } })) throw new WalletError();
    return undefined;
  }
  if (!owner.walletsEnabled || selection.walletVersion !== owner.walletVersion) throw new WalletError();
  if (selection.walletId === "" && !required) return null;
  const id = idSchema.parse(selection.walletId);
  if (!await tx.financialAccount.findFirst({ where: { userId, id }, select: { id: true } })) throw new WalletError();
  return id;
}

export function formWallet(form: FormData) {
  return z.object(walletFields).parse({ walletId: form.get("walletId") ?? undefined,
    walletVersion: form.get("walletVersion") ?? undefined });
}

// Shared only inside an authorized web or linked-chat transaction. Never
// persist a running total. A ledger edit, deletion or undo updates it once.
export async function walletBook(tx: Tx, userId: string, today = todayInMalaysia()) {
  const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { walletsEnabled: true, walletVersion: true } });
  const accounts = user.walletsEnabled ? await tx.financialAccount.findMany({
    where: { userId }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }, { id: "asc" }],
  }) : [];
  const cutoff = parseDate(today);
  const totals = accounts.length ? await tx.$queryRaw<{ id: string; change: Decimal }[]>`
    SELECT id, sum(delta) AS change FROM (
      SELECT "financialAccountId" AS id, CASE WHEN type = 'INCOME' THEN amount ELSE -amount END AS delta
        FROM "Transaction" t WHERE "userId" = ${userId} AND "occurredOn" <= ${cutoff} AND "financialAccountId" IS NOT NULL
        AND NOT "inOpening" AND NOT EXISTS (SELECT 1 FROM "FinancialAccount" a WHERE a.id=t."financialAccountId" AND a."userId"=t."userId" AND a."snapshotOn">t."occurredOn")
      UNION ALL
      SELECT "fromId", -amount FROM "WalletMovement" WHERE "userId" = ${userId} AND "occurredOn" <= ${cutoff}
      UNION ALL
      SELECT "toId", amount FROM "WalletMovement" WHERE "userId" = ${userId} AND "occurredOn" <= ${cutoff}
      UNION ALL
      SELECT "financialAccountId", CASE WHEN receivable THEN -amount ELSE amount END
        FROM "Debt" d WHERE NOT EXISTS (SELECT 1 FROM "FinancialAccount" a WHERE a.id=d."financialAccountId" AND a."userId"=d."userId" AND a."snapshotOn">d."openedOn") AND "userId" = ${userId} AND "openedOn" <= ${cutoff}
      UNION ALL
      SELECT p."financialAccountId", CASE WHEN d.receivable THEN p.amount ELSE -p.amount END
        FROM "DebtPayment" p JOIN "Debt" d ON d.id = p."debtId" AND d."userId" = p."userId"
        WHERE NOT EXISTS (SELECT 1 FROM "FinancialAccount" a WHERE a.id=p."financialAccountId" AND a."userId"=p."userId" AND a."snapshotOn">p."paidOn") AND p."userId" = ${userId} AND p."paidOn" <= ${cutoff}
    ) entries WHERE id IS NOT NULL GROUP BY id` : [];
  let sum = new Decimal(0);
  const rows = accounts.map(a => {
    const amount = new Decimal(a.opening ?? 0).plus(totals.find(t => t.id === a.id)?.change ?? 0);
    sum = sum.plus(amount);
    return { id: a.id, name: a.name, kind: a.kind, isDefault: a.isDefault,
      snapshotOn: a.snapshotOn?.toISOString().slice(0,10), savingsOnly:a.savingsOnly,
      opening: a.opening?.toFixed(2) ?? "0.00", balance: amount.toFixed(2) };
  });
  const spending = rows.filter(r=>!r.savingsOnly).reduce((n,r)=>n.plus(r.balance),new Decimal(0)).toFixed(2);
  return { spending, enabled: user.walletsEnabled, version: user.walletVersion, rows, total: sum.toFixed(2), today };
}

export type WalletBook = Awaited<ReturnType<typeof walletBook>>;
export const zeroOrMoney = z.union([z.string().trim().regex(/^(?:rm\s*)?0(?:\.0{1,2})?$/i).transform(() => "0.00"), moneySchema]);
const signed = z.string().regex(/^-?\d{1,20}\.\d{2}$/);
export const walletSnapshot = z.object({
  id: idSchema, name: z.string().min(1).max(40), version: z.number().int().nonnegative(), balance: signed,
}).strict();
export type Snapshot = z.output<typeof walletSnapshot>;

export function snapshot(book: WalletBook, id?: string): Snapshot | undefined {
  const row = id ? book.rows.find(r => r.id === id) : book.rows.find(r => r.isDefault);
  return row && { id: row.id, name: row.name, version: book.version, balance: row.balance };
}

export function sameSnapshot(old: Snapshot | undefined, current: Snapshot | undefined) {
  return old?.id === current?.id && old?.name === current?.name && old?.version === current?.version && old?.balance === current?.balance;
}

export const movementSchema = z.object({
  operation: z.literal("wallet_movement"), id: z.uuid(), account: walletSnapshot, destination: walletSnapshot.optional(),
  amount: moneySchema, credit: z.boolean(), note: z.string().trim().max(120), date: z.iso.date(),
}).strict();
export type Movement = z.output<typeof movementSchema>;

export function prepareMovement(book: WalletBook, id: string, other: string | null, input: string, note = "") {
  const account = snapshot(book, id);
  const destination = other ? snapshot(book, other) : undefined;
  if (!account || (other !== null && (!destination || other === id))) throw new WalletError();
  const delta = destination ? new Decimal(moneySchema.parse(input)).negated()
    : new Decimal(zeroOrMoney.parse(input)).minus(account.balance);
  if (delta.isZero()) throw new WalletError("MATCH");
  if (destination && delta.abs().gt(account.balance)) throw new WalletError("FUNDS");
  return movementSchema.parse({ operation: "wallet_movement", id: crypto.randomUUID(),
    account, destination, amount: delta.abs().toFixed(2), credit: delta.gt(0), note, date: book.today });
}

export function projectedBalance(m: Movement) {
  return new Decimal(m.account.balance).plus(m.credit ? m.amount : "-" + m.amount).toFixed(2);
}

// The owner row is locked by both callers. Recheck both snapshots and the
// local date before inserting a single two-sided movement.
export async function postMovement(tx: Tx, userId: string, m: Movement) {
  const book = await walletBook(tx, userId);
  if (!book.enabled || m.date !== book.today || !sameSnapshot(m.account, snapshot(book, m.account.id))) return null;
  if (m.destination && (m.credit || m.destination.id === m.account.id || new Decimal(m.account.balance).lt(m.amount)
    || !sameSnapshot(m.destination, snapshot(book, m.destination.id)))) return null;
  if (new Decimal(projectedBalance(m)).lt(0)) return null;
  return tx.walletMovement.create({ data: {
    userId, id: m.id, fromId: m.credit ? null : m.account.id, toId: m.credit ? m.account.id : m.destination?.id ?? null,
    amount: m.amount, note: m.note, occurredOn: parseDate(book.today),
  } });
}
