import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { parseDate, todayInMalaysia } from "./dates";
import { Decimal } from "./money";
import { moneySchema, idSchema, billVersionSchema } from "./validation";
import { walletBook, WalletError } from "./wallet-core";
import { planningSchema } from "@/lib/telegram/schemas";
import { funds, withFunds } from "@/lib/telegram/funds";
import { createHash } from "node:crypto";

type Tx = Prisma.TransactionClient;
export const savingFields = {
  savingFrom: idSchema.optional(),
  savingTo: idSchema.optional(),
  savingVersion: billVersionSchema.optional(),
  savingId: z.uuid().optional(),
  transferId: z.uuid().optional(),
};
const selection = z.object(savingFields);
type Choice = z.output<typeof selection>;
export const readSavingChoice = (form: FormData) => selection.parse(Object.fromEntries(form));

export function chatGoalId(connection: string, name: string) {
  return (
    "tg:" +
    createHash("sha256")
      .update(JSON.stringify([connection, name]))
      .digest("hex")
  );
}

// Internal helper. The caller already owns the user row and the goal revision.
export async function recordSaving(
  tx: Tx,
  userId: string,
  goalId: string | null,
  label: string,
  value: string,
  day = todayInMalaysia(),
  choice: Choice = {},
) {
  const amount = new Decimal(moneySchema.parse(value));
  const date = parseDate(day);
  const id = choice.savingId ?? crypto.randomUUID();
  let movementId: string | null = null;
  if (choice.savingFrom && choice.savingFrom !== "track") {
    const book = await walletBook(tx, userId);
    if (!book.enabled || book.version !== choice.savingVersion) throw new WalletError();
    if (choice.savingFrom === "existing") {
      const match = await tx.walletMovement.findFirst({
        where: {
          userId,
          id: z.uuid().parse(choice.transferId),
          fromId: { not: null },
          toId: { not: null },
          amount,
          occurredOn: date,
          saving: null,
        },
      });
      if (!match) throw new WalletError();
      movementId = match.id;
    } else {
      const source = book.rows.find((w) => w.id === choice.savingFrom);
      const dest = choice.savingTo && choice.savingTo !== "external" ? choice.savingTo : null;
      if (
        !source ||
        source.id === dest ||
        (dest && !book.rows.some((w) => w.id === dest)) ||
        day > book.today ||
        (source.snapshotOn && day < source.snapshotOn)
      )
        throw new WalletError();
      if (amount.gt(source.balance)) throw new WalletError("FUNDS");
      await tx.walletMovement.create({
        data: {
          id,
          userId,
          fromId: source.id,
          toId: dest,
          amount,
          note: goalId?.startsWith("tg:") ? "" : label,
          occurredOn: date,
        },
      });
      movementId = id;
    }
  }
  await tx.savingEntry.create({
    data: {
      id,
      userId,
      goalId,
      label: goalId?.startsWith("tg:") ? "" : label,
      day: date,
      amount,
      movementId,
      reused: choice.savingFrom === "existing",
    },
  });
  const key = { userId, day: date, goalId: goalId ?? id };
  await tx.savingDay.upsert({
    where: { userId_day_goalId: key },
    create: { ...key, amount },
    update: { amount: { increment: amount } },
  });
}

export async function reverseSaving(tx: Tx, userId: string, id: string) {
  const entry = await tx.savingEntry.findFirstOrThrow({ where: { userId, id } });
  const { goalId, amount, day } = entry;
  const key = { userId, day, goalId: goalId ?? id };
  const total = await tx.savingDay.findUniqueOrThrow({ where: { userId_day_goalId: key } });
  if (total.amount.lt(amount)) throw new Error("STALE");
  if (total.amount.eq(amount)) await tx.savingDay.deleteMany({ where: key });
  else await tx.savingDay.updateMany({ where: key, data: { amount: { decrement: amount } } });
  if (goalId?.startsWith("tg:")) {
    const link = await tx.telegramConnection.findUniqueOrThrow({ where: { userId } });
    const memory = planningSchema.parse(link.planningMemory ?? {});
    const list = funds(memory);
    const goal = list.find((g) => chatGoalId(link.id, g.name) === goalId);
    if (goal) {
      const left = new Decimal(goal.saved ?? 0).minus(amount);
      if (left.lt(0)) throw new Error("STALE");
      goal.saved = left.isZero() ? undefined : left.toFixed(2);
      await tx.telegramConnection.update({
        where: { userId, planningVersion: link.planningVersion },
        data: {
          planningMemory: planningSchema.parse(withFunds(memory, list)),
          planningVersion: { increment: 1 },
        },
      });
    }
  } else if (goalId) {
    const goal = await tx.savingsGoal.findFirst({ where: { userId, id: goalId } });
    if (goal) {
      if (!goal.saved || goal.saved.lt(amount)) throw new Error("STALE");
      await tx.savingsGoal.updateMany({
        where: { userId, id: goalId, version: goal.version },
        data: {
          saved: goal.saved.eq(amount) ? null : goal.saved.minus(amount),
          version: { increment: 1 },
        },
      });
    }
  }
  await tx.savingEntry.delete({ where: { userId, id } });
  if (entry.movementId && !entry.reused) await tx.walletMovement.delete({ where: { userId, id: entry.movementId } });
}
