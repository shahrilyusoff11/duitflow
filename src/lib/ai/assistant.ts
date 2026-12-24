import { z } from "zod";
import { answerSchema, reviewIntro } from "./dialogue";
import { Decimal } from "@/lib/finance/money";
import type { FinanceAnswer } from "./render";
import { readIntentSchema, MAX_AI_OUTPUT_BYTES, previousTopic, reviewTool } from "./schemas";
import { explicitChatAmount, findChatAmounts, parseChatAmount } from "@/lib/telegram/text";

export type Analysis = Extract<FinanceAnswer, { kind: "ANALYSIS" }>;
export type Tool = z.infer<typeof reviewTool>;
export type Review = { tools: Tool[]; question?: string; amount?: string; intro?: string; offer?: Exclude<Tool, "scenario"> };

// Closed, qualitative inputs. Never pass a database object to the provider.
export const signalsSchema = z.object({
  previous: previousTopic,
  net: z.enum(["unknown", "negative", "zero", "positive"]),
  spending: z.enum(["unknown", "up", "down", "flat"]),
  budgetWarning: z.boolean(),
}).strict();
export type Signals = z.infer<typeof signalsSchema>;

export function signalsFor(analysis: Analysis, previous: Signals["previous"]): Signals {
  const net = new Decimal(analysis.net);
  const change = analysis.change === null ? null : new Decimal(analysis.change);
  return {
    previous,
    net: !analysis.hasRecords ? "unknown" : net.isZero() ? "zero" : net.isNegative() ? "negative" : "positive",
    spending: !change || !analysis.hasRecords ? "unknown" : change.isZero() ? "flat" : change.isNegative() ? "down" : "up",
    budgetWarning: analysis.warnings.length > 0,
  };
}

const reviewSchema = z.object({
  intent: z.literal("review"),
  tools: z.array(reviewTool).min(1).max(3),
  question: z.string().trim().max(160).optional(),
}).strict();
// The model can choose a way to revisit a topic. All filters, dates and
// amounts are resolved from the current connection, never from its reply.
export const continuationSchema = z.object({
  intent: z.literal("continue_finance"),
  focus: z.enum(["simple", "details", "reduce", "why"]),
}).strict();
export type Focus = z.infer<typeof continuationSchema>["focus"];
export const assistantSchema = z.union([reviewSchema, continuationSchema, readIntentSchema]);
const conversationalReview = reviewSchema.extend({
  intro: z.string().max(280).optional(),
  offer: reviewTool.exclude(["scenario"]).optional(),
});
export const freeChatSchema = z.union([answerSchema, conversationalReview, continuationSchema, readIntentSchema]);

