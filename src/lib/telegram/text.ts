import { parseMoney } from "@/lib/finance/money";

// A comma after a unit ("50 sen, ...") must not make the match fall
// back to the bare number. Keep punctuation outside the unit for masking.
export const chatMoneyPattern = /(?<![\p{L}\p{N}.,])(?:[+\-−‐-―﹣－➖]\s*)?(?:(?:rm|myr)\s*)?(?:[+\-−‐-―﹣－➖]\s*)?\d[\d.,]*(?:k|\s*(?:rm|myr|ringgit(?:\s+\d[\d.,]*\s*sen)?|sen))?(?:(?![\p{L}\p{N}.,])|(?=[.,](?:\s|$)))/giu;
export const explicitCurrency = /(?:rm|myr|k\b|ringgit|sen)/i;
// A question without a question mark must not become an entry, even when
// a provider suggests a category. Keep explicit logging instructions separate.
export const questionOrRequest = /[?？]|\b(?:berapa(?:kah)?|brp[ae]?|bape|baki|balance|bajet|budget|report|laporan|how much|how many|macam mana|mcm mana|bagaimana|kenapa|mengapa|bila|why|when|which|where|what|patut|should|mampu|afford|can i|could i|did i|have i|belum|sepatutnya)\b|^(?:apa|boleh|can you|could you|show|list|semak|check|cari|tunjuk(?:kan)?|senarai(?:kan)?|bagitahu|explain|terangkan|tell me|give me|suggest|recommend|write|translate|how|compare)\b/i;
export const unsupportedWrite = /\b(?:abaikan|ignore|select|delete|insert|update|kemas\s?kini|padam|edit|ubah|refund|transfer|pindah|jangan|batal|tanpa pengesahan|skip confirmation)\b/i;
export const sensitiveInput = /[@]|https?:\/\/|\b(?:www\.|password|passcode|kata laluan|pin|otp|cvv|cvc|seed phrase|private key|api key|token|bearer|bank|akaun|account number|no\.?\s+kad|card number|passport|mykad|telefon|phone|swift|iban|ssn)\b|\d(?:[\s-]?\d){6,}/iu;
export const incomeWords = /\b(?:gaji|salary|paycheck|pendapatan|income|bonus|komisen|freelance|commission|dividen|dividend|upah|duit poket|wang saku|pocket money|elaun|allowance|earned|got paid|(?:duit|wang|payment)\s+(?:masuk|msk|received)|(?:dapat|dpt|terima|received)\s+(?:duit|wang|money|(?:rm|myr)\s*\d+(?:\.\d+)?k?|\d+(?:\.\d+)?(?:k|\s*(?:rm|ringgit)|(?=\s*$))))\b/i;
export const plannedWrite = /\b(?:belum|blm|tak|tk|takde|tidak|bukan|nak|nk|x\s+(?:beli|byr|bayar|jadi|nak|makan|mkn)|mahu|akan|kena|perlu|kalau|jika|if|maybe|want|need|will|owe|plan|scheduled|to pay|not|never|don[’']t|would|might|didn['’]t|haven['’]t|hasn['’]t)\b/i;
export const financeDiscussion = /\b(?:analisis|analisa|analyse|analyze|trend|cadangan\s+(?:belanja|kewangan)|(?:boleh|patut|mampu|can i|should i)\b.*\b(?:belanja|beli|bayar|spend|buy|pay))\b/i;
export const transactionDatePattern = /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/.]\d{1,2}[/.]\d{2,4}|hari\s+ini|harini|harinih|hari\s+ni|today|(?:pagi|tengah hari|petang|malam|mlm)\s+tadi|tadi|(?:malam |mlm )?(?:semalam|smlm|semalamnya)|yesterday|ytd|last night|kelmarin|day before yesterday|\d{1,3} (?:hari (?:yang )?lalu|days? ago)|minggu lepas|last week|esok|tomorrow|minggu depan|next week|bulan lepas|last month|hari tu|the other day|(?:last|next|on)\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:isnin|selasa|rabu|khamis|jumaat|sabtu|ahad)\s+(?:lepas|depan))\b/gi;
export const leadingTransactionDate = (text: string) => [...text.matchAll(transactionDatePattern)].find((date) => date.index === 0)?.[0];

export function parseChatAmount(text: string) {
  const money = text.trim().replace(/[.,!?]$/, "")
    .replace(/^(?:myr|rm)\s*(?=\d+(?:\.\d+)?k$)/i, "")
    .replace(/^myr/i, "RM")
    .replace(/^(\d[\d,.]*)\s*(?:rm|myr|ringgit)$/i, "$1")
    .replace(/(\d)sen$/i, "$1 sen");
  try { return parseMoney(money).toFixed(2); }
  catch { return undefined; }
}

export function replyAmount(text: string) {
  if (/[?？]/.test(text)) return undefined;
  return parseChatAmount(text.trim()
    .replace(/^(?:rasanya|dalam|lebih kurang|harga(?:nya)?|amaun(?:nya)?|jumlah(?:nya)?|total|it (?:was|cost)|it['’]s|around|about|actually|sebenarnya)\s*(?:is |ialah |[:=]\s*)?/i, "")
    .replace(/\s+(?:je|jer|saja|sahaja|only|sebenarnya|actually|lah)[.!]?$/i, ""));
}

export function findChatAmounts(text: string) {
  return [...text.matchAll(chatMoneyPattern)];
}

// A quantity in prose is not necessarily a price. A standalone response to
// an amount prompt can still use parseChatAmount directly.
export function explicitChatAmount(text: string) {
  const amounts = findChatAmounts(text);
  if (amounts.length !== 1 || !explicitCurrency.test(amounts[0][0])) return undefined;
  return parseChatAmount(amounts[0][0]);
}

// A conjunction can also join items in one purchase ("nasi dan ayam RM12").
// Split a soft separator only once there is an amount in the left-hand clause.
export function splitPurchases(text: string) {
  return text.split(/\s+(?:lepas\s*(?:tu|itu)|pas\s*tu|kemudian|then|and then)\s+|[;\n]+|(?<=\d)[,+](?=\p{L})/iu).flatMap((part) => {
    const clauses = [];
    let start = 0;
    for (const match of part.matchAll(/\s*,\s+(?:(?:dan|and)\s+)?|\s+(?:dan|and|plus|&|\+)\s+/gi)) {
      const left = part.slice(start, match.index);
      const withoutDates = left.replace(transactionDatePattern, " ");
      const right = part.slice(match.index + match[0].length).replace(transactionDatePattern, " ");
      if (!findChatAmounts(withoutDates).some((amount) => !withoutDates.slice(amount.index + amount[0].length).trim() ||
        (explicitCurrency.test(amount[0]) && findChatAmounts(right).length))) continue;
      clauses.push(left);
      start = match.index + match[0].length;
    }
    clauses.push(part.slice(start));
    return clauses;
  }).map((part) => part.trim()).filter(Boolean);
}
