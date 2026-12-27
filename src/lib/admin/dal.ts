import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { Prisma, TelegramAiMode } from "@/generated/prisma/client";
import { requireAdmin, AccessError } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db";
import { getAiConfig } from "@/lib/config/ai";
import { isTelegramConfigured } from "@/lib/config/telegram";
import { todayInMalaysia } from "@/lib/finance/dates";
import { idSchema } from "@/lib/finance/validation";

const switches = {
  TELEGRAM: "telegramEnabled", SIGNUP: "signupEnabled", MAINTENANCE: "maintenance",
} as const;
const version = z.number().int().nonnegative().max(2147483646);
const changeSchema = z.discriminatedUnion("operation", [
  z.strictObject({ operation: z.literal("AI"), mode: z.enum(TelegramAiMode), version }),
  z.strictObject({ operation: z.enum(["TELEGRAM", "SIGNUP", "MAINTENANCE"]), enabled: z.boolean(), version }),
  z.strictObject({ operation: z.literal("ANNOUNCEMENT"), text: z.string().trim().max(400), version }),
  z.strictObject({ operation: z.enum(["SUSPEND", "RESTORE", "REVOKE"]), target: idSchema, version }),
]);
export type AdminChange = z.infer<typeof changeSchema>;
export class StaleAdminChange extends Error {}

async function authorize(userId: string) {
  const admin = await requireAdmin(userId);
  idSchema.parse(userId);
  return admin.id;
}

export async function changeSystem(userId: string, input: unknown) {
  const actorId = await authorize(userId);
  const change = changeSchema.parse(input);
  return getDatabase().$transaction(async tx => {
    const { operation: kind, version } = change;
    if ("target" in change) {
      // This ID selects a managed account, never the acting identity.
      const targetId = change.target;
      if (targetId === actorId) throw new AccessError("FORBIDDEN");
      const result = await tx.user.updateMany({
        where: { id: targetId, accessVersion: version, isDemo: false, suspended: kind === "RESTORE" },
        data: { accessVersion: { increment: 1 }, suspended: kind === "SUSPEND" },
      });
      if (result.count !== 1) throw new StaleAdminChange();
      if (kind !== "RESTORE") await tx.session.deleteMany({ where: { userId: targetId } });
      if (kind === "SUSPEND") {
        const consumedAt = new Date();
        await tx.telegramLinkToken.updateMany({ where: { userId: targetId, consumedAt: null }, data: { consumedAt, pendingTelegramUserId: null } });
        await tx.pendingTelegramAction.updateMany({ where: { userId: targetId, consumedAt: null }, data: { consumedAt, payload: Prisma.JsonNull } });
      }
      await tx.systemEvent.create({ data: { kind, actorId, targetId } });
      return;
    }
    // Each change touches just one control. A stale tab cannot silently
    // re-enable a paid feature after a later administration decision.
    const aiMode = change.operation === "AI" ? change.mode : null;
    const enabled = change.operation === "AI" ? change.mode !== "OFF" : "text" in change ? Boolean(change.text) : change.enabled;
    const data = change.operation === "AI" ? { aiMode: change.mode }
      : "text" in change ? { announcement: change.text } : { [switches[change.operation]]: change.enabled };
    const updated = await tx.systemSettings.updateMany({
      where: { id: 1, version }, data: { ...data, version: { increment: 1 } },
    });
    if (updated.count !== 1) throw new StaleAdminChange();
    await tx.systemEvent.create({ data: { kind, actorId, enabled, aiMode } });
  });
}

const pageSize = 15;
export const pageNumber = z.coerce.number().int().min(1).max(100000).catch(1);

export async function adminAccounts(userId: string, page: number) {
  const actor = await authorize(userId);
  const now = new Date();
  const rows = await getDatabase().user.findMany({
    where: { isDemo: false },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip: (pageNumber.parse(page) - 1) * pageSize, take: pageSize + 1,
    select: { id: true, name: true, email: true, createdAt: true, suspended: true, accessVersion: true,
      _count: { select: { sessions: { where: { expiresAt: { gt: now } } } } } },
  });
  return { more: rows.length > pageSize, rows: rows.slice(0, pageSize).map(row => ({
    id: row.id, self: row.id === actor, name: row.name, email: row.email, createdAt: row.createdAt,
    suspended: row.suspended, version: row.accessVersion, sessions: row._count.sessions,
  })) };
}

export async function adminEvents(userId: string, page: number) {
  await authorize(userId);
  const db = getDatabase();
  const rows = await db.systemEvent.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (pageNumber.parse(page) - 1) * pageSize, take: pageSize + 1,
    select: { id: true, createdAt: true, kind: true, enabled: true, aiMode: true, targetId: true, actorId: true },
  });
  const targets = await db.user.findMany({
    where: { id: { in: rows.flatMap(r => r.targetId ? [r.targetId] : []) } },
    select: { id: true, email: true },
  });
  return { more: rows.length > pageSize, rows: rows.slice(0, pageSize).map(({ targetId, actorId, ...row }) => ({
    ...row, byAdmin: !!actorId, target: targets.find(target => target.id === targetId)?.email,
  })) };
}

export async function adminOverview(userId: string) {
  await authorize(userId);
  const db = getDatabase();
  const now = new Date();
  const day = new Date(now.getTime() - 86_400_000);
  const midnight = new Date(todayInMalaysia(now) + "T00:00:00+08:00");
  const base = { isDemo: false };
  const [settings, users, active, joined, linked, updates, failed, last, attempts, failures] = await db.$transaction([
    db.systemSettings.findUniqueOrThrow({ where: { id: 1 } }),
    db.user.count({ where: base }),
    db.user.count({ where: { ...base, suspended: false, sessions: { some: { expiresAt: { gt: now } } } } }),
    db.user.count({ where: { ...base, createdAt: { gte: midnight } } }),
    db.telegramConnection.count({ where: { user: base } }),
    db.telegramUpdate.count({ where: { updatedAt: { gte: day } } }),
    db.telegramUpdate.count({ where: { status: "FAILED", updatedAt: { gte: day } } }),
    db.telegramUpdate.aggregate({ _max: { updatedAt: true } }),
    // There are two quota rows per request. Only count the project row.
    db.rateLimitEvent.findMany({ where: {
      key: createHash("sha256").update("ai-project:deepseek").digest("hex"),
      bucket: { in: ["ai:parse", "ai:dialogue"] }, createdAt: { gte: day },
    }, select: { createdAt: true, bucket: true } }),
    db.systemEvent.count({ where: { createdAt: { gte: day }, kind: { in: ["AI_TIMEOUT", "AI_UNAVAILABLE", "AI_INVALID"] } } }),
  ], { isolationLevel: "RepeatableRead" });
  return {
    settings, now, users, active, joined, linked,
    lastUpdate: last._max.updatedAt, updates, failed,
    aiToday: attempts.filter(row => row.createdAt >= midnight).length, failures,
    parse: attempts.filter(row => row.bucket === "ai:parse").length,
    dialogue: attempts.filter(row => row.bucket === "ai:dialogue").length,
    aiConfigured: !!getAiConfig(process.env), telegramConfigured: isTelegramConfigured(process.env),
  };
}
