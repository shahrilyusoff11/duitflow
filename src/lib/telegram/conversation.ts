import { botText } from "@/lib/i18n/bot";
import type { ParseResult } from "./parser";
import { transactionDatePattern } from "./text";
import type { Focus } from "@/lib/ai/assistant";

// A lone item or a dated/completed entry is intake. Longer remarks can
// mention a category in passing ("I love coffee") without asking to log it.
export function conversationalTurn(text: string, local: ParseResult) {
  if (/^(?:tambah|padam|ubah|tukar|delete|edit|record|log|catat|rekod|undo|add)\b/i.test(text)) return false;
  if (local.kind === "UNSUPPORTED") return true;
  if (local.kind !== "CLARIFICATION" || local.payload.field !== "amount") return false;
  return !/\d|\b(?:dah|dh|sudah|td|beli|belanja|bayar|byr|paid|spent|bought|earned|received|got paid|isi|masuk|dapat|just)\b/i.test(text)
    && ![...text.matchAll(transactionDatePattern)].length && text.trim().split(/\s+/).length >= 3;
}

export function localContinuation(text: string): Focus | undefined {
  const cue = text.toLowerCase().replace(/[.?!？]+$/, "").trim()
    .replace(/^(?:so|jadi|tolong|boleh tak|can you|could you|please)[, ]+/, "")
    .replace(/^yang (?:tu|itu) /, "")
    .replace(/ (?:pls|please|sikit|je)$/, "");
  if (/^(?:(?:ringkaskan|pendekkan)(?: jawapan tadi)?|terangkan dengan (?:lebih )?ringkas|explain (?:it |that )?simply|simplify (?:it|that)|summari[sz]e (?:it|that)|simpler|short version)$/.test(cue)) return "simple";
  if (/^(?:(?:kenapa|mengapa|apasal)(?: macam (?:tu|itu)| tinggi sangat| banyak sangat)?|why(?: is that| (?:was|is) (?:that|it) so (?:high|much))?|apa punca(?:nya)?)$/.test(cue)) return "why";
  if (/^(?:pecahkan(?: ikut transaksi)?|break (?:it|that) down|show (?:me )?the breakdown|which ones are behind that)$/.test(cue)) return "details";
  if (/^(?:apa (?:yang )?boleh (?:aku |saya )?kurangkan|(?:macam mana|camne|bagaimana) (?:aku |saya )?(?:nak |boleh )?kurangkan(?: yang tu)?|what (?:should|can) i cut(?: back)?|how can i (?:cut back|reduce (?:it|that)))$/.test(cue)) return "reduce";
}

// Self-contained help and small talk stay available without AI or a quota.
// Only whole-message matches are allowed so a greeting cannot hide a request.
export function conversationalReply(message: string) {
  const text = message.trim().replace(/[.?!？,👋\s]+$/gu, "").replace(/\s+/g, " ");
  if (/^(?:apa (?:khabar|kabar)|sihat (?:ke|tak)|how (?:are you|are u|r u)(?: doing)?|what['’]?s up)(?: (?:bot|bro|duitflow))?$/i.test(text))
    return botText("Khabar baik! Nak semak belanja hari ini atau catat sesuatu?");
  if (/^(?:siapa (?:awak|kau|anda|ni)|(?:awak|kau) siapa|who are you|apa itu duitflow|what is duitflow)$/i.test(text))
    return botText("Saya pembantu DuitFlow. Saya boleh semak belanja, bajet dan bil anda. Cuba “Berapa aku belanja minggu ni?” atau taip /help.");
  if (/^(?:selamat (?:pagi|tengah hari|petang|malam)|good (?:morning|afternoon|evening|night)|salam|assalamualaikum|hai|hello|hi|hey)(?: (?:bot|bro|duitflow))?$/i.test(text))
    return botText("Hai! Nak catat apa hari ini? Boleh juga tanya ‘berapa aku spend bulan ni?’ atau ‘ada bil kena bayar tak?’");
  if (/^(?:bye|goodbye|jumpa lagi|ok (?:thanks|tq)|thanks (?:bro|bot)|terima kasih (?:banyak|ya))$/i.test(text))
    return botText("Jumpa lagi! Taip /help bila perlukan contoh.");
  if (/^(?:apa (?:tu|itu|maksud)|what (?:is|does)|what['’]s|explain|terangkan) (?:a |the )?(?:bajet|budget)(?: mean)?$/i.test(text))
    return botText("Bajet ialah had belanja untuk satu kategori dalam sebulan. Cuba “Bajet makan RM400” untuk semak cadangan atau /budget untuk lihat baki setiap kategori.");
  if (/^(?:apa (?:tu|itu|maksud)|what (?:is|does)|what['’]s|explain|terangkan) (?:recorded )?(?:bersih(?: direkod)?|baki|net(?: income)?|balance)(?: mean)?$/i.test(text))
    return botText("DuitFlow mengira baki bersih daripada pendapatan direkod tolak belanja direkod bagi tempoh itu. Taip /balance untuk semak bulan ini.");
  if (/^(?:macam mana|mcm mana|cara|bagaimana|how (?:do i|to|can i)) (?:nak |nk |saya |aku )?(?:rekod|catat|tambah|masuk(?:kan)?|log|record|add) (?:a |an |my )?(?:transaksi|belanja|pendapatan|gaji|transaction|expense|income|spending|expenses)$/i.test(text))
    return botText("Hantar “Kopi RM5 dan tol RM2” atau “Gaji RM2500”. Semak tarikh, amaun dan kategori. Tekan Sahkan untuk simpan atau Batal untuk batalkan.");
  if (/^(?:macam mana|mcm mana|cara|bagaimana|how (?:do i|to|can i)) (?:nak |nk )?(?:edit|betulkan|ubah|tukar|correct|change|delete|padam)(?: (?:a |my )?(?:transaksi|rekod|transaction|entry|draf|draft))?$/i.test(text))
    return botText("Untuk draf, balas “Edit 2 RM15”. Untuk rekod yang disimpan, cari dengan /report, kemudian hantar “Tukar transaksi 1 kepada RM15”. Semak dahulu sebelum sahkan.");
  return null;
}
