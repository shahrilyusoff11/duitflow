import "server-only";
import type { IncomingMessage } from "node:http";
import { request } from "node:https";
import { z } from "zod";
import { getTelegramConfig } from "@/lib/config/telegram";

export const TELEGRAM_FETCH_TIMEOUT_MS = 4_000;
const MAX_TELEGRAM_RESPONSE_BYTES = 64 * 1024;
const keyboardSchema = z.object({ inline_keyboard: z.array(z.array(z.object({
  text: z.string().min(1).max(80),
  callback_data: z.string().min(1).refine((value) => Buffer.byteLength(value, "utf8") <= 64),
}).strict()).max(4)).max(4) }).strict();
export type TelegramKeyboard = z.infer<typeof keyboardSchema>;

// No raw transport errors escape: they may contain the token-bearing path.
export class TelegramTransportError extends Error {
  constructor(public readonly retryable: boolean, public readonly retryAfterSeconds?: number) { super("TELEGRAM_DELIVERY_FAILED"); }
}

async function callTelegram(method: "sendMessage" | "sendPhoto" | "answerCallbackQuery" | "sendChatAction" | "getWebhookInfo", payload: unknown) {
  const { botToken } = getTelegramConfig(process.env);
  try {
    const multipart = payload instanceof FormData ? new Response(payload) : null;
    const body = multipart ? Buffer.from(await multipart.arrayBuffer()) : Buffer.from(JSON.stringify(payload));
    // Avoid the Next.js fetch wrapper, which can record the entire URL in spans.
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      const outgoing = request({
        hostname: "api.telegram.org",
        path: `/bot${botToken}/${method}`,
        method: "POST",
        headers: { "Content-Type": multipart?.headers.get("content-type") ?? "application/json", "Content-Length": body.length, "Cache-Control": "no-store" },
        signal: AbortSignal.timeout(method === "sendChatAction" ? 1000 : TELEGRAM_FETCH_TIMEOUT_MS),
      }, resolve);
      outgoing.on("error", reject);
      outgoing.end(body);
    });
    const status = response.statusCode ?? 0;
    if ((status >= 300 && status < 400) || Number(response.headers["content-length"]) > MAX_TELEGRAM_RESPONSE_BYTES) {
      response.destroy();
      throw new TelegramTransportError(true);
    }
    const chunks: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of response) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytes += buffer.length;
      if (bytes > MAX_TELEGRAM_RESPONSE_BYTES) throw new TelegramTransportError(true);
      chunks.push(buffer);
    }
    const result = z.object({
      ok: z.boolean(), error_code: z.number().int().optional(), result: z.unknown().optional(),
      parameters: z.object({ retry_after: z.number().int().positive().max(86_400_000).optional() }).optional(),
    }).safeParse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    if (!result.success) throw new TelegramTransportError(true);
    if (status !== 200 || !result.data.ok) {
      const code = result.data.error_code ?? status;
      // Only explicit permanent request/chat rejections stop delivery retries.
      // An invalid token/configuration or unexpected upstream response can be
      // repaired; acknowledging it as DONE would silently lose the update.
      const retryAfter = status === 429 && !result.data.ok && code === 429 ? result.data.parameters?.retry_after ?? 60 : undefined;
      throw new TelegramTransportError(code !== 400 && code !== 403, retryAfter);
    }
    if (method === "getWebhookInfo") {
      const info = z.object({ url: z.string(), pending_update_count: z.number().int().nonnegative() }).parse(result.data.result);
      return { matches: info.url === `${process.env.BETTER_AUTH_URL}/api/telegram/webhook`, pending: info.pending_update_count };
    }
  } catch (error) {
    if (error instanceof TelegramTransportError) throw error;
    throw new TelegramTransportError(true);
  }
}

export async function webhookStatus() {
  return callTelegram("getWebhookInfo", {});
}

export async function showTyping(chatId: string) {
  z.string().regex(/^\d{1,20}$/).parse(chatId);
  // A cosmetic status failure must never trigger a second paid request.
  await callTelegram("sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => undefined);
}

export async function sendMessage(chatId: string, text: string, replyMarkup?: TelegramKeyboard): Promise<void> {
  z.string().regex(/^\d{1,20}$/).parse(chatId);
  z.string().min(1).max(4096).parse(text);
  if (replyMarkup) keyboardSchema.parse(replyMarkup);
  await callTelegram("sendMessage", { chat_id: chatId, text, protect_content: true, link_preview_options: { is_disabled: true }, ...(replyMarkup ? { reply_markup: replyMarkup } : {}) });
}

export async function sendPhoto(chatId: string, photo: Buffer, caption: string) {
  z.string().regex(/^\d{1,20}$/).parse(chatId);
  z.string().min(1).max(1024).parse(caption);
  if (photo.length > 2_000_000 || !photo.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) throw new TelegramTransportError(false);
  const form = new FormData();
  form.set("chat_id", chatId);
  form.set("protect_content", "true");
  form.set("caption", caption);
  form.set("photo", new Blob([new Uint8Array(photo)], { type: "image/png" }), "duitflow.png");
  await callTelegram("sendPhoto", form);
}

export async function answerCallbackQuery(id: string, text?: string): Promise<void> {
  z.string().min(1).max(200).parse(id);
  if (text !== undefined) z.string().max(200).parse(text);
  await callTelegram("answerCallbackQuery", { callback_query_id: id, ...(text ? { text } : {}) });
}
