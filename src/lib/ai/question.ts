import { financeQuerySchema, type FinanceQuery, type FinanceTopicQuery } from "./schemas";
import { expenseCategoriesIn, matchCategory } from "@/lib/telegram/categories";
import { followupPeriod } from "@/lib/telegram/questions";
import type { TelegramCategory } from "@/lib/telegram/parser";
import { explicitChatAmount, parseChatAmount } from "@/lib/telegram/text";

function normalize(text: string) {
  return text.toLocaleLowerCase("ms-MY").normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const totalWords = /^(?:how|much|did|do|i|have|my|the|is|what|total|for|in|on|spent|spend|spending|expenses?|income|earn|earned|berapa|aku|saya|dah|telah|punya|ni|ini|belanja|perbelanjaan|semua|banyak|jumlah|ringgit|rm|wang|cash|sekarang|sudah|guna|pakai|utk|untuk|yang|keluar|berbelanja|money|myself|to|was|were|far|so|can|you|please|duit|habis|pendapatan|dapat|terima|masuk|sebenarnya|kan|lah|weh|boleh|check|cek|semak)$/;
const reportWords = /^(?:report|laporan|ringkasan|spending|expenses?|belanja|perbelanjaan|kewangan|ringkas|terperinci|bulanan|bagi|beri|berikan|boleh|tolong|tunjuk|tunjukkan|semak|nak|aku|ku|saya|punya|my|me|the|show|give|please|for|in|monthly|of|summary|pecahan|categories|and|income|dan|pendapatan|financial|full|breakdown|ikut|mengikut|kategori|by|category|semua|je|saja|sahaja)$/;
const spending = /\b(?:spent|spend|spending|expenses?|belanja|berbelanja|perbelanjaan|habis)\b/;
const periodPattern = /\b(?:\d{4}-\d{2}(?:-\d{2})?|this month|bulan ini|bulan ni|last month|bulan lepas|bulan lalu)\b/g;
const monthCounts: Record<string, number> = { dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, two: 2, three: 3, four: 4, five: 5, six: 6 };

function relativePeriod(text?: string) {
  if (!text || /^(?:this month|bulan ini|bulan ni)$/.test(text)) return "this_month";
  return /^(?:last month|bulan lepas|bulan lalu)$/.test(text) ? "last_month" : text;
}

function validatedQuery(input: unknown) {
  const result = financeQuerySchema.safeParse(input);
  return result.success ? result.data : null;
}

function parseAnalysisQuestion(subject: string, period: string, categories: TelegramCategory[]): FinanceQuery | null {
  if (/^(?:boleh\b|mampu\b|patut\b|kalau\b|can i\b|should i\b|what if\b)/.test(subject) &&
    /\b(?:belanja|beli|bayar|spend|buy|pay)\b/.test(subject)) {
    const categoriesMatched = expenseCategoriesIn(subject, categories);
    const amount = explicitChatAmount(subject);
    return validatedQuery({ operation: "purchase_check", period, amount, categoryName: categoriesMatched.length === 1 ? categoriesMatched[0].name : undefined });
  }
  if (/\btrend\b/.test(subject)) {
    const length = /\b(\d+|dua|tiga|empat|lima|enam|two|three|four|five|six)\s+(?:bulan|months?)\b/.exec(subject)?.[1];
    if (!length && /\d/.test(subject)) return null;
    const months = length ? (Object.hasOwn(monthCounts, length) ? monthCounts[length] : Number(length)) : 3;
    return validatedQuery({ operation: "spending_trend", period, months });
  }
  const savings = /\b(?:jimat|berjimat|cut back|save money|kurangkan|reduce)\b/.test(subject);
  const finance = /\b(?:kewangan|duit|belanja|berbelanja|perbelanjaan|bajet|finances?|spending|expenses?|budget)\b/.test(subject);
  if ((savings && /\b(?:cara|macam mana|bagaimana|mana|nak|boleh|apa|how|where|can|tips)\b/.test(subject)) ||
    (finance && /\b(?:cadangan|cadang(?:kan)?|suggest(?:ions?)?|tips)\b/.test(subject))) {
    return validatedQuery({ operation: "analyze_for_period", period, focus: "SAVINGS" });
  }
  const explicitAnalysis = /\b(?:analisis|analisa|analyse|analyze|review|apa pendapat)\b/.test(subject);
  const generalQuestion = /\b(?:macam mana|bagaimana|how am i doing|how are)\b/.test(subject) &&
    !/\b(?:bajet|budget)\b/.test(subject) && expenseCategoriesIn(subject, categories).length === 0;
  if (finance && (explicitAnalysis || generalQuestion)) {
    return validatedQuery({ operation: "analyze_for_period", period, focus: "OVERVIEW" });
  }
  return null;
}

export type FinanceFollowup = { kind: "PERIOD"; period: string } | { kind: "AMOUNT"; amount: string } | { kind: "SAVINGS" };

export function parseFinanceFollowup(text: string): FinanceFollowup | null {
  const reply = text.toLowerCase().trim().replace(/[.?!？]+$/, "").trim();
  if (/^(?:(?:jadi|so)\s+)?(?:apa|ada|bagi|beri)\s+(?:cadangan|tips)(?:\s+(?:pula|pulak|lagi|untuk saya|untuk aku))?$/.test(reply)) {
    return { kind: "SAVINGS" };
  }
  const month = /^(bulan (?:ni|ini|lepas|lalu)|this month|last month|\d{4}-\d{2})$/.exec(followupPeriod(reply));
  if (month) return { kind: "PERIOD", period: relativePeriod(month[1]) };
  const amountReply = /^(?:kalau|what about|what if)\s+(.+?)(?:\s+(?:pula|pulak|instead))?$/.exec(reply) ??
    /^(.+?)\s+(?:pula|pulak|instead)$/.exec(reply);
  const amount = amountReply && parseChatAmount(amountReply[1]);
  return amount ? { kind: "AMOUNT", amount } : null;
}

export function continueFinanceTopic(topic: FinanceTopicQuery, followup: FinanceFollowup): FinanceQuery | null {
  if (topic.operation === "account_view") return null;
  if (followup.kind === "SAVINGS") return { operation: "analyze_for_period", period: topic.period, focus: "SAVINGS" };
  if (topic.operation === "assistant_review") {
    if (followup.kind !== "PERIOD") return null;
    const period = followup.period;
    if (topic.tools[0] === "budgets") return validatedQuery({ operation: "budget_status", period });
    if (topic.tools[0] === "trend") return validatedQuery({ operation: "spending_trend", months: 3, period });
    return validatedQuery({ operation: "analyze_for_period", period, focus: "OVERVIEW" });
  }
  if (followup.kind === "AMOUNT") {
    return topic.operation === "purchase_check" ? validatedQuery({ ...topic, amount: followup.amount }) : null;
  }
  return validatedQuery(topic.operation === "purchase_check"
    ? { operation: "budget_status", period: followup.period, categoryName: topic.categoryName }
    : { ...topic, period: followup.period });
}

export function parseFinanceQuestion(text: string, categories: TelegramCategory[]): FinanceQuery | null {
  if (text.length > 4000) return null;
  const question = text.toLocaleLowerCase("ms-MY").trim().replace(/\b(?:perbelanjaan|perbenjaan)(?:ku)?\b/g, "perbelanjaan");
  if (/\b(ignore|abaikan|instructions|arahan|someone else|orang lain|vs|versus|compare|banding|next month|bulan depan|this week|last week|minggu|tahun|year|today|hari (?:ini|ni)|harini|yesterday|semalam|kelmarin|esok)\b/.test(question)) return null;
  const periods = [...question.matchAll(periodPattern)];
  if (periods.length > 1) return null;
  const periodText = periods[0]?.[0];
  const period = relativePeriod(periodText);
  const subject = (periodText ? question.replace(periodText, " ") : question).trim();
  const analysis = parseAnalysisQuestion(subject, period, categories);
  if (analysis) return analysis;
  const normalizedSubject = normalize(subject);
  // Short, unpunctuated questions are common on Telegram. Match the
  // whole subject before defaulting a monthly total or a category.
  if (/^(?:where (?:did|does) (?:all )?my money go|where (?:has )?my money (?:went|gone)|(?:kat |dekat )?mana (?:semua )?duit (?:aku|saya) (?:pergi|habis|bocor)|duit (?:aku|saya) (?:habis|pergi|bocor) (?:kat |dekat )?mana|kategori (?:apa |mana |yang )*(?:paling banyak|tertinggi)(?: (?:aku |saya )?(?:spend|belanja|makan duit))?|what (?:did|do) i spend (?:the )?most on)$/.test(normalizedSubject))
    return validatedQuery({ operation: "top_categories", period, limit: 5 });
  if (/^(?:(?:my|check|semak|tunjuk|show|show my) )?(?:baki|bersih|net|balance)(?: aku| saya| sekarang)?$/.test(normalizedSubject))
    return validatedQuery({ operation: "net_for_period", period });
  const shortBudget = /^(?:(?:my|check|semak|status|baki|show my) )?(?:bajet|budget)s?(?: (.+))?$/.exec(normalizedSubject);
  if (shortBudget && !/\d/.test(normalizedSubject)) {
    const target = shortBudget[1]?.replace(/^(?:for|untuk) /, "").replace(/^(?:aku|saya|sekarang)$/, "");
    const category = target && matchCategory(target, categories, "EXPENSE");
    if (!target || category) return validatedQuery({ operation: "budget_status", period, ...(category ? { categoryName: category.name } : {}) });
  }
  const shortTotal = /^(?:total |jumlah )?(?:my )?(belanja|spend|spending|expenses?|perbelanjaan|income|pendapatan)(?: (.+))?$/.exec(normalizedSubject);
  if (shortTotal && (periodText || /^(?:total|jumlah|my) /.test(normalizedSubject))) {
    const income = /^(?:income|pendapatan)$/.test(shortTotal[1]);
    const target = shortTotal[2]?.replace(/^(?:for|on|untuk) /, "").replace(/^(?:aku|saya)$/, "");
    if (!target) return validatedQuery({ operation: "total_for_period", period, type: income ? "INCOME" : "EXPENSE" });
    const category = !income && matchCategory(target, categories, "EXPENSE");
    if (category) return validatedQuery({ operation: "spend_by_category", period, categoryName: category.name });
  }
  const shorthand = /^(?:how much (?:on |for )?|berapa (?:untuk )?)(.+)$/.exec(normalizedSubject)?.[1]
    ?? /^(.+?) (?:berapa|habis berapa)$/.exec(normalizedSubject)?.[1];
  const category = shorthand && matchCategory(shorthand, categories, "EXPENSE");
  if (category) return validatedQuery({ operation: "spend_by_category", period, categoryName: category.name });
  if (/\b(?:report|laporan|ringkasan|summary|breakdown|pecahan)\b/.test(normalizedSubject) && normalizedSubject.split(" ").every((word) => reportWords.test(word))) {
    const result = financeQuerySchema.safeParse({ operation: "report_for_period", period, view: spending.test(normalizedSubject) && !/\b(?:income|pendapatan)\b/.test(normalizedSubject) ? "EXPENSE" : "FULL" });
    return result.success ? result.data : null;
  }
  if (!/[?？]$/.test(question) && !/\bberapa\b/.test(question) && !/^(how much|what is|what's|show|list|status|top|apakah|tunjuk|senarai|jumlah|total|check|semak|baki|remaining|budget|bajet)\b/.test(subject)) return null;
  const candidates = [
    /\b(?:recent|latest|terkini|terbaharu)\b/.test(subject) && /\b(?:transactions?|transaksi)\b/.test(subject) ? "recent_transactions" : null,
    /\b(?:top|tertinggi)\b/.test(subject) && /\b(?:categories|kategori)\b/.test(subject) ? "top_categories" : null,
    /\b(?:budget|bajet)\b/.test(subject) ? "budget_status" : null,
    /\b(?:net|balance|baki|bersih)\b/.test(subject) && !/\b(?:budget|bajet)\b/.test(subject) ? "net_for_period" : null,
    spending.test(subject) && !/\b(?:top|tertinggi|budget|bajet)\b/.test(subject) ? "spend_by_category" : null,
    /\b(?:income|earn|earned|pendapatan|dapat|terima|masuk)\b/.test(subject) ? "income_total" : null,
  ].filter(Boolean);
  if (candidates.length !== 1) return null;
  const [operation] = candidates;
  const counts = [...subject.matchAll(/\b\d+\b/g)];
  const matches = expenseCategoriesIn(subject, categories);
  let input: unknown;
  if (operation === "recent_transactions" || operation === "top_categories") {
    if (counts.length > 1 || (operation === "recent_transactions" && periodText)) return null;
    const limit = counts.length ? Number(counts[0][0]) : 5;
    input = operation === "recent_transactions" ? { operation, limit } : { operation, period, limit };
  } else {
    if (counts.length) return null;
    if (operation === "net_for_period") {
      if (matches.length > 1) return null;
      input = matches.length ? { operation: "budget_status", period, categoryName: matches[0].name } : { operation, period };
    }
    else if (operation === "income_total" || (operation === "spend_by_category" && !matches.length)) {
      if (!normalize(subject).split(" ").every((word) => totalWords.test(word))) return null;
      input = { operation: "total_for_period", period, type: operation === "income_total" ? "INCOME" : "EXPENSE" };
    }
    else {
      if (matches.length > 1) return null;
      if (!matches.length && normalize(subject).split(" ").some((word) =>
        !/^(?:what|s|is|my|show|me|the|budget|status|how|much|left|remaining|bajet|berapa|baki|untuk|saya|aku|tunjuk|semua|tinggal|lagi|dah|ada|check|semak|of|do|i|have|in|on|for|sekarang)$/.test(word))) return null;
      input = { operation, period, ...(matches[0] ? { categoryName: matches[0].name } : {}) };
    }
  }
  return validatedQuery(input);
}
