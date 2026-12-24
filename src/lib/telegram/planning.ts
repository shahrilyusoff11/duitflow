import { botText, botLanguage } from "@/lib/i18n/bot";
import { fundRequest, progress, type FundRequest } from "./funds";
import { formatMyr } from "@/lib/finance/money";
import { explicitChatAmount, sensitiveInput } from "./text";
import { planningSchema, type PlanningMemory } from "./schemas";

export const memoryGuide = () => [
  botText("Memori perancangan"),
  botText("• Gaji aku masuk setiap 25 hari bulan"),
  botText("• Aku nak kumpul RM5000 untuk kahwin"),
  botText("• Dah simpan RM800"),
  botText("• Simpan RM300 sebulan"),
  botText("• /tabung · Tambah RM50 ke tabung kahwin"),
  botText("• Keutamaan aku simpanan / bil / hutang"),
  botText("• Gaya bahasa santai / ringkas / formal"),
  botText("Taip /memori untuk semak, ‘Lupakan gaji’ atau ‘Padam semua memori’ untuk buang."),
].join("\n");

export function describeMemory(p: PlanningMemory) {
  const english = botLanguage() === "en";
  const priorities = { simpanan: "savings", bil: "bills", hutang: "debt" };
  const styles = { santai: "casual", ringkas: "concise", formal: "formal" };
  const entries = [
    p.language && (english ? "Language · English" : "Bahasa · Bahasa Melayu"),
    p.payday && botText("Hari gaji · {0} haribulan", p.payday),
    p.goal && botText("Sasaran {0} · {1}", p.goal.name, formatMyr(p.goal.target)),
    p.saved && botText("Sudah terkumpul · {0}", formatMyr(p.saved)),
    p.monthly && botText("Simpanan bulanan · {0}", formatMyr(p.monthly)),
    ...(p.funds ?? []).map(progress),
    p.extendedChat && botText("Sembang bebas · sehingga 8 pasang (24 jam)"),
    p.priority && botText("Keutamaan · {0}", english ? priorities[p.priority] : p.priority),
    p.style && botText("Gaya bahasa · {0}", english ? styles[p.style] : p.style),
  ].filter(Boolean);
  return entries.length ? entries.join("\n") : botText("Tiada memori perancangan.");
}

export const memoryNotice = () => botText("Disimpan pada sambungan Telegram ini sehingga dipadam atau sambungan diputuskan. /cancel hanya mengosongkan konteks sementara.");
type Field = keyof PlanningMemory;
export type PlanRequest =
  | FundRequest
  | { kind: "view" | "daily" | "funds" }
  | { kind: "purchase"; amount: string }
  | { kind: "goal"; target?: string }
  | { kind: "subscription"; name: string }
  | { kind: "change"; field: Field | "all"; change: PlanningMemory | null }
  | { kind: "help"; message: string };

const keys: Record<string, Field | "all"> = {
  gaji: "payday", payday: "payday", sasaran: "goal", matlamat: "goal", goal: "goal",
  simpanan: "saved", terkumpul: "saved", saved: "saved", bulanan: "monthly", monthly: "monthly",
  gaya: "style", style: "style", keutamaan: "priority", priority: "priority", semua: "all", all: "all",
};
const invalid = (message = memoryGuide()): PlanRequest => ({ kind: "help", message });
const change = (field: Field, patch: unknown): PlanRequest => {
  const parsed = planningSchema.safeParse(patch);
  return parsed.success ? { kind: "change", field, change: parsed.data } : invalid();
};