// The model can phrase a short next question, never narrate financial facts,
// request contact details, provide links or declare an action successful.
const vocabulary = new Set((
  "nak mahu boleh kita saya semak tengok lihat bandingkan banding susun mula mulakan fokus pada cuba cari cara mana apa yang " +
  "dulu dahulu pula selepas ini seterusnya lebih lanjut atau dan dengan ikut untuk dari mengikut secara kategori " +
  "belanja perbelanjaan pendapatan bil bajet had baki perubahan trend harian bulanan bulan lepas lalu ni " +
  "paling besar terbesar tinggi kerap ruang berjimat jimat kurangkan asingkan wajib pilihan tetap pecahan sama " +
  "would you like me to shall we can i want start with a the your look at check compare review see which what " +
  "spending expenses income bills budget budgets categories category largest biggest highest frequent next first " +
  "this last month monthly daily or and by for changes breakdown trend ways save cut back on fixed costs together"
).split(" "));
export function safeQuestion(value?: string) {
  if (!value || !/^(?:nak|mahu|boleh|shall we|can i|would you like|want to) [a-z ,'-]+\?$/i.test(value)) return;
  const words = value.slice(0, -1).toLowerCase().split(/[, ]+/);
  if (words.every((word) => vocabulary.has(word))) return value;
}

export function nextCheck(question?: string) {
  if (!question || /\b(?:atau|or|and|dan|last|lepas|lalu|daily|harian)\b/i.test(question)) return;
  if (/\b(?:bil|bills)\b/i.test(question)) return "commitments" as const;
  if (/\b(?:bajet|budgets?)\b/i.test(question)) return "budgets" as const;
  if (/\btrend\b/i.test(question)) return "trend" as const;
  if (/\b(?:changes|perubahan)\b/i.test(question)) return "changes" as const;
  if (/\b(?:spending|expenses|belanja|perbelanjaan|income|pendapatan)\b/i.test(question)) return "summary" as const;
}

export function scenarioAmount(text: string) {
  const amounts = findChatAmounts(text);
  return amounts.length === 1 ? parseChatAmount(amounts[0][0]) : undefined;
}

export function parseReview(raw: string, text: string, freeChat = false): Review | null {
  if (Buffer.byteLength(raw) > MAX_AI_OUTPUT_BYTES) return null;
  const result = (freeChat ? conversationalReview : reviewSchema).safeParse(JSON.parse(raw));
  if (!result.success) return null;
  const { tools, question } = result.data;
  if (new Set(tools).size !== tools.length ||
      /\b(?:semalam|yesterday|minggu|weeks?|tahun|years?|bulan depan|next month|\d{4}-\d{2})\b/i.test(text) ||
      (!tools.includes("plan") && /\b(?:bulan (?:lepas|lalu)|(?:last|previous) month)\b/i.test(text))) return null;
  const extra = freeChat ? conversationalReview.parse(result.data) : undefined;
  const intro = reviewIntro.safeParse(extra?.intro);
  return { tools, question: safeQuestion(question), ...(intro.success ? { intro: intro.data } : {}),
    ...(extra?.offer && !tools.includes(extra.offer) ? { offer: extra.offer } : {}), amount: tools.includes("scenario") ? explicitChatAmount(text) : undefined };
}

// Also available when the provider is offline or the quota is spent.
export function localReview(text: string): Review | null {
  if (/\b(?:jangan|ignore|abaikan|padam|hapus|delete|batal|cancel|transfer|ubah|edit)\b/i.test(text)) return null;
  if (/\b(?:bajet|budget)\b/i.test(text) && /\b(?:susun|cadang(?:an|kan)?|rancang|suggest|build|plan|based on|purata)\b/i.test(text)
    && /\b(?:tiga|three|3) (?:bulan|months)\b/i.test(text)) return { tools: ["plan"] };
  if (/\b(?:bulan (?:depan|lepas)|next month|last month|semalam|yesterday|weeks?|minggu|tahun|years?|\d{4}-\d{2})\b/i.test(text)) return null;
  // Combine only complete, unqualified read requests for the current month.
  // A named category, a price or another time window needs a narrower query.
  const sections = text.toLowerCase().replace(/[?!.,]+$/, "")
    .replace(/^(?:(?:tolong|cuba|please|show|me|check|my|semak|tunjuk|tengok|review) )+/, "")
    .replace(/\b(?:aku|saya|my|bulan ni|bulan ini|this month)\b/g, " ")
    .split(/\s*(?:,|&|\bdan\b|\band\b|\bserta\b|\bplus\b)\s*/);
  if (sections.length >= 2 && sections.length <= 3) {
    const tools = new Set<Tool>();
    for (const part of sections) {
      const topic = part.trim();
      if (/^(?:baki|bersih|balance|summary|cash ?flow|kewangan|belanja|spending|expenses|pendapatan|income)$/.test(topic)) tools.add("summary");
      else if (/^(?:bajet|budgets?)$/.test(topic)) tools.add("budgets");
      else if (/^(?:bil|bills|commitments|komitmen)$/.test(topic)) tools.add("commitments");
      else if (/^(?:trend(?: belanja)?|spending trend)$/.test(topic)) tools.add("trend");
      else { tools.clear(); break; }
    }
    if (tools.size) return { tools: [...tools] };
  }
  if (/\b(?:(?:can|could) i (?:afford|cover)|do i have enough (?:for|to (?:buy|pay))|mampu tak|(?:aku|saya) mampu|cukup tak (?:duit|wang))\b/i.test(text)) {
    return { tools: ["scenario"], amount: explicitChatAmount(text) };
  }
  if (/\b(?:hujung bulan|akhir bulan|month[ -]?end|end of (?:the |this )?month|lepas bil|after bills)\b/i.test(text)) {
    if (/\b(?:afford|mampu|kalau|jika|if|cukup|enough|boleh|can i|could i)\b/i.test(text) && findChatAmounts(text).length)
      return { tools: ["scenario"], amount: explicitChatAmount(text) };
    if (/\b(?:baki|tinggal|left|remaining|cukup|enough)\b/i.test(text)) return { tools: ["commitments"] };
  }
  if (/\b(?:miskin|pokai|broke|duit (?:selalu |cepat )?habis|duit tak cukup)\b/i.test(text) && /\b(?:aku|saya|i|i'm|my|rasa|bulan ni|bulan ini)\b/i.test(text))
    return { tools: ["summary", "changes"], offer: "plan" };
  if (/\b(?:boros|overspend(?:ing)?|membazir)\b/i.test(text)) return { tools: ["changes", "budgets"] };
  if (/\b(?:patut|should|boleh|can i)\b/i.test(text) && /\b(?:kurangkan|cut back|cut down|reduce)\b/i.test(text)) return { tools: ["summary", "trend"] };
  return null;
}
