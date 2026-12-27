import "server-only";
import { Prisma, type PrismaClient, type TelegramAiMode } from "@/generated/prisma/client";
import { z } from "zod";

const githubId = z.string().regex(/^[1-9]\d{0,19}$/);

// The caller binds u to the verified web session or locked Telegram owner.
// An invalid ID never matches, even against an empty provider identifier.
export function superAdminMatch() {
  const owner = githubId.safeParse(process.env.SYSTEM_ADMIN_GITHUB_ID).data ?? null;
  return Prisma.sql`(NOT u."isDemo" AND NOT u."suspended" AND EXISTS (
    SELECT 1 FROM "Account" a WHERE a."userId" = u."id"
      AND a."providerId" = 'github' AND a."accountId" = ${owner}
  ))`;
}

export function allowsTelegramAi(mode: TelegramAiMode, admin: boolean) {
  return mode === "ALL_USERS" || (mode === "SUPER_ADMIN_ONLY" && admin);
}

// Only for callers that have already verified the database session.
export async function sessionAccess(db: PrismaClient, verifiedUserId: string) {
  const [access] = await db.$queryRaw<{
    admin: boolean; maintenance: boolean; announcement: string; aiMode: TelegramAiMode; telegramEnabled: boolean;
  }[]>`
    SELECT ${superAdminMatch()} AS "admin", s."maintenance", s."announcement", s."aiMode", s."telegramEnabled"
    FROM "User" u CROSS JOIN "SystemSettings" s
    WHERE u."id" = ${verifiedUserId} AND NOT u."suspended" AND s."id" = 1`;
  if (!access || (access.maintenance && !access.admin)) return null;
  return { ...access, aiEnabled: allowsTelegramAi(access.aiMode, access.admin) };
}
