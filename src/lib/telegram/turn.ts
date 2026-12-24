import type { TelegramConnection } from "@/generated/prisma/client";
import { financeTopicSchema, type FinanceTopicQuery, type HistoryQuery } from "@/lib/ai/schemas";
import { recordContextSchema } from "./schemas";

// Both the filtered interpreter and Free chat must agree on which question
// a short reply belongs to. Record and pending IDs outlive their payloads.
export const turnFields = {
  financeTopic: true, financeTopicExpiresAt: true,
  dialogueUpdateId: true, dialogueExpiresAt: true,
  recordContextUpdateId: true, recordContextExpiresAt: true,
  pendingUpdateId: true, pendingUpdatedAt: true,
} as const;
type State = Pick<TelegramConnection, keyof typeof turnFields>;

function newerContext(row: State, id: number, now: Date) {
  const current = BigInt(id);
  // Telegram can reseed its sequence after a week of inactivity.
  const weekAgo = now.getTime() - 7 * 86_400_000;
  return (row.dialogueUpdateId !== null && row.dialogueUpdateId > current &&
      row.dialogueExpiresAt !== null && row.dialogueExpiresAt > now) ||
    (row.pendingUpdateId !== null && row.pendingUpdateId > current &&
      row.pendingUpdatedAt !== null && row.pendingUpdatedAt.getTime() > weekAgo) ||
    (row.recordContextUpdateId !== null && row.recordContextUpdateId > current &&
      row.recordContextExpiresAt !== null && row.recordContextExpiresAt.getTime() > weekAgo + 600_000);
}

function activeTopic(row: State, now: Date) {
  if (!row.financeTopicExpiresAt || row.financeTopicExpiresAt <= now) return null;
  return financeTopicSchema.safeParse(row.financeTopic).data;
}

export function latestFinanceTurn(row: State, updateId: number, now: Date) {
  const topic = activeTopic(row, now);
  if (!topic?.query || topic.updateId >= updateId || newerContext(row, topic.updateId, now) ||
      (row.dialogueUpdateId === BigInt(topic.updateId) && row.dialogueExpiresAt && row.dialogueExpiresAt > now)) return null;
  return topic;
}

export function superseded(row: State, updateId: number, now: Date) {
  const topic = activeTopic(row, now);
  return newerContext(row, updateId, now) || Boolean(topic && topic.updateId > updateId);
}

export function withoutOffer(topic: FinanceTopicQuery | HistoryQuery) {
  return topic.operation === "assistant_review"
    ? { operation: topic.operation, period: topic.period, tools: topic.tools } : topic;
}

// Only a confirmed edit of a displayed search hit can continue that search.
// Bind it to the original list, not a later unrelated record selection.
export function editedSearch(row: State & Pick<TelegramConnection, "recordContext">, recordId: string, updateId: number, now: Date) {
  const topic = activeTopic(row, now);
  if (topic?.query?.operation !== "search_records" || topic.updateId >= updateId ||
      !row.recordContextExpiresAt || row.recordContextExpiresAt <= now ||
      row.recordContextUpdateId !== BigInt(topic.updateId) || superseded(row, updateId, now)) return null;
  const records = recordContextSchema.safeParse(row.recordContext).data;
  return records?.kind === "transaction" && records.ids.includes(recordId) ? topic.query : null;
}
