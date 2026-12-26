import { botText, botCategory } from "@/lib/i18n/bot";
import { parseDate, resolveRelativeDate, todayInMalaysia } from "@/lib/finance/dates";
import { clarificationSchema, proposalSchema, type Clarification, type PartialTransaction, type Proposal } from "./schemas";
import { categoriesIn, matchCategory } from "./categories";
import { explicitCurrency, questionOrRequest, replyAmount, financeDiscussion, findChatAmounts, incomeWords, leadingTransactionDate, parseChatAmount, plannedWrite, splitPurchases, transactionDatePattern, unsupportedWrite } from "./text";

export type TelegramCategory = { id: string; name: string; transactionType: "INCOME" | "EXPENSE" };
export type ParseResult = { kind: "PROPOSAL"; payload: Proposal } | { kind: "CLARIFICATION"; payload: Clarification } | { kind: "UNSUPPORTED"; message: string };
const unsupported = (): ParseResult => ({
  kind: "UNSUPPORTED",
  message: [
    botText("Saya kurang pasti apa yang anda ingin catat atau semak. Cuba salah satu contoh ini."),
    "",
    botText("• Catat belanja — “Semalam saya isi minyak RM60.”"),
    botText("• Semak perbelanjaan — “Berapa jumlah perbelanjaan saya bulan ini?”"),
    botText("• Semak bil — “Apakah bil seterusnya?”"),
    "",
    botText("Taip /help untuk lihat semua arahan."),
  ].join("\n"),
});

const categoryKeywords: Record<string, RegExp> = {
  "Makanan & Minuman": /\b(makan|mkn|makanan|minum|minuman|kopi|nasi|sarapan|lunch|dinner|breakfast|coffee|food|kfc|burger|pizza|roti|teh|supper|mamak|mee|mi goreng|laksa|ayam goreng|satay|sate|kuih|mcd|mcdonalds|grabfood|foodpanda|starbucks|zus|matcha|boba|cafe|sushi|sandwich|snack|bakso|milo)\b/i,
  "Pengangkutan": /\b(minyak(?! masak)|mnyk|petrol|diesel|tol|parking|grab|bas|train|transport|fuel|toll|bus|taxi|teksi|mrt|lrt|ktm|komuter|rapidkl|inDrive|tambang|parkir|parking fee|tng|touch n go|ron95|ron97)\b/i,
  "Bil & Utiliti": /\b(bil|elektrik|internet|telefon|utiliti|electricity|utilities|phone bill|wifi|wi-fi|unifi|broadband|postpaid|prepaid|tenaga nasional|tnb|mobile data|top up data)\b/i,
  "Keperluan Rumah": /\b(barang dapur|brg dapur|barang rumah|minyak masak|dapur|rumah|groceries|grocery|household|sewa|rent|supermarket|pasar raya)\b/i,
  "Kesihatan": /\b(ubat|klinik|hospital|doktor|medicine|clinic|doctor|health|farmasi|pharmacy|dentist|dental|gigi|medical)\b/i,
  "Hiburan": /\b(wayang|pawagam|hiburan|cinema|movie|karaoke|konsert|concert|netflix|entertainment|spotify|disney|gsc|tgv|games?|bowling)\b/i,
  "Gaji": /\b(gaji|salary|paycheck)\b/i,
  "Pendapatan Sampingan": /\b(freelance|sampingan|bonus|komisen|commission|upah|side income|side hustle|part[- ]time)\b/i,
  "Lain-lain": /\b(duit poket|wang saku|pocket money|elaun|allowance|dividen|dividend)\b/i,
};

function inferCategory(description: string, type: "INCOME" | "EXPENSE", categories: TelegramCategory[]) {
  const eligible = categories.filter((category) => category.transactionType === type);
  const exact = matchCategory(description, eligible, type);
  if (exact) return exact.id;
  const named = categoriesIn(description, eligible, type);
  const custom = named.filter(item => !Object.hasOwn(categoryKeywords, item.name));
  if (custom.length) return custom.length === 1 ? custom[0].id : undefined;
  const matches = eligible.filter((category) => (category.name !== "Lain-lain" || type === "INCOME") &&
    Object.hasOwn(categoryKeywords, category.name) && categoryKeywords[category.name].test(description));
  if (matches.length === 1) return matches[0].id;
  if (!matches.length && named.length === 1) return named[0].id;
  if (!matches.length && type === "INCOME" && /\b(?:dapat|dpt|terima|received|earned|got paid|masuk|msk|income|pendapatan)\b/i.test(description))
    return eligible.find((item) => item.name === "Lain-lain")?.id;
}

