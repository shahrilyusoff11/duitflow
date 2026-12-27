import "server-only";
import { AI_TIMEOUT_MS, getAiConfig } from "@/lib/config/ai";
import { consumeTelegramAiAttempt } from "@/lib/telegram/dal";
import { recordSystemError } from "@/lib/admin/events";
import type { ParseResult, TelegramCategory } from "@/lib/telegram/parser";
import { normalizeQuestion } from "@/lib/telegram/questions";
import { interpretChat } from "./chat";
import type { Dialogue } from "./dialogue";
import { assistantSchema, freeChatSchema, parseReview, type Signals } from "./assistant";
import { MAX_AI_OUTPUT_BYTES } from "./schemas";
import { deepseekProvider } from "./provider";
import { genericCategoryNames, prepareAiInput } from "./input";

// Coarse outcomes only. Provider text, error details, credentials and
// account identifiers must never enter a fallback or a diagnostic.
export type AiFailure = "minute" | "day" | "timeout" | "unavailable" | "unresolved";
const failed = (reason: AiFailure) => ({ kind: "AI_FAILURE" as const, reason });

export async function interpretTelegramWithAi(
  userId: string, sender: string, connectionId: string, message: string, categories: TelegramCategory[],
  fallback: ParseResult | null, now: Date, onDispatch?: () => Promise<unknown>, signals?: Signals, dialogue?: Dialogue,
) {
  const config = getAiConfig(process.env);
  if (!config || (!signals && !dialogue && (fallback?.kind === "PROPOSAL" || (fallback?.kind === "CLARIFICATION" && fallback.payload.field !== "category")))) return null;
  const input = prepareAiInput(message, categories) ?? (dialogue
    ? { message: "[NAME_1]", items: [], references: new Map() } : null);
  if (!input) return null;
  // Reserve and recheck consent on the original connection without holding
  // a database lock during the network request.
  let limit: AiFailure | undefined;
  try {
    const allowed = await consumeTelegramAiAttempt(userId, sender, config.AI_MINUTE_LIMIT_PER_USER, config.AI_DAILY_LIMIT_PER_USER,
      connectionId, Boolean(signals || dialogue), Boolean(dialogue), window => { limit = window; });
    if (!allowed) return limit ? failed(limit) : null;
  } catch { return failed("unavailable"); }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const controller = new AbortController();
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(new Error("AI_TIMEOUT")); }, AI_TIMEOUT_MS);
    });
    // Absorb provider failures while delivering processing feedback. Telegram
    // delivery errors still propagate to the webhook retry.
    const result = Promise.race([
      deepseekProvider(config.DEEPSEEK_API_KEY).parse({ message: input.message, categoryNames: genericCategoryNames, ...(signals ? { signals } : {}), ...(dialogue ? { dialogue } : {}) }, controller.signal),
      deadline,
    ]).then((raw) => {
      if (signals || dialogue) {
        if (Buffer.byteLength(raw) > MAX_AI_OUTPUT_BYTES) return null;
        const parsed = (dialogue ? freeChatSchema : assistantSchema).parse(JSON.parse(raw));
        if (parsed.intent === "answer") return { kind: "ANSWER" as const, text: parsed.text };
        if (parsed.intent === "explain") return { kind: "EXPLAIN" as const, text: parsed.text };
        if (parsed.intent === "continue_finance") return { kind: "CONTINUE" as const, focus: parsed.focus };
        if (parsed.intent === "review") {
          const review = parseReview(raw, normalizeQuestion(message, now), Boolean(dialogue));
          return review ? { kind: "REVIEW" as const, review } : null;
        }
      }
      const intent = interpretChat(raw, input, message, categories, now,
        fallback?.kind === "CLARIFICATION" ? fallback.payload.transactions : undefined);
      // Conversation mode only selects reads. Writes use the existing intake
      // path with independent literal/confirmation checks.
      if ((signals || dialogue) && (intent?.kind === "TRANSACTIONS" || intent?.kind === "BUDGET" || (intent?.kind === "BILL" && intent.bill.kind === "PAY"))) return null;
      return intent;
    }, () => failed(controller.signal.aborted ? "timeout" : "unavailable"))
      .catch(() => failed("unresolved"));
    await onDispatch?.();
    const outcome = await result;
    if (outcome?.kind === "AI_FAILURE") {
      await recordSystemError(outcome.reason === "timeout" ? "AI_TIMEOUT" : outcome.reason === "unavailable" ? "AI_UNAVAILABLE" : "AI_INVALID");
    }
    return outcome;
  } finally { if (timer) clearTimeout(timer); controller.abort(); }
}
