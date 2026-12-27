import "server-only";
import { getDatabase } from "@/lib/db";

type SystemError = "AI_TIMEOUT" | "AI_UNAVAILABLE" | "AI_INVALID" | "WEBHOOK_FAILED" | "DELIVERY_FAILED" | "AUTH_FAILED";

export async function recordSystemError(kind: SystemError) {
  try {
    const db = getDatabase();
    await db.systemEvent.create({ data: { kind } });
    await db.$executeRaw`DELETE FROM "SystemEvent" WHERE "id" IN (
      SELECT "id" FROM "SystemEvent" WHERE "actorId" IS NULL
      AND "createdAt" < now() - interval '30 days' LIMIT 100
    )`;
  } catch { /* Diagnostics must never trigger an auth, Telegram or AI retry. */ }
}
