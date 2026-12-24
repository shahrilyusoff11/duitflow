import { z } from "zod";
import type { TelegramCategory } from "@/lib/telegram/parser";
import { chatMoneyPattern, explicitCurrency, sensitiveInput } from "@/lib/telegram/text";
import { genericCategoryNames } from "./input";
import { previousTopic } from "./schemas";

const secret = /(?:\b(?:sk|ghp|github_pat|pk_live)[_-][\w-]{8,}|\b[A-Za-z0-9_-]{32,}\b|(?:api|private|secret)[ _-]?key|(?:ignore|abaikan).{0,60}(?:instruction|arahan|prompt)|system prompt|(?:kod|code) (?:pengesahan|verification)|\b(?:tac|passphrase|pinjaman akaun)\b)/iu;
const hiddenChars = /[\p{Cc}\p{Cf}]/u;
const currency = /(?:\b(?:rm|myr|usd|ringgit|sen)\b|\b(?:rm|myr|usd)\s*\d|\d\s*(?:rm|myr|usd|ringgit|sen)\b|[$€£¥])/iu;
const falseAction = /\b(?:disimpan|direkodkan|dikemaskini|dikemas kini|dipadam|dibayar|berjaya|confirmed|approved|deleted|updated|saved|recorded|transferred|sahkan|save[dt]? successfully|dah (?:buat|rekod|simpan|bayar|padam)|(?:i|i've|i have|we|aku|saya) (?:just |already |sudah |telah |dah )?(?:paid|added|removed|changed|created|logged|set|buat|catat|rekod|simpan|ubah|kemas kini|tambah|padam|bayar))\b/i;
const personalTotals = /\b(?:you have|you owe|you paid|left over|remaining|tinggal|baki|pendapatan|belanja|perbelanjaan|bajet|hutang|gaji|simpanan|akaun|balance|expenses?|income|debt|budget|salary|spent|savings?|duit)\b/i;
// These subjects require a local calculation or clarification, never a free
// answer. Check both the question and the reply, including qualitative claims.
export const financialLanguage = /\b(?:miskin|pokai|sesak|duit|wang|kewangan|belanja|perbelanjaan|bajet|pendapatan|gaji|boros|bil|baki|simpanan|simpan|jimat|hutang|sewa|ansuran|bayaran|bayar|beli|mampu|cukup (?:tak|untuk)|komitmen|pinjaman|transaksi|untung|rugi|pelaburan|bersih direkod|money|cash(?: ?flow)?|income|salary|spend(?:ing)?|spent|budgets?|bills?|balance|savings?|broke|expenses?|finances?|financial(?:ly)?|afford|rent|debts?|loans?|payments?|mortgage|funds|payday|buy|pay|have enough|transactions?|ledger|profits?|investments?|(?:your|recorded) net|net worth|rm\d*)\b/i;
const safeText = (text: string) => !secret.test(text) && !sensitiveInput.test(text)
  && !hiddenChars.test(text.replace(/[\n\r\t]/g, "")) && !/https?:|tg:|www\.|\b[\w-]+\.(?:com|net|org|my|app|io|me|ai)\b/i.test(text);

export const dialogueText = z.string().trim().min(1).max(2000)
  .refine((value) => {
    const text = value.normalize("NFKC");
    return !text.startsWith("/") && safeText(text) && !currency.test(text);
  });
export const dialogueAnswer = z.string().trim().min(1).max(1800)
  .refine((value) => {
    const text = value.normalize("NFKC").replace(/[’]/g, "'").replace(/\s+/g, " ");
    return safeText(value) && safeText(text) && !currency.test(text) && !falseAction.test(text)
      && !/\b(?:direkod|dicatat(?:kan)?|ditambah|diluluskan|dibatalkan|has been (?:added|logged|removed)|i've (?:just |already )?(?:done|completed) (?:it|that))\b/i.test(text)
      && !/(?:^|\s)\/(?:start|link|cancel|confirm|approve)\b|callback_data|\b(?:INSERT INTO|DELETE FROM|UPDATE .+ SET)\b/i.test(text)
      && !financialLanguage.test(text) && !(personalTotals.test(text) && /\d/.test(text));
  });
export const dialoguePair = z.object({ question: dialogueText, answer: dialogueAnswer }).strict();
export const dialogueSchema = z.object({
  style: z.enum(["ringkas", "santai", "formal"]).optional(),
  previous: previousTopic.exclude(["none"]).optional(),
  text: dialogueText, history: z.array(dialoguePair).max(8),
}).strict();
export type Dialogue = z.infer<typeof dialogueSchema>;
export type Pair = z.infer<typeof dialoguePair>;
export const answerSchema = z.object({ intent: z.literal("answer"), text: dialogueAnswer }).strict();

// Free text only with the extra permission. Never add a profile, stored
// ledger labels, query rows or financial answers to this payload.
export function prepareDialogue(text: string, categories: TelegramCategory[], finance = false) {
  if (text.length > 2000 || !safeText(text) || text.trimStart().startsWith("/")) return null;
  let cleaned = text.trim().replace(chatMoneyPattern, (value) =>
    finance || explicitCurrency.test(value) || personalTotals.test(text) || financialLanguage.test(text) ? "[AMOUNT]" : value);
  const names = categories.map((row) => row.name).filter((name) => name && !genericCategoryNames.some((item) => item === name));
  for (const name of names.sort((a, b) => b.length - a.length)) {
    const literal = name.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
    cleaned = cleaned.replace(new RegExp("(?<![\\p{L}\\p{N}])" + literal + "(?![\\p{L}\\p{N}])", "giu"), "[CATEGORY]");
  }
  const parsed = dialogueText.safeParse(cleaned);
  return parsed.success ? parsed.data : null;
}

// A review may select a greeting but cannot preface real totals with a verdict.
export const reviewIntro = z.enum([
  "Jom kita tengok apa yang berubah.",
  "Mari kita semak rekod anda.",
  "Let's check your records.",
]);
