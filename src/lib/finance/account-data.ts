import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { getAuth } from "@/lib/auth";
import { requireUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db";
import { authorize } from "./dal";
import { defaultCategories } from "./default-categories";

type Tx = Prisma.TransactionClient;
const alerts = z.enum(["hidden", "exceeded", "all"]);
const kind = z.enum(["RESET", "DELETE"]);
const seedIds = [
  "food",
  "transport",
  "bills",
  "home",
  "health",
  "leisure",
  "expense-other",
  "salary",
  "side-income",
  "income-other",
];

export async function saveAlerts(userId: string, preference: unknown, display?: unknown) {
  await authorize(userId, true);
  await getDatabase().user.update({
    where: { id: userId, isDemo: false },
    data: { categoryAlerts: alerts.parse(preference), categoryDisplay: z.enum(["expanded", "collapsed", "hidden"]).optional().parse(display) },
  });
}

async function review(tx: Tx, userId: string, sessionId: string, admin: boolean) {
  const where = { userId };
  const session = await tx.session.findFirstOrThrow({
    where: { ...where, id: sessionId, expiresAt: { gt: new Date() } },
    select: { createdAt: true },
  });
  const user = await tx.user.findFirstOrThrow({
    where: { id: userId, isDemo: false, suspended: false },
    select: { categoryAlerts: true, categoryDisplay: true, accessVersion: true, updatedAt: true },
  });
  const system = await tx.systemSettings.findUniqueOrThrow({ where: { id: 1 } });
  const [transactions, bills, goals, debts, wallets, plans, limits, contributions, categories, linked] =
    await Promise.all([
      tx.transaction.count({ where }),
      tx.recurringBill.count({ where }),
      tx.savingsGoal.count({ where }),
      tx.debt.count({ where }),
      tx.financialAccount.count({ where }),
      tx.monthlyPlan.count({ where }),
      tx.budget.count({ where }),
      tx.savingEntry.count({ where }),
      tx.category.count({ where }),
      tx.telegramConnection.count({ where }),
    ]);
  const counts = { transactions, bills, goals, debts, wallets, plans, limits, contributions, categories, linked };
  const fresh = Date.now() - session.createdAt.getTime() < 5 * 60_000;
  const blocked = admin && (!system.signupEnabled || system.maintenance);
  const token = createHmac("sha256", process.env.BETTER_AUTH_SECRET!)
    .update(JSON.stringify([userId, sessionId, counts, user, system.version]))
    .digest("hex");
  return { fresh, blocked, counts, token, alerts: user.categoryAlerts, display: user.categoryDisplay };
}
async function verifiedSession(userId: string) {
  const current = await getAuth().api.getSession({ headers: await headers(), query: { disableCookieCache: true } });
  if (!current || current.user.id !== userId) throw new Error("STALE");
  return current.session.id;
}

export async function accountReview(userId: string) {
  const owner = await requireUser(userId);
  const session = await verifiedSession(userId);
  return getDatabase().$transaction((tx) => review(tx, userId, session, owner.admin), {
    isolationLevel: "RepeatableRead",
  });
}

export async function clearAccountData(userId: string, input: unknown) {
  await authorize(userId, true);
  const owner = await requireUser(userId);
  const sessionId = await verifiedSession(userId);
  const request = z.strictObject({ kind, confirmation: z.string(), token: z.string().length(64) }).parse(input);
  if (request.confirmation !== request.kind) throw new Error("CONFIRM");
  await getDatabase().$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId} FOR UPDATE`;
      const state = await review(tx, userId, sessionId, owner.admin);
      if (!state.fresh || state.token !== request.token || (request.kind === "DELETE" && state.blocked))
        throw new Error("STALE");
      const where = { userId };
      // Revoke every pending write before removing referenced records. Global update
      // dedupe and abuse limits remain intact across signups.
      await tx.session.deleteMany({ where });
      // Retain the consumed UUIDs for the webhook retry window on reset.
      // Account deletion cascades them with the user. TelegramUpdate stays global.
      await tx.pendingTelegramAction.updateMany({
        where: { ...where, consumedAt: null },
        data: { consumedAt: new Date(), payload: Prisma.JsonNull },
      });
      await tx.telegramLinkToken.deleteMany({ where });
      await tx.telegramConnection.deleteMany({ where });
      await tx.transactionUndo.deleteMany({ where });
      await tx.monthlyPlan.deleteMany({ where });
      await tx.savingEntry.deleteMany({ where });
      await tx.savingDay.deleteMany({ where });
      await tx.monthlySaving.deleteMany({ where });
      await tx.surplusContribution.deleteMany({ where });
      await tx.paydayDecision.deleteMany({ where });
      await tx.paydayBalance.deleteMany({ where });
      await tx.salaryPlan.deleteMany({ where });
      await tx.budget.deleteMany({ where });
      await tx.transaction.deleteMany({ where });
      await tx.recurringBill.deleteMany({ where });
      await tx.debt.deleteMany({ where });
      await tx.walletMovement.deleteMany({ where });
      await tx.financialAccount.deleteMany({ where });
      await tx.category.deleteMany({ where });
      if (request.kind === "DELETE") {
        await tx.systemEvent.updateMany({ where: { actorId: userId }, data: { actorId: null } });
        await tx.systemEvent.updateMany({ where: { targetId: userId }, data: { targetId: null } });
        await tx.user.delete({ where: { id: userId } });
        return;
      }
      await tx.user.update({
        where: { id: userId },
        data: {
          walletsEnabled: false,
          walletVersion: { increment: 1 },
          accessVersion: { increment: 1 },
          categoryAlerts: "all",
          categoryDisplay: "expanded",
          aiParsingEnabled: false,
          deepseekParsingEnabled: false,
          deepseekChatEnabled: false,
          deepseekAssistantEnabled: false,
          deepseekFreeChatEnabled: false,
        },
      });
      await tx.category.createMany({
        data: defaultCategories.map((row, i) => ({ ...row, userId, id: userId + ":default:" + seedIds[i] })),
      });
    },
    { isolationLevel: "Serializable", timeout: 15000 },
  );
  return request.kind;
}
