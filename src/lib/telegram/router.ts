import "server-only";
import { getAiConfig } from "@/lib/config/ai";
import { financialLanguage, prepareDialogue } from "@/lib/ai/dialogue";
import { signalsFor } from "@/lib/ai/assistant";
import { interpretTelegramWithAi, type AiFailure } from "@/lib/ai/parser";
import { prepareAiInput } from "@/lib/ai/input";
import type { AccountTool, FinanceTopicQuery, HistoryQuery } from "@/lib/ai/schemas";
import type { ChatIntent } from "@/lib/ai/chat";
import { botText } from "@/lib/i18n/bot";
import { dialogueContext } from "./dialogue-memory";
import { canUseAiResult, getTelegramFinanceTopic } from "./dal";
import { monthlyAnalysis, previousSignal } from "./review";
import type { ParseResult, TelegramCategory } from "./parser";
import { sensitiveInput } from "./text";

type Topic = HistoryQuery | FinanceTopicQuery | null;
type RouteInput = {
  user: { id: string; connectionId: string; assistant: boolean; freeChat: boolean; aiEnabled?: boolean };
  sender: string; updateId: number; now: Date;
  message: string; original: string; categories: TelegramCategory[]; local: ParseResult | null;
  // These properties describe the current turn, not a model permission.
  eligible?: boolean; namedLookup?: boolean; open?: boolean; knownRead?: boolean;
  financial?: boolean; basic: boolean;
  feedback: (conversational: boolean) => Promise<unknown>;
};

// A single dispatch point. Never upgrade a masked turn to free text on
// failure. No ledger, pending payload, label directory or raw history goes
// into provider input. The dispatcher rechecks consent after the request.
export async function routeTurn(input: RouteInput) {
  const { user, sender, message, original, categories, updateId, now, local } = input;
  const { id, connectionId } = user;
  const enabled = user.aiEnabled !== false && getAiConfig(process.env);
  const eligible = input.eligible && !sensitiveInput.test(original);
  const freeText = user.freeChat && eligible && !input.namedLookup
    ? prepareDialogue(original, categories, input.financial) : null;
  const filtered = !freeText && user.assistant && eligible && input.open && prepareAiInput(message, categories);
  const conversation = Boolean(freeText || filtered);
  const fallback = { intent: null, topic: null as Topic, freeText, dispatched: false, snapshot: undefined };
  if (!enabled || !conversation && !input.basic) return fallback;

  const context = freeText ? await dialogueContext(id, sender, connectionId, updateId, now) : undefined;
  if (context === null) return null;
  const topic = context ? context.latest : conversation ? await getTelegramFinanceTopic(id, sender, connectionId, updateId, now) : null;
  const previous = previousSignal(topic);
  const snapshot = filtered || (freeText && input.financial && (!input.knownRead || input.open))
    ? await monthlyAnalysis(id, sender, now) : undefined;
  const signals = snapshot ? signalsFor(snapshot, previous) : undefined;
  const dialogue = freeText && context ? {
    text: freeText, history: context.history, ...(context.style ? { style: context.style } : {}),
    ...(!signals && previous !== "none" ? { previous } : {}),
  } : undefined;
  let dispatched = false;
  const intent = await interpretTelegramWithAi(id, sender, connectionId, message, categories, local, now, () => {
    dispatched = true;
    return input.feedback(conversation);
  }, signals, dialogue);
  if (dispatched && !await canUseAiResult(id, sender, { connectionId, updateId }, dialogue ? "free" : signals ? "assistant" : "chat")) return null;
  return { intent, topic, snapshot, freeText, dispatched };
}

export function conversationFallback(reason?: AiFailure) {
  switch (reason) {
    case "minute": return botText("Sembang AI dah capai had seminit. Saya masih boleh semak rekod atau catat belanja.");
    case "day": return botText("Sembang AI dah capai had 24 jam. Saya masih boleh semak rekod atau catat belanja.");
    case "timeout": return botText("AI ambil masa terlalu lama untuk menjawab. Saya masih boleh bantu semak rekod DuitFlow.");
    case "unavailable": return botText("Saya tak dapat akses AI sekarang. Semakan rekod DuitFlow masih boleh dibuat.");
    default: return botText("Saya kurang pasti maksudnya. Boleh jelaskan sikit lagi?");
  }
}

export function clarificationText(field: Extract<ChatIntent, { kind: "CLARIFY" }>["field"]) {
  switch (field) {
    case "amount": return botText("Harga atau amaun berapa?");
    case "wallet": return botText("Semak nama dompet dengan /wallet.");
    case "bill": return botText("Bil mana? Semak /bills untuk nama bil.");
    case "period": return botText("Pilih tempoh, contohnya minggu ini atau bulan lepas.");
    case "category": return botText("Sebut satu kategori atau kata kunci untuk saya semak.");
    case "purpose": return botText("Nak catat bayaran yang sudah dibuat atau semak anggaran sahaja?");
    default: return botText("Boleh jelaskan sikit? Kalau tentang rekod DuitFlow, sebut kategori atau tempoh yang nak disemak.");
  }
}

export const accountLanguage = /\b(?:wallets?|dompet|hutang|piutang|owes?|owed|debts?|loans?|goals?|tabung|simpanan|payday|projek|projects?|tags?|split|csv|annual|tahunan|salary plan|pelan gaji|notifications?|peringatan)\b/i;
export function isFinancial(text: string) {
  return financialLanguage.test(text) || accountLanguage.test(text);
}

// A compact offline path for common requests. A validated semantic plan
// can select any of these tools even without a matching phrase.
export function localTools(text: string): AccountTool[] | undefined {
  if (/\b(?:komitmen|commitments?|bajet bersepadu|(?:bajet|baki) fleksibel|flexible (?:budget|funds|spending)|integrated budget|monthly plan|baki bebas)\b/i.test(text)
    && !/\b(?:tambah|catat|rekodkan|add|record|set|tetapkan|rm\s*\d)\b/i.test(text)) return ["monthly_plan"];
  if (/\bcsv\b/i.test(text)) return ["csv"];
  if (/\b(?:split|bahagi|kongsi bil)\b/i.test(text) && /\b(?:bill?|orang|pax|people|ways?|antara|among|between)\b/i.test(text)) return ["split"];
  if (/\b(?:annual|yearly|tahunan|report|laporan|ringkasan)\b/i.test(text) && /\b(?:year|annual|yearly|tahunan|tahun|20\d\d(?!-))\b/i.test(text)) return ["annual"];
  if (/\b(?:pelan gaji|salary plan|agihan gaji|salary allocations?)\b/i.test(text)) return ["salary_plan"];
  if (/\b(?:projects?|projek|tags?)\b/i.test(text)) return ["projects"];
  if (/\b(?:owe me|owes me|owed to me|piutang|siapa.*hutang)\b/i.test(text)) return ["receivables"];
  if (/\b(?:i owe|saya hutang|aku hutang)\b/i.test(text)) return ["payables"];
  if (/\b(?:debts?|hutang|loans?)\b/i.test(text)) return ["debts"];
  if (/\b(?:goals?|tabung|sasaran simpanan)\b/i.test(text)) return ["goals"];
  if (/\b(?:wallets?|dompet)\b/i.test(text)) return ["wallets"];
}
