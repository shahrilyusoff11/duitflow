import { shiftMonth, todayInMalaysia } from "@/lib/finance/dates";
import { matchCategory } from "./categories";
import type { TelegramCategory } from "./parser";

// Normalise only the local read parser's copy. Never rewrite descriptions,
// category names in storage, bill names or the text sent to free chat.
const shortWords = new Map(Object.entries({
  brp: "berapa", brpa: "berapa", bape: "berapa", bpa: "berapa", berapakah: "berapa",
  bln: "bulan", bulanini: "bulan ini", bulanni: "bulan ni", mggu: "minggu", mgu: "minggu",
  thn: "tahun", thnni: "tahun ni", tahunni: "tahun ni", jmlh: "jumlah",
  lps: "lepas", smlm: "semalam", ytd: "yesterday", sy: "saya", aq: "aku", dh: "dah",
  mkn: "makan", blnja: "belanja", blanja: "belanja", belanje: "belanja", belanjaku: "belanja aku",
  belanjan: "belanja", perbenjaan: "perbelanjaan", perbelanjaanku: "perbelanjaan aku",
  dpt: "dapat", byr: "bayar", utk: "untuk", kt: "kat", yg: "yang", plak: "pula", pulak: "pula",
  bajetku: "bajet aku", duitku: "duit aku", belen: "baki", bakiaku: "baki aku",
  msk: "masuk", kluar: "keluar", skrng: "sekarang", skrg: "sekarang", mcm: "macam",
}));
const months = [
  "january|januari|jan", "february|februari|feb", "march|mac|mar", "april|apr", "may|mei",
  "june|jun", "july|julai|jul", "august|ogos|aug|ogo", "september|sept|sep",
  "october|oktober|oct|okt", "november|nov", "december|disember|dec|dis",
];
const monthNames = new Map(months.flatMap((names, i) => names.split("|").map((name) => [name, String(i + 1).padStart(2, "0")] as const)));
const calendarMonth = new RegExp("\\b(?:bulan\\s+)?(" + months.join("|") + ")\\s+(\\d{4})\\b", "gi");

export function normalizeQuestion(text: string, now: Date) {
  const words = text.trim().replace(/[’]/g, "'").replace(/[ \t]+/g, " ")
    .replace(/^(?:bro|weh|wei|hey|hi|boss|bot)[,!\s]+/i, "")
    .replace(/\b[a-z]+\b/gi, (word) => shortWords.get(word.toLowerCase()) ?? word)
    .replace(/\b(?:hr|ari) (ni|ini)\b/gi, "hari $1")
    .replace(/\b(bulan|minggu|tahun) (?:yang )?(?:lepas|lalu|sebelumnya)\b/gi, "$1 lepas")
    .replace(/\b(bulan|minggu|tahun) sebelum (?:ini|ni)\b/gi, "$1 lepas")
    .replace(/\b(?:previous|prior) month\b/gi, "last month")
    .replace(/\b(?:next month|bulan depan)\b/gi, (period) => /\b(?:budget|bajet)\b/i.test(text)
      ? shiftMonth(todayInMalaysia(now).slice(0, 7), 1) : period)
    .replace(/\b(?:malam semalam|last night)\b/gi, "semalam")
    .replace(/\b(?:hari ini|harini|hari ni|today)\s+(?:setakat ini|so far)\b/gi, "today")
    .replace(/\b(?:duit|wang) (?:dah )?keluar\b/gi, "belanja")
    .replace(/\b(?:duit|wang) (?:dah )?masuk\b/gi, "pendapatan")
    .replace(/\b(?:duit|wang) (?:aku |saya )?(?:tinggal|berbaki)\b/gi, "baki")
    .replace(/\b(?:berapa|how much) (?:duit |money )?(?:yang )?(?:aku|saya|i) (?:dah |sudah )?(?:guna|pakai|keluarkan)\b/gi, "berapa belanja")
    .replace(/^(?:what (?:are|were) my|how much (?:are|were) my) (expenses?|income)\b/i, "total $1")
    .replace(/^(?:(?:tolong|boleh|cuba) )?(?:kira(?:kan)?|hitung(?:kan)?|calculate|count) (?:jumlah |total )?/i, "total ")
    .replace(/\b(?:how much (?:money |cash )?(?:do i have |have i got |is )?left|what's left)\b/gi, "balance")
    .replace(/\b(?:how much|berapa) (?:did i |have i )?(?:pay|paid)\s+(?:for|on)\b/gi, "how much spent on")
    .replace(/\b(?:how much|berapa) (?:have i |did i )?(?:spend|spent) (?:so far|in total)\b/gi, "how much spent")
    .replace(/\b(?:so far|setakat (?:ini|ni))\b/gi, " ")
    .replace(/\b(?:can you|could you|please|boleh tak|boleh|tolong) (?:please |tolong )?(?=show|check|semak|tunjuk|senarai|list|cari|bagi)/i, "")
    .replace(/^(?:(?:aku|saya) (?:nak|nk) (?:tahu|tau)|nak (?:tau|tahu)|tell me|let me know|can you tell me)[, ]+/i, "")
    .replace(/\b(?:lah|weh|please|pls|plz|eh|ye|ya|bro)\s*(?=[.?!？]*$)/i, "")
    .replace(/\s+/g, " ").trim()
    .replace(calendarMonth, (_, name: string, year: string) => year + "-" + monthNames.get(name.toLowerCase()));
  return words.replace(/\bbulan ([a-z]+)\b/gi, (whole, name: string) => {
    const month = monthNames.get(name.toLowerCase());
    return month ? todayInMalaysia(now).slice(0, 4) + "-" + month : whole;
  });
}

// The review tools use the current month. Only the budget planner can
// explicitly ask for the previous three full months.
export function currentReviewPeriod(question: string, plan = false) {
  const text = plan ? question.replace(/\b(?:(?:tiga|3) bulan lepas|(?:last|previous) (?:three|3) months)\b/gi, " ") : question;
  return !/\b(?:semalam|kelmarin|yesterday|minggu|weeks?|tahun|years?|bulan (?:depan|lepas)|(?:last|next|previous) month|\d{4}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4}|\d+ (?:hari|days?))\b/i.test(text);
}

// Strip only conversational framing. The caller still has to match the
// entire remainder to a supported period before reusing any saved filters.
export function followupPeriod(text: string) {
  return text.replace(/^(?:(?:kalau|macam mana kalau|dan)(?: untuk)?|untuk|(?:what about|how about|and)(?: for)?(?: the)?)\s+/i, "")
    .replace(/\s+(?:pula|pulak|instead)$/i, "");
}

// A bare category can be a new entry. Require a follow-up cue before
// carrying the period forward, and keep the actual owner category name.
export function categoryFollowup(text: string, categories: TelegramCategory[]) {
  const value = text.replace(/[?!.,？]+$/, "").trim();
  const match = /^(?:kalau|untuk|what about|how about|and|dan|yang) (.+?)(?: pula| instead| je| only)?$/i.exec(value)
    ?? /^(.+?) (?:pula|instead)$/i.exec(value);
  if (!match || /\d|\b(?:jangan|not|bukan|tak)\b/i.test(match[1])) return null;
  return matchCategory(match[1], categories, "EXPENSE")?.name ?? null;
}
