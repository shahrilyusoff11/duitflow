import { botText } from "@/lib/i18n/bot";
import type { Snapshot } from "@/lib/finance/wallet-core";
import { nearLabel, normalizeLabel } from "./categories";
import { hasHistoryPeriod } from "./history";
import { normalizeQuestion } from "./questions";
import { findChatAmounts, questionOrRequest, transactionDatePattern } from "./text";

export type Mention = {
  // body is for local parsing. masked is the only version eligible for inference.
  body: string; masked: string; account?: Snapshot; error?: string; tag?: string; choices?: string[];
};

const connector = /\b(?:guna(?:kan)?|pakai|using|via|use|dari(?:pada)?|from|into|with|masuk|through|dekat|kat|dalam|in|on|to|ke|dgn|dengan|by)\s+(?:(?:my|the|dompet|wallet)\s+)*$/i;
const explicit = /\b(?:guna(?:kan)?|pakai|using|via|dompet|wallet|use)\s+\S/i;
const walletWords = /\b(?:wallets?|dompet|e-?wallet|baki|balance|tinggal|left|berbaki|duit|money|belanja|spend|spent|expenses?|paid|bayar|pakai|guna|via|using|use|masuk|income|gaji|dari|from|into|dalam|instead|pula|pulak|plak|tukar|change)\b/i;
const tidy = (value: string) => value.replace(/\s+/g, " ").trim().replace(/^[,:\s]+|[,:\s]+$/g, "");
const wordPattern = /[\p{L}\p{N}]+/gu;
const compact = (name: string) => normalizeLabel(name).replaceAll(" ", "");
const aliases = [
  ["touchngo", "touchandgo", "tng", "tngwallet", "tngewallet", "touchngoewallet", "touchandgoewallet"],
  ["tunai", "cash"],
];

function namesOf(account: Snapshot) {
  const full = compact(account.name);
  const short = full.replace(/(?:ewallet|wallet|dompet)$/, "");
  const words = normalizeLabel(account.name).split(" ");
  const initial = words.length >= 3 ? words.map(w => w[0]).join("") : "";
  return new Set([full, short, initial, ...(aliases.find(set => set.includes(short)) ?? [])].filter(Boolean));
}

export const missingWallet = () => botText("Semak nama dompet dengan /wallet.");
export const disabledWallet = () => botText("Buka Tetapan → Multi-Wallet untuk aktifkan dan tambah dompet dahulu.");

