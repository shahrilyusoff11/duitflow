import "server-only";
import { AI_TIMEOUT_MS, getAiConfig } from "@/lib/config/ai";
import { consumeTelegramAiAttempt } from "@/lib/telegram/dal";
import type { ParseResult, TelegramCategory } from "@/lib/telegram/parser";
import { interpretChat } from "./chat";
import { readDialogueAnswer, type Dialogue } from "./dialogue";
import { parseReview, type Signals } from "./assistant";
import { deepseekProvider } from "./provider";
import { genericCategoryNames, prepareAiInput } from "./input";

export async function interpretTelegramWithAi(
  userId: string, sender: string, connectionId: string, message: string, categories: TelegramCategory[],
  fallback: ParseResult, now: Date, onDispatch?: () => Promise<unknown>, signals?: Signals, dialogue?: Dialogue,
) {
  const config = getAiConfig(process.env);
  if (!config || (!signals && !dialogue && (fallback.kind === "PROPOSAL" || (fallback.kind === "CLARIFICATION" && fallback.payload.field !== "category")))) return null;
  const input = prepareAiInput(message, categories) ?? (dialogue
    ? { message: "[NAME_1]", items: [], references: new Map() } : null);
  if (!input) return null;
  // Reserve and recheck consent on the original connection without holding
  // a database lock during the network request.
  try {
    if (!await consumeTelegramAiAttempt(userId, sender, config.AI_MINUTE_LIMIT_PER_USER, config.AI_DAILY_LIMIT_PER_USER, connectionId, Boolean(signals || dialogue), Boolean(dialogue))) return null;
  } catch { return null; }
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
      const answer = dialogue && readDialogueAnswer(raw);
      if (answer) return { kind: "ANSWER" as const, text: answer };
      const review = (signals || dialogue) && parseReview(raw, message, Boolean(dialogue));
      if (review) return { kind: "REVIEW" as const, review };
      const intent = interpretChat(raw, input, message, categories, now,
        fallback.kind === "CLARIFICATION" ? fallback.payload.transactions : undefined);
      // Conversation mode only selects reads. Writes use the existing intake
      // path with independent literal/confirmation checks.
      if ((signals || dialogue) && (intent?.kind === "TRANSACTIONS" || (intent?.kind === "BILL" && intent.bill.kind === "PAY"))) return null;
      return intent;
    }).catch(() => null);
    await onDispatch?.();
    return await result;
  } finally { if (timer) clearTimeout(timer); controller.abort(); }
}