export function resolveTransactionDate(expression: string, now = new Date()) {
  const value = expression.toLowerCase().replace(/\s+/g, " ");
  const localDate = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (localDate) return parseDate([localDate[3], localDate[2].padStart(2, "0"), localDate[1].padStart(2, "0")].join("-")).toISOString().slice(0, 10);
  const ago = /^(\d{1,3}) (?:hari (?:yang )?lalu|days? ago)$/.exec(value);
  if (ago && Number(ago[1]) <= 366) {
    const date = parseDate(todayInMalaysia(now));
    date.setUTCDate(date.getUTCDate() - Number(ago[1]));
    return date.toISOString().slice(0, 10);
  }
  switch (value) {
    case "pagi tadi": case "petang tadi": case "tengah hari tadi": case "malam tadi": case "mlm tadi": case "harinih":
    case "today": case "hari ini": case "harini": case "hari ni": case "tadi": return todayInMalaysia(now);
    case "malam semalam": case "mlm semalam": case "malam smlm": case "mlm smlm":
    case "semalam": case "smlm": case "semalamnya": case "last night": case "ytd": case "yesterday": return resolveRelativeDate("semalam", now);
    case "day before yesterday": case "kelmarin": return resolveRelativeDate("kelmarin", now);
    case "minggu lepas": case "last week": return resolveRelativeDate("minggu lepas", now);
    default: return parseDate(value).toISOString().slice(0, 10);
  }
}

export function finishParse(transactions: PartialTransaction[]): ParseResult {
  for (const [index, item] of transactions.entries()) {
    if (!item.amount || !item.occurredOn || !item.categoryId) return { kind: "CLARIFICATION", payload: clarificationSchema.parse({ transactions, index, field: !item.amount ? "amount" : !item.occurredOn ? "date" : "category" }) };
  }
  return { kind: "PROPOSAL", payload: proposalSchema.parse({ transactions }) };
}

export function parseTelegramText(text: string, categories: TelegramCategory[], now = new Date(), defaultDate = "today"): ParseResult {
  if (!text.trim() || text.length > 4000 || text.trimStart().startsWith("/") || /[+\-−‐-―﹣－➖]\s*(?:rm|myr)/i.test(text) || questionOrRequest.test(text.trim()) || unsupportedWrite.test(text) || plannedWrite.test(text) || financeDiscussion.test(text)) return unsupported();
  const parts = splitPurchases(text.trim());
  if (parts.length === 0 || parts.length > 10) return unsupported();
  const inheritedDate = leadingTransactionDate(parts[0]);
  const transactions: PartialTransaction[] = [];
  for (const part of parts) {
    const dates = [...part.matchAll(transactionDatePattern)];
    if (dates.length > 1) return unsupported();
    let occurredOn: string;
    try { occurredOn = resolveTransactionDate(dates[0]?.[0] ?? inheritedDate ?? defaultDate, now); }
    catch { return unsupported(); }
    const clause = part.replace(transactionDatePattern, " ").trim();
    // Preserve an explicit quantity in the description only if there is
    // one separately marked price. Never choose between two possible prices.
    const numbers = findChatAmounts(clause);
    const quantity = /\b\d{1,3}\s*(?:bungkus|pek|packs?|cups?|cawan|gelas|botol|keping|orang|pax|pcs|biji|buah|pinggan|ketul|ekor|kg|liter|litres?)\b/gi;
    const hasCount = quantity.test(clause);
    const amounts = hasCount ? numbers.filter((number) => !new RegExp("^" + quantity.source, "i").test(clause.slice(number.index))) : numbers;
    if (hasCount && (amounts.length !== 1 || !explicitCurrency.test(amounts[0][0]))) return unsupported();
    if (amounts.length > 1) return unsupported();
    const literal = amounts[0];
    let description = clause;
    let amount: string | undefined;
    if (literal) {
      const after = clause.slice(literal.index + literal[0].length).trim();
      // Bare numbers inside prose could be counts rather than MYR.
      if (!after || explicitCurrency.test(literal[0]) || /^(?:je|jer|saja|only)[.!]?$/i.test(after)) {
        amount = parseChatAmount(literal[0]);
        description = `${clause.slice(0, literal.index)} ${after}`;
      }
    }
    description = description.replace(/^(?:(?:aku|saya|i)\s+)?(?:(?:dah|dh|sudah|baru|just|telah)\s+)?(?:beli|bayar|byr|(?<!got )paid|bought|spent|pergi)\b\s*/i, "")
      .replace(/^(?:(?:aku|saya|i)\s+)/i, "").replace(/^\s*(?:untuk|utk|for|on)\s+/i, "")
      .replace(/\s+(?:pada|on|untuk|for)\s*$/i, "").replace(/\s+/g, " ").trim().replace(/^[,.:!\s]+|[,.:!\s]+$/g, "");
    const label = description.replace(quantity, " ").replace(/\bron9[57]\b/gi, "fuel");
    if (!description || description.length > 500 || /\d|\b(?:rm|myr)\b/i.test(label) || !/\p{L}/u.test(label)) return unsupported();
    const expenseVerb = /\b(?:belanja|blanja|beli|bayar|byr|spent|(?<!got )paid|bought)\b/i.test(part);
    const type = !expenseVerb && incomeWords.test(part) ? "INCOME" : "EXPENSE";
    const categoryId = inferCategory(description, type, categories);
    if (!literal && !categoryId && !incomeWords.test(part) && !expenseVerb) return unsupported();
    transactions.push({ description, type, occurredOn, ...(amount ? { amount } : {}), ...(categoryId ? { categoryId } : {}) });
  }
  try { return finishParse(transactions); } catch { return unsupported(); }
}

