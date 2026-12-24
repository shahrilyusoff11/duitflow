import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { z } from "zod";
import { getDatabase } from "@/lib/db";
import { financeTopicSchema } from "@/lib/ai/schemas";
import { planningSchema } from "./schemas";
import { dialoguePair, type Pair } from "@/lib/ai/dialogue";
import { authorizeTelegram, TelegramAccessError } from "./access";

const windowMs = 86_400_000;
const turns = z.array(dialoguePair.extend({ at: z.number().int().positive() })).max(8);
type Turns = z.infer<typeof turns>;

// Bind ciphertext to one link. A rotated auth secret invalidates old context.
function keyFor(connectionId: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("MISSING_DIALOGUE_KEY");
  return Buffer.from(hkdfSync("sha256", secret, connectionId, "duitflow-telegram-dialogue-v1", 32));
}

function encrypt(connectionId: string, rows: Turns) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor(connectionId), nonce);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(rows), "utf8"), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString("base64");
}

function decrypt(connectionId: string, value: string | null, now: Date): Turns {
  if (!value || value.length > 260_000) return [];
  try {
    const data = Buffer.from(value, "base64");
    const cipher = createDecipheriv("aes-256-gcm", keyFor(connectionId), data.subarray(0, 12));
    cipher.setAuthTag(data.subarray(12, 28));
    const text = Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString("utf8");
    return turns.parse(JSON.parse(text)).filter(({ at }) => at > now.getTime() - windowMs && at <= now.getTime());
  } catch { return []; }
}

// Read and append both recheck the exact live link, permission and ordering.
// /cancel advances the same update fence, including for an in-flight answer.
export async function dialogueMemory(userId: string, sender: string, connectionId: string, updateId: number, now: Date, pair?: Pair) {
  const context = await dialogueContext(userId, sender, connectionId, updateId, now, pair);
  return context?.history ?? null;
}

export async function dialogueContext(userId: string, sender: string, connectionId: string, updateId: number, now: Date, pair?: Pair) {
  return getDatabase().$transaction(async (tx) => {
    const link = await authorizeTelegram(tx, userId, sender);
    if (link.id !== connectionId) throw new TelegramAccessError();
    const row = await tx.telegramConnection.findFirst({
      where: { userId, id: connectionId, user: { deepseekFreeChatEnabled: true } },
      select: { planningMemory: true, dialogue: true, dialogueExpiresAt: true, dialogueUpdateId: true, financeTopic: true, financeTopicExpiresAt: true },
    });
    if (!row || (row.dialogueExpiresAt && row.dialogueExpiresAt > now &&
      row.dialogueUpdateId !== null && row.dialogueUpdateId >= BigInt(updateId))) return null;
    const memory = planningSchema.safeParse(row.planningMemory).data;
    const limit = memory?.extendedChat ? 8 : 4;
    const history = row.dialogueExpiresAt && row.dialogueExpiresAt > now ? decrypt(connectionId, row.dialogue, now).slice(-limit) : [];
    const topic = financeTopicSchema.safeParse(row.financeTopic);
    const latest = topic.success && row.financeTopicExpiresAt && row.financeTopicExpiresAt > now &&
      topic.data.updateId < updateId && (row.dialogueUpdateId === null || BigInt(topic.data.updateId) > row.dialogueUpdateId)
      ? topic.data.query : null;
    if (pair) {
      // A later "yes" belongs to the new conversation, not an old review offer.
      const review = latest?.operation === "assistant_review" ? latest : undefined;
      const forgetOffer = topic.success && topic.data.offer && latest;
      const next = [...history.slice(1 - limit), { ...dialoguePair.parse(pair), at: now.getTime() }];
      await tx.telegramConnection.update({
        where: { id: connectionId, userId },
        data: { dialogue: encrypt(connectionId, next), dialogueUpdateId: BigInt(updateId),
          ...(review?.nextCheck ? { financeTopic: { updateId, query: { operation: review.operation, period: review.period, tools: review.tools } } } : {}),
          ...(forgetOffer ? { financeTopic: { updateId, query: latest } } : {}),
          dialogueExpiresAt: new Date(now.getTime() + windowMs) },
      });
    }
    return { history: history.map(({ question, answer }) => ({ question, answer })), style: memory?.style, latest };
  });
}