// Names and aliases are matched only inside this message and only against
// the current owner's enabled wallets. Never substitute the default on a miss.
export function resolveMention(text: string, accounts: Snapshot[], now: Date): Mention {
  const tags = [...text.matchAll(/(?:^|\s)#([\p{L}\p{N}_-]{1,40})(?=\s|[.!?,]|$)/gu)];
  const tag = tags[0]?.[1];
  const phrase = tag ? tidy(text.replace(tags[0][0], " ")) : text;
  const result: Mention = { body: phrase, masked: tag ? phrase + " project" : phrase, tag };
  if (tags.length > 1) return { ...result, error: botText("Pilih satu tag projek untuk semakan ini.") };
  const hasPrice = findChatAmounts(phrase.replace(transactionDatePattern, " ")).length > 0;
  const question = questionOrRequest.test(phrase);
  const directed = explicit.test(phrase) && !/\b(?:guna|pakai) (?:bulan|minggu|hari)\b/i.test(phrase) &&
    (hasPrice || /\b(?:wallet|dompet|baki|balance|duit|pendapatan|belanja|spend|spent|total|jumlah|jmlh|instead|pula|pulak|plak)\b/i.test(phrase));
  const tokens = [...phrase.matchAll(wordPattern)];
  const candidates = accounts.map(account => ({ account, names: namesOf(account), words: normalizeLabel(account.name).split(" ") }));
  if (!tokens.length) return result;
  const context = walletWords.test(phrase) || /\b(?:total|jumlah|jmlh)\b/i.test(phrase);
  const privateSpans: Array<{ start: number; end: number }> = [];
  const hits: Array<{ start: number; end: number; accounts: Snapshot[] }> = [];
  for (let i = 0; i < tokens.length && candidates.length; i++) {
    const start = tokens[i].index;
    const before = phrase.slice(0, start);
    const linked = connector.test(before) || /\b(?:wallet|dompet)\s+$/i.test(before);
    for (let j = Math.min(tokens.length, i + 8) - 1; j >= i; j--) {
      const end = tokens[j].index + tokens[j][0].length;
      const literal = phrase.slice(start, end);
      if (literal.length > 45 || /[?!,;\n]/.test(literal)) continue;
      const name = compact(literal);
      if (!name || /^\d+$/.test(name)) continue;
      let options = candidates.filter(c => c.account.name.toLowerCase() === literal.toLowerCase());
      if (!options.length) options = candidates.filter(c => c.names.has(name));
      // Partial or misspelled names need wallet context. Only accept a
      // unique match. Short fuzzy matches are too easy to confuse with items.
      if (!options.length && (linked || (!hasPrice && context)) && !/^(?:wallet|dompet|bulan|minggu|hari|month|year|week|tahun)$/i.test(name)) {
        if (name.length >= 3 && j === i) options = candidates.filter(c => c.words.includes(name));
        if (!options.length && name.length >= 5 && !/\d/.test(name)) options = candidates.filter(c =>
          [...c.names].some(alias => nearLabel(name, alias)));
      }
      if (!options.length) continue;
      if (!linked && !hasPrice && !context && !(i === 0 && j === tokens.length - 1)) {
        privateSpans.push({ start, end });
        i = j;
        break;
      }
      if (!linked && (hasHistoryPeriod(normalizeQuestion(literal, now)) || hasHistoryPeriod(normalizeQuestion(options[0].account.name, now)))) continue;
      hits.push({ start, end, accounts: options.map(c => c.account) });
      i = j;
      break;
    }
  }
  // A passing reference in ordinary chat is still private, even when it
  // isn't an instruction to select a wallet.
  if (privateSpans.length) {
    for (const { start, end } of privateSpans.reverse())
      result.masked = result.masked.slice(0, start) + "wallet" + result.masked.slice(end);
  }
  if (!hits.length) {
    const unknown = /\b(?:guna(?:kan)?|pakai|using|via|dompet|wallet|use|into)\s+([^?,.!]+)[?.!]*$/i.exec(phrase);
    const general = unknown && /^(?:(?:mana|which|semua|all|my|balances?|berapa|baki|saya|aku|sekarang|ada|tinggal|left|how|much|does|have)\b\s*)+$/i.test(unknown[1]);
    if (directed && !general || !!unknown && hasPrice && accounts.length) {
      const body = unknown && !/\d/.test(unknown[1]) && !question ? phrase.slice(0, unknown.index).trim() : "";
      return { ...result, body, choices: accounts.map(a => a.id), error: accounts.length ? missingWallet() : disabledWallet() };
    }
    return result;
  }
  const [hit] = hits;
  if (privateSpans.length) return { ...result, error: missingWallet() };
  const left = phrase.slice(0, hit.start);
  const right = phrase.slice(hit.end);
  const prefix = left.replace(connector, " ").replace(/\b(?:dompet|wallet)\s*$/i, "");
  const body = tidy(prefix + " " + right.replace(/^\s*(?:wallet|dompet)\b/i, ""));
  if (hits.length !== 1 || hit.accounts.length !== 1) {
    const names = [...new Set(hits.flatMap(hit => hit.accounts.map(a => a.name)))];
    return { ...result, body: hits.length === 1 ? body : "", choices: hit.accounts.map(a => a.id),
      error: botText("Dompet mana? Pilih satu sahaja untuk setiap draf atau semakan. {0}", names.join(" · ")) };
  }
  const { id, name, balance, version } = hit.accounts[0];
  if (explicit.test(body) && hasPrice) return { ...result, error: missingWallet() };
  return { ...result, account: { id, name, balance, version }, body,
    masked: tidy(left + " wallet " + right) + (tag ? " project" : "") };
}
