import { botText } from "@/lib/i18n/bot";
import { Decimal, formatMyr } from "@/lib/finance/money";
import type { FundRequest } from "./funds";
import type { Purchase } from "./schemas";
import { parseChatAmount, sensitiveInput } from "./text";

const monthly = (amount: string, months: number) => new Decimal(amount).div(months).toDecimalPlaces(2, Decimal.ROUND_CEIL).toFixed(2);
const price = (text: string) => parseChatAmount(text.replace(/^rm\s*(?=\d+(?:\.\d+)?k$)/i, ""));

export function purchaseTurn(input: string, current?: Purchase): Purchase | FundRequest | "cancel" | string | null {
  const text = input.trim().replace(/[?!.]+$/, "").replace(/\s+/g, " ").replace(/^(?:bro|weh|wei|oi)[, ]+/i, "");
  if (current) {
    if (/^(?:kalau |bagaimana |macam mana )?(?:duit |tabung |simpanan ).*(?:macam mana|selamat|terjejas|terganggu|cukup|pula|pulak)(?: tak| ke)?$/i.test(text))
      return current;
    if (/^(?:batal|tak jadi|tak nak|tak payah|no|cancel)(?: lah)?$/i.test(text)) return "cancel";
    if (/^(?:(?:ha+|haah)[, ]+)?(?:ya|yes|ok(?:ay)?|boleh|buat(?:lah| la)?|teruskan|buatkan tabung)(?:[, ]+(?:buat(?:lah| la)?|teruskan))?(?:[, ]+(?:tapi )?jangan (?:kacau|usik|sentuh) (?:duit|tabung|simpanan) .+)?$/i.test(text)) {
      if (!current.amount) return botText("Berapa harga ") + current.item + "?";
      return { kind: "fund", name: current.item, amount: current.amount, action: "create", monthly: monthly(current.amount, current.months) };
    }
    const term = /^(?:(?:kalau|dalam|buat|simpan|tukar ke) )?(\d{1,3}) (?:bulan|months?)(?: pula| je| boleh)?$/i.exec(text);
    if (term) {
      const months = Number(term[1]);
      return months >= 1 && months <= 120 ? { ...current, months } : botText("Pilih tempoh antara 1 dan 120 bulan.");
    }
    const quote = /^(?:(?:harga(?:nya)?|dalam|lebih kurang|sekitar|kalau|anggaran|rasanya|eh|around|about|bajet|mungkin) )*((?:rm\s*)?[\d,.]+k?(?: ringgit(?: \d+ sen)?| sen)?)(?: (?:kot|je|pula|pulak|lah|saja|macam mana))*$/i.exec(text);
    if (quote) {
      const amount = price(quote[1]);
      return amount ? { ...current, amount } : botText("Sebut satu harga positif, contohnya RM2300.");
    }
  }
  const interest = /^(?:(?:aku|saya|i) )?(?:rasa (?:macam )?)?(?:nak|nk|mahu|teringin(?: nak)?|plan nak|want to|thinking of|boleh tak aku|mampu tak aku) (?:beli|buy|buying) (.+)$/i.exec(text);
  const scenario = /^(?:kalau|jika) (?:(?:aku|saya) )?(?:nak )?beli (.+?)(?:,? (?:cukup|mampu|boleh)(?: tak| ke)?(?: duit)? (?:sampai|hingga) (?:hari )?gaji)$/i.exec(text);
  const product = interest?.[1] ?? scenario?.[1];
  if (!product || price(product)) return null;
  if (sensitiveInput.test(product)) return botText("Cuba nama barang ringkas sahaja tanpa maklumat sensitif.");
  const detail = product.replace(/[, ]+(?:lah|la|kot|sekarang|boleh tak|cukup (?:tak )?(?:duit )?sampai gaji|mampu tak|boleh ke)$/i, "");
  // A bare trailing number may be a model name (e.g. iPhone 16).
  const match = /^(.+?)\s+(rm\s*\d[\d,.]*k?|\d[\d,.]*(?:k| ringgit(?: \d+ sen)?| sen))$/i.exec(detail);
  const item = (match?.[1] ?? detail).trim();
  const amount = match && price(match[2]);
  if (item.length > 60 || !/\p{L}/u.test(item) || sensitiveInput.test(item) || /\brm\s*\d|\b(?:dan|atau|and|or)\b|[\r\n]/i.test(item) || (match && !amount))
    return botText("Sebut satu barang dan satu harga, contohnya ‘Nak beli PS5 RM2300’.");
  return { operation: "plan_purchase", item, months: 10, ...(amount ? { amount } : {}) };
}

export function purchaseQuestion(state: Purchase, forecast?: string) {
  if (!state.amount) return botText("Berapa harga {0}? Anggaran pun boleh, contohnya ‘Dalam 2.3k kot’. /cancel untuk batal.", state.item);
  return [botText("Kalau beli {0} sekarang", state.item), forecast, "",
    botText("Pilihan lain · kumpul {0} sebulan selama {1} bulan dalam tabung {2} yang berasingan. Tabung sedia ada kekal.", formatMyr(monthly(state.amount, state.months)), state.months, state.item),
    botText("Nak saya sediakan draf tabung? Balas ‘boleh’, ubah tempoh seperti ‘12 bulan’, atau /cancel. Tiada belian direkod.")].join("\n");
}