export function planRequest(message: string): PlanRequest | null {
  const text = message.trim().replace(/[!?.]+$/, "").replace(/\s+/g, " ");
  if (/^(?:(?:semak|tunjuk|lihat|apa|show) )?(?:memori|memory|my memory)(?: saya| aku)?$|^apa (?:yang )?(?:kau|awak) ingat (?:tentang|pasal) (?:aku|saya)$/i.test(text)) return { kind: "view" };
  if (/^\/konteks (?:4|8)$/i.test(text)) return { kind: "change", field: "extendedChat", change: text.endsWith("8") ? { extendedChat: true } : null };
  if (/^(?:(?:semak|tunjuk|senarai|lihat) )?(?:semua )?tabung(?: saya| aku)?$/i.test(text)) return { kind: "funds" };
  const fund = fundRequest(text);
  if (fund) return fund;
  const forget = /^(?:lupakan|padam memori|forget)(?: memori)? (.+)$|^(?:padam|delete) (semua|all) (?:memori|memory)$/i.exec(text);
  if (forget) {
    const key = (forget[1] ?? forget[2]).toLowerCase();
    return Object.hasOwn(keys, key) ? { kind: "change", field: keys[key], change: null } : invalid();
  }
  if (/\b(?:berhenti langgan(?:an)?|henti langgan(?:an)?|cancel (?:my )?subscription|stop paying for)\b/i.test(text) &&
      /\b(?:jimat|save|setahun|year|annually)\b/i.test(text)) {
    const name = /(?:berhenti langgan(?:an)?|henti langgan(?:an)?|cancel (?:my )?subscription|stop paying for)\s+(.+?)(?:[,?]| (?:berapa|how much|setahun|for a year)|$)/i.exec(text)?.[1].trim();
    return name && name.length <= 80 && !sensitiveInput.test(name) ? { kind: "subscription", name } : invalid(botText("Sebut nama bil. Contoh ‘Kalau berhenti langgan Netflix, berapa jimat setahun?’"));
  }
  if (/\b(?:bila|berapa lama|how long|when)\b/i.test(text) && /\b(?:capai|kumpul|sasaran|simpanan|matlamat|reach|save|goal)\b/i.test(text)) {
    if (!/\d/.test(text)) return { kind: "goal" };
    const target = explicitChatAmount(text);
    return target ? { kind: "goal", target } : invalid(botText("Sebut satu sasaran sahaja, contohnya ‘Bila boleh kumpul RM5000?’"));
  }
  if (/\b(?:sampai|hingga|sebelum|until|till|before) (?:hari |next |my )?(?:gaji|payday)\b/i.test(text)
    || (/\b(?:sehari|harian|per day|each day|daily)\b/i.test(text) && /\b(?:boleh belanja|belanja sehari|had belanja|daily spending|can i spend)\b/i.test(text))) {
    if (/\b(?:beli|buy|spend|belanja|kalau|if)\b/i.test(text) && /\d/.test(text)) {
      const amount = explicitChatAmount(text);
      return amount ? { kind: "purchase", amount } : invalid(botText("Sebut satu harga belian sahaja, contohnya RM30 atau 50 sen."));
    }
    if (/\b(?:beli|buy)\b/i.test(text)) return invalid(botText("Berapa harga belian? Cuba ‘Kalau beli kasut RM300, cukup sampai gaji?’"));
    return { kind: "daily" };
  }
  const phrase = text.replace(/^(?:ingat(?:kan)?|remember|simpan memori)[,:]?\s+/i, "").replace(/^(?:aku|saya) /i, "");
  const payday = /^(?:(?:tarikh |hari )?gaji(?: aku| saya)?(?: masuk)?(?: setiap| pada)?|(?:my )?payday(?: is)?(?: on)?)\s+(\d{1,2})(?: hari ?bulan|hb|th|st|nd|rd)?(?: setiap bulan| monthly)?$/i.exec(phrase);
  if (payday && !/^gaji(?: aku| saya)?(?: masuk)? \d+$/i.test(phrase)) return change("payday", { payday: Number(payday[1]) });
  const goal = /^(?:(?:nak|mahu) (?:kumpul|simpan)|sasaran(?: simpanan)?|matlamat|(?:my )?goal(?: is)?|i want to save)\s+((?:rm\s*)?\d.*?)(?: (?:untuk|for) (.+))?$/i.exec(phrase);
  if (goal) {
    const name = goal[2] ?? "simpanan";
    if (sensitiveInput.test(name) || /[\r\n]|\brm\s*\d/i.test(name) || !/\p{L}/u.test(name)) return invalid(botText("Pilih nama sasaran ringkas tanpa maklumat sensitif."));
    return change("goal", { goal: { name, target: goal[1] } });
  }
  const saved = /^(?:dah simpan|sudah simpan|simpanan terkumpul|simpanan semasa|i have saved|already saved|saved)\s+(.+)$/i.exec(phrase);
  if (saved) return change("saved", { saved: saved[1] });
  const monthly = /^(?:(?:nak |boleh )?simpan|save|i save)\s+(.+?) (?:sebulan|setiap bulan|monthly|per month|a month)$|^(?:simpanan bulanan|monthly savings)\s+(.+)$/i.exec(phrase);
  if (monthly) return change("monthly", { monthly: monthly[1] ?? monthly[2] });
  const preference = /^(keutamaan|priority|style|gaya(?: bahasa)?)(?: aku| saya)?\s+(.+)$/i.exec(phrase);
  if (preference) {
    const field = /^(keutamaan|priority)$/i.test(preference[1]) ? "priority" : "style";
    const words = new Map([["savings", "simpanan"], ["bills", "bil"], ["debt", "hutang"], ["casual", "santai"], ["concise", "ringkas"]]);
    const value = preference[2].toLowerCase();
    return change(field, { [field]: words.get(value) ?? value });
  }
  if (/^(?:ingat |remember |simpan memori |tarikh gaji|gaji (?:aku |saya )?masuk setiap |sasaran simpanan|nak kumpul )/i.test(text)) return invalid();
  return null;
}
