import { fundRequest, progress, type FundRequest } from "./funds";
import { formatMyr } from "@/lib/finance/money";
import { explicitChatAmount, sensitiveInput } from "./text";
import { planningSchema, type PlanningMemory } from "./schemas";

export const memoryGuide = [
  "Memori perancangan",
  "• Gaji aku masuk setiap 25 hari bulan",
  "• Aku nak kumpul RM5000 untuk kahwin",
  "• Dah simpan RM800",
  "• Simpan RM300 sebulan",
  "• /tabung · Tambah RM50 ke tabung kahwin",
  "• Keutamaan aku simpanan / bil / hutang",
  "• Gaya bahasa santai / ringkas / formal",
  "Taip /memori untuk semak, ‘Lupakan gaji’ atau ‘Padam semua memori’ untuk buang.",
].join("\n");

export function describeMemory(p: PlanningMemory) {
  const entries = [
    p.payday && `Hari gaji · ${p.payday} haribulan`,
    p.goal && `Sasaran ${p.goal.name} · ${formatMyr(p.goal.target)}`,
    p.saved && `Sudah terkumpul · ${formatMyr(p.saved)}`,
    p.monthly && `Simpanan bulanan · ${formatMyr(p.monthly)}`,
    ...(p.funds ?? []).map(progress),
    p.extendedChat && "Sembang bebas · sehingga 8 pasang (24 jam)",
    p.priority && `Keutamaan · ${p.priority}`,
    p.style && `Gaya bahasa · ${p.style}`,
  ].filter(Boolean);
  return entries.length ? entries.join("\n") : "Tiada memori perancangan.";
}

export const memoryNotice = "Disimpan pada sambungan Telegram ini sehingga dipadam atau sambungan diputuskan. /cancel hanya mengosongkan konteks sementara.";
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
const invalid = (message = memoryGuide): PlanRequest => ({ kind: "help", message });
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
  const forget = /^(?:lupakan|padam memori|forget)(?: memori)? (.+)$|^padam (semua) memori$/i.exec(text);
  if (forget) {
    const key = (forget[1] ?? forget[2]).toLowerCase();
    return Object.hasOwn(keys, key) ? { kind: "change", field: keys[key], change: null } : invalid();
  }
  if (/\b(?:berhenti langgan(?:an)?|henti langgan(?:an)?|cancel (?:my )?subscription|stop paying for)\b/i.test(text) &&
      /\b(?:jimat|save|setahun|year|annually)\b/i.test(text)) {
    const name = /(?:berhenti langgan(?:an)?|henti langgan(?:an)?|cancel (?:my )?subscription|stop paying for)\s+(.+?)(?:[,?]| (?:berapa|how much|setahun|for a year)|$)/i.exec(text)?.[1].trim();
    return name && name.length <= 80 && !sensitiveInput.test(name) ? { kind: "subscription", name } : invalid("Sebut nama bil. Contoh ‘Kalau berhenti langgan Netflix, berapa jimat setahun?’");
  }
  if (/\b(?:bila|berapa lama|how long|when)\b/i.test(text) && /\b(?:capai|kumpul|sasaran|simpanan|matlamat|reach|save|goal)\b/i.test(text)) {
    if (!/\d/.test(text)) return { kind: "goal" };
    const target = explicitChatAmount(text);
    return target ? { kind: "goal", target } : invalid("Sebut satu sasaran sahaja, contohnya ‘Bila boleh kumpul RM5000?’");
  }
  if (/\b(?:sampai|hingga|sebelum|until|till|before) (?:hari |next |my )?(?:gaji|payday)\b/i.test(text)
    || (/\b(?:sehari|harian|per day|each day|daily)\b/i.test(text) && /\b(?:boleh belanja|belanja sehari|had belanja|daily spending|can i spend)\b/i.test(text))) {
    if (/\b(?:beli|buy|spend|belanja|kalau|if)\b/i.test(text) && /\d/.test(text)) {
      const amount = explicitChatAmount(text);
      return amount ? { kind: "purchase", amount } : invalid("Sebut satu harga belian sahaja, contohnya RM30 atau 50 sen.");
    }
    if (/\b(?:beli|buy)\b/i.test(text)) return invalid("Berapa harga belian? Cuba ‘Kalau beli kasut RM300, cukup sampai gaji?’");
    return { kind: "daily" };
  }
  const phrase = text.replace(/^(?:ingat(?:kan)?|remember|simpan memori)[,:]?\s+/i, "").replace(/^(?:aku|saya) /i, "");
  const payday = /^(?:(?:tarikh |hari )?gaji(?: aku| saya)?(?: masuk)?(?: setiap| pada)?|(?:my )?payday(?: is)?(?: on)?)\s+(\d{1,2})(?: hari ?bulan|hb|th|st|nd|rd)?(?: setiap bulan| monthly)?$/i.exec(phrase);
  if (payday && !/^gaji(?: aku| saya)?(?: masuk)? \d+$/i.test(phrase)) return change("payday", { payday: Number(payday[1]) });
  const goal = /^(?:(?:nak|mahu) (?:kumpul|simpan)|sasaran(?: simpanan)?|matlamat|(?:my )?goal(?: is)?|i want to save)\s+((?:rm\s*)?\d.*?)(?: (?:untuk|for) (.+))?$/i.exec(phrase);
  if (goal) {
    const name = goal[2] ?? "simpanan";
    if (sensitiveInput.test(name) || /[\r\n]|\brm\s*\d/i.test(name) || !/\p{L}/u.test(name)) return invalid("Pilih nama sasaran ringkas tanpa maklumat sensitif.");
    return change("goal", { goal: { name, target: goal[1] } });
  }
  const saved = /^(?:dah simpan|sudah simpan|simpanan terkumpul|simpanan semasa|i have saved|already saved|saved)\s+(.+)$/i.exec(phrase);
  if (saved) return change("saved", { saved: saved[1] });
  const monthly = /^(?:(?:nak |boleh )?simpan|save|i save)\s+(.+?) (?:sebulan|setiap bulan|monthly|per month|a month)$|^(?:simpanan bulanan|monthly savings)\s+(.+)$/i.exec(phrase);
  if (monthly) return change("monthly", { monthly: monthly[1] ?? monthly[2] });
  const preference = /^(keutamaan|gaya(?: bahasa)?)(?: aku| saya)?\s+(.+)$/i.exec(phrase);
  if (preference) {
    const field = preference[1].toLowerCase() === "keutamaan" ? "priority" : "style";
    return change(field, { [field]: preference[2].toLowerCase() });
  }
  if (/^(?:ingat |remember |simpan memori |tarikh gaji|gaji (?:aku |saya )?masuk setiap |sasaran simpanan|nak kumpul )/i.test(text)) return invalid();
  return null;
}