export function continueClarification(payload: unknown, reply: string, categories: TelegramCategory[], now = new Date()): ParseResult | null {
  const parsed = clarificationSchema.safeParse(payload);
  if (!parsed.success || reply.length > 500 || reply.trimStart().startsWith("/")) return null;
  const state = parsed.data;
  const item = state.transactions[state.index];
  if (state.field === "wallet") return null;
  if (state.field === "amount") {
    const amount = replyAmount(reply);
    if (!amount) return null;
    item.amount = amount;
  } else if (state.field === "date") {
    try { item.occurredOn = resolveTransactionDate(reply.trim().replace(/^(?:pada|on|tarikh|date)\s+/i, ""), now); } catch { return null; }
  } else {
    const choice = reply.trim().replace(/[.!]+$/, "").replace(/^(?:(?:kategori|category|under|guna|use|bawah|letak|masuk|dalam|no\.?)\s+)+/i, "");
    const options = categories.filter(category => category.transactionType === item.type);
    const position = Number(choice) - 1;
    const category = /^\d{1,2}$/.test(choice) && state.choices
      ? options.find(row => row.id === state.choices![position]) : matchCategory(choice, categories, item.type);
    const description = !category && !questionOrRequest.test(choice) && !plannedWrite.test(choice) &&
      !unsupportedWrite.test(choice) && !/\d/.test(choice) && /^(?:it was|itu|yang tu|tu|untuk|for|sebab|actually)\b/i.test(choice);
    const categoryId = category?.id ?? (description ? inferCategory(choice, item.type, categories) : undefined);
    if (!categoryId) return null;
    item.categoryId = categoryId;
  }
  return finishParse(state.transactions);
}

export function clarificationQuestion(payload: Clarification, categories: TelegramCategory[]) {
  const item = payload.transactions[payload.index];
  if (payload.field === "amount") return botText("Berapa amaun untuk “{0}”? Balas contohnya RM12.50. /cancel untuk batal.", item.description);
  if (payload.field === "date") return botText("Tarikh untuk “{0}”? Balas YYYY-MM-DD, hari ini, semalam, kelmarin atau minggu lepas. /cancel untuk batal.", item.description);
  const options = categories.filter((category) => category.transactionType === item.type);
  const names = payload.choices ? payload.choices.map((id, i) => {
    const category = options.find(row => row.id === id);
    return (i + 1) + ". " + (category ? botCategory(category.name, category.id) : botText("Rekod sudah tiada"));
  }) : options.map(row => botCategory(row.name, row.id));
  if (payload.choices && names.length)
    return [botText("Kategori untuk “{0}”? Balas dengan nombor atau nama.", item.description), ...names, "/cancel"].join("\n");
  return botText("Kategori untuk “{0}”? Balas dengan nama kategori atau nama ringkas. Pilihan anda ialah {1}{2}. /cancel untuk batal.", item.description, names.slice(0, 20).join(", ") || botText("tiada kategori tersedia; tambah di web dahulu"), names.length > 20 ? botText(", atau kategori lain daripada senarai web anda") : "");
}
