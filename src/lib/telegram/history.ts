import { botText } from "@/lib/i18n/bot";
import type { Focus } from "@/lib/ai/assistant";
import { matchCategory } from "./categories";
import { followupPeriod } from "./questions";
import { historySchema, type FinanceTopicQuery, type HistoryQuery } from "@/lib/ai/schemas";
import { parseDate, shiftMonth, todayInMalaysia } from "@/lib/finance/dates";
import { monthDates } from "@/lib/finance/ledger-links";
import { resolveTransactionDate, type TelegramCategory } from "./parser";
import { sensitiveInput, unsupportedWrite } from "./text";

const periodPattern = /\b(?:\d{4}-\d{2}(?:-\d{2})?|\d{1,2}\/\d{1,2}\/\d{4}|\d{1,3} (?:hari (?:yang )?lalu|days? ago)|day before yesterday|hari (?:ini|ni)|harini|today|semalam|yesterday|kelmarin|(?:minggu|bulan|tahun) (?:ini|ni|lepas|lalu)|(?:this|last|previous) (?:week|month|year)|last \d{1,3} days|\d{1,3} hari (?:lepas|terakhir))\b/gi;
export function hasHistoryPeriod(text: string) {
  return !text.matchAll(periodPattern).next().done;
}

export function periodsIn(text: string) {
  return [...text.matchAll(periodPattern)].map(match => match[0]);
}

export function unboundNumbers(text: string) {
  // In casual Malay a trailing 2 often marks reduplication ("sape2").
  return /\d/.test(text.replace(periodPattern, " ").replace(/\b[a-z]{2,}2\b/gi, " "));
}

const askDates = () => botText("Pilih satu tempoh, contohnya ‘minggu lepas’ atau ‘2026-11-01 hingga 2026-11-15’.");
type Range = Pick<HistoryQuery, "from" | "to">;

function resolveRange(period: string, today: string): Range {
  if (/\//.test(period) || /(?:lalu|ago|day before yesterday)$/.test(period) && !/^(?:minggu|bulan|tahun)/.test(period)) {
    const date = resolveTransactionDate(period, new Date(today + "T00:00:00Z"));
    return { from: date, to: date };
  }
  const day = parseDate(today);
  const offset = (days: number) => {
    const result = new Date(day);
    result.setUTCDate(day.getUTCDate() + days);
    return result.toISOString().slice(0, 10);
  };
  if (/^\d{4}-\d{2}-\d{2}$/.test(period)) return { from: period, to: period };
  if (/^\d{4}-\d{2}$/.test(period)) return monthDates(period);
  const past = /lepas|lalu|last|previous/.test(period);
  const days = /\d+/.exec(period);
  if (days) {
    const length = Number(days[0]);
    if (length < 1 || length > 366) throw new Error("INVALID_RANGE");
    return { from: offset(1 - length), to: today };
  }
  if (/year|tahun/.test(period)) {
    const year = day.getUTCFullYear() - (past ? 1 : 0);
    return { from: year + "-01-01", to: past ? year + "-12-31" : today };
  }
  if (/week|minggu/.test(period)) {
    const monday = -((day.getUTCDay() + 6) % 7);
    return { from: offset(monday - (past ? 7 : 0)), to: past ? offset(monday - 1) : today };
  }
  if (/month|bulan/.test(period)) return monthDates(shiftMonth(today.slice(0, 7), past ? -1 : 0));
  const date = offset(/semalam|yesterday/.test(period) ? -1 : period === "kelmarin" ? -2 : 0);
  return { from: date, to: date };
}

export function historyRange(text: string, now: Date): Range | null {
  const periods = [...text.toLowerCase().matchAll(periodPattern)];
  try {
    const unmatched = text.replace(periodPattern, " ");
    if (/\b(?:\d{1,2}[/.]\d{1,2}[/.]\d{2,4}|(?:last|next|on) (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:isnin|selasa|rabu|khamis|jumaat|sabtu|ahad) (?:lepas|depan))\b/i.test(unmatched)) return null;
    if (periods.length === 2) {
      const [a, b] = periods;
      const separator = text.slice(a.index + a[0].length, b.index).trim();
      if (!/^(?:hingga|sampai|to|through|–|-)$/i.test(separator) || !periods.every(([value]) => /^(?:\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})$/.test(value))) return null;
      return { from: resolveTransactionDate(a[0], now), to: resolveTransactionDate(b[0], now) };
    }
    if (periods.length > 1 || /\b(?:tomorrow|esok|next|depan|since|sejak|before|after|earlier|versus|compare|banding)\b/i.test(text)) return null;
    return resolveRange(periods[0]?.[0] ?? "this month", todayInMalaysia(now));
  } catch { return null; }
}

export type HistoryRequest = { query: HistoryQuery } | { error: string };

// A total is a projection of the current ledger selection. Recognise only
// complete requests so a merchant, condition or unrelated subject can never
// disappear into a broader sum. Keep year numbers out of transaction parsing.
export function totalRequest(text: string, categories: TelegramCategory[]) {
  const asksTotal = /\b(?:total(?:s|nya)?|jumlah(?:nya)?)\b/i.test(text);
  if (unsupportedWrite.test(text) || !(asksTotal || (hasHistoryPeriod(text) && /\b(?:berapa|how much)\b/i.test(text)))) return;
  const value = text.toLowerCase().replace(/[?!.,？]+$/, "").trim();
  const year = /\b(?:(?:tahun|year) )?(20\d{2}|2100)\b(?![-/])/.exec(value);
  const fixed = !hasHistoryPeriod(value) && year ? year : null;
  const subject = (fixed ? value.replace(fixed[0], " ") : value.replace(periodPattern, " "))
    .replace(/\b(?:total(?:s|nya)?|jumlah(?:nya)?|untuk|for|of|in|pada|sepanjang|berapa|how much|what is|what's|the|my|saya|aku|semua|overall|altogether|keseluruhan|pula|instead|yang|tadi|je|only|sekarang|hingga|sampai|to|through)\b/g, " ")
    .replace(/\s+/g, " ").trim();
  if (!asksTotal && subject) return;
  const metric = /^(belanja|perbelanjaan|spending|expenses?|income|pendapatan|bersih|net)(?: |$)/.exec(subject);
  const name = subject.slice(metric?.[0].length ?? 0);
  const direction = !metric ? undefined : /^(?:income|pendapatan)$/.test(metric[1]) ? "INCOME" as const
    : /^(?:net|bersih)$/.test(metric[1]) ? "NET" as const : "EXPENSE" as const;
  const category = name && (direction !== "INCOME" && matchCategory(name, categories, "EXPENSE") ||
    direction !== "EXPENSE" && matchCategory(name, categories, "INCOME"));
  if (name && (!category || direction === "NET")) return;
  return {
    direction: direction ?? (category ? category.transactionType : undefined),
    categoryName: category ? category.name : undefined,
    year: fixed?.[1], reset: /\b(?:semua|overall|altogether|keseluruhan)\b/.test(value),
  };
}

export function ledgerTotal(request: NonNullable<ReturnType<typeof totalRequest>>, text: string,
  topic: HistoryQuery | FinanceTopicQuery | null, scope: { walletId?: string; tag?: string }, now: Date): HistoryRequest {
  const followup = !request.direction || /\b(?:pula|instead|tadi|je|only)\b/i.test(text);
  const previous = !request.reset && followup ? topic : null;
  const prior = previous ? topicHistory(previous, now) : null;
  const range = request.year ? { from: request.year + "-01-01", to: request.year + "-12-31" }
    : hasHistoryPeriod(text) || !prior ? historyRange(text, now) : prior;
  if (!range) return { error: askDates() };
  const type = request.direction === "NET" ? undefined : request.direction ?? prior?.type;
  const reuse = !request.direction && !request.categoryName;
  const keyword = reuse ? prior?.keyword : undefined;
  const categoryName = request.categoryName ?? (reuse ? prior?.categoryName : undefined);
  const parsed = historySchema.safeParse({
    operation: "search_records", order: "LATEST", from: range.from, to: range.to,
    type, categoryName, keyword, view: !type && !keyword && !categoryName ? "NET" : undefined,
    walletId: scope.walletId ?? prior?.walletId ?? (previous?.operation === "account_view" ? previous.walletId : undefined),
    tag: scope.tag ?? prior?.tag,
  });
  return parsed.success ? { query: parsed.data } : { error: askDates() };
}

// A follow-up must cover the same records as the original answer. In
// particular, analysis and trends stop at today, unlike full month reports.
export function topicHistory(topic: HistoryQuery | FinanceTopicQuery, now: Date): HistoryQuery | null {
  if (topic.operation === "search_records") return topic;
  if (topic.operation === "account_view") return null;
  const primary = topic.operation === "assistant_review" ? topic.tools[0] : null;
  if (topic.operation === "purchase_check" || topic.operation === "top_categories" ||
      (topic.operation === "budget_status" && !topic.categoryName) ||
      (primary && primary !== "summary" && primary !== "trend")) return null;
  const range = historyRange(topic.period.replace("_", " "), now);
  if (!range) return null;
  const analysis = topic.operation === "analyze_for_period" || primary === "summary";
  const months = topic.operation === "spending_trend" ? topic.months : primary === "trend" ? 3 : 0;
  if (analysis || months) {
    const today = todayInMalaysia(now);
    if (range.from > today) return null;
    if (range.to > today) range.to = today;
    if (months) {
      const start = shiftMonth(range.from.slice(0, 7), 1 - months);
      range.from = start < "2000-01" ? "2000-01-01" : start + "-01";
    }
  }
  return {
    operation: "search_records", ...range, order: "LATEST",
    type: topic.operation === "total_for_period" ? topic.type : "EXPENSE",
    ...(topic.operation === "net_for_period" || analysis ||
      (topic.operation === "report_for_period" && topic.view === "FULL") ? { view: "NET", type: undefined } : {}),
    ...("categoryName" in topic && topic.categoryName ? { categoryName: topic.categoryName } : {}),
  };
}

export function revisit(topic: HistoryQuery | FinanceTopicQuery | null, focus: Focus, now: Date): HistoryQuery | null {
  const base = topic && topicHistory(topic, now);
  if (!base) return null;
  if (focus === "reduce" && base.type === "INCOME") return null;
  if (focus === "simple") return base;
  return { ...base, view: undefined, order: "LARGEST",
    type: focus === "reduce" || (base.view === "NET" && focus === "why") ? "EXPENSE" : base.type };
}

export function categoryHistory(topic: HistoryQuery | FinanceTopicQuery | null, categoryName: string, now: Date): HistoryQuery | null {
  if (!topic || !["search_records", "spending_trend", "analyze_for_period", "assistant_review"].includes(topic.operation)) return null;
  const base = topicHistory(topic, now);
  if (!base || base.type === "INCOME") return null;
  const { from, to, order, walletId, tag } = base;
  return { operation: "search_records", from, to, order, type: "EXPENSE", categoryName, walletId, tag };
}

export function historyFollowup(text: string, now: Date) {
  const value = text.toLowerCase().trim().replace(/[?!.,？]+$/, "");
  const order = /^(?:yang |the )?(?:paling mahal|terbesar|tertinggi|most expensive|biggest|largest)(?: one)?$/.test(value) ? "LARGEST"
    : /^(?:yang |the )?(?:paling murah|terkecil|terendah|cheapest|smallest)(?: one)?$/.test(value) ? "SMALLEST"
    : /^(?:(?:yang |the )?(?:terkini|latest|recent)(?: one)?|(?:show|list)(?: me)? (?:them|those|details|the details|the transactions|those transactions|all of them)|details|butiran|show me more|yang mana|detailnya|(?:tunjuk(?:kan)?|senarai(?:kan)?) (?:semua |saya )?(?:transaksi|rekod|butiran)(?:nya| tu| itu| tadi)?)$/.test(value) ? "LATEST" : undefined;
  if (order) return { order } as const;
  const period = followupPeriod(value);
  if (!new RegExp("^" + periodPattern.source + "$", "i").test(period)) return null;
  const range = historyRange(period, now);
  return range && { range, monthly: /month|bulan|^\d{4}-\d{2}$/.test(period) };
}

export function continueHistory(topic: HistoryQuery | FinanceTopicQuery, next: NonNullable<ReturnType<typeof historyFollowup>>, now: Date): HistoryRequest | null {
  if (topic.operation !== "search_records" && next.monthly) return null;
  const base = topicHistory(topic, now);
  if (!base) return null;
  const parsed = historySchema.safeParse({ ...base, ...(next.order ? { order: next.order, view: undefined } : next.range) });
  return parsed.success ? { query: parsed.data } : { error: askDates() };
}

export function parseHistory(text: string, categories: TelegramCategory[], now: Date): HistoryRequest | null {
  if (text.length > 500 || unsupportedWrite.test(text) || /\b(?:bajet|budget|bills?|bil|ansuran|trend|analisis|report|laporan|kenapa|why|mampu|afford|kalau|should|would|could i spend|can i spend|boleh saya belanja)\b/i.test(text)) return null;
  let words = text.replace(periodPattern, " ").replace(/[?？!.]+$/, "").replace(/\s+/g, " ").trim();
  if (sensitiveInput.test(words)) return null;
  const hasDate = hasHistoryPeriod(text);
  if (hasDate && !/\d/.test(words) && !/\b(?:bulan|month|\d{4}-\d{2}(?!-))\b/i.test(text) &&
      /^(?:belanja|perbelanjaan|expenses?|spend(?:ing)?|income|pendapatan|transaksi|transactions?|rekod|records?)(?: (?:saya|aku))?$/i.test(words))
    words = "jumlah " + words;
  if (/\bberapa\b/i.test(words) && !/^berapa\b/i.test(words)) words = "berapa " + words.replace(/\bberapa\b/i, "").trim();
  const short = /^(?:how much (?:on |for )?|berapa (?:untuk )?)(.+)$/i.exec(words)?.[1];
  const shortCategory = short && (matchCategory(short, categories, "EXPENSE") ?? matchCategory(short, categories, "INCOME"));
  if (shortCategory) words = (shortCategory.transactionType === "INCOME" ? "berapa pendapatan " : "berapa belanja ") + short;
  const read = /^(?:cari(?:kan)?|find|search|senarai(?:kan)?|tunjuk(?:kan)?|list|show|semak|check)\b/i.test(words);
  const question = /^(?:berapa(?:kah)?|apa|what|how|which|bila|when|total|jumlah|purata|average|top)\b/i.test(words) || /[?？]$/.test(text);
  if (hasDate && (read || question || /^(?:baki|bersih|balance|net)\b/i.test(words)) &&
      /\b(?:baki|bersih|balance|net)\b/i.test(words) &&
      !/\b(?:bulan|month|\d{4}-\d{2}(?!-))\b/i.test(text)) {
    const range = historyRange(text, now);
    if (!range) return { error: askDates() };
    const parsed = historySchema.safeParse({ operation: "search_records", view: "NET", order: "LATEST", ...range });
    return parsed.success ? { query: parsed.data } : { error: askDates() };
  }
  if (!read && !question) return null;
  const records = /\b(?:transaksi|transactions?|rekod|records?|catatan|entries|purchases?)\b/i.test(words);
  const expense = /\b(?:belanja|berbelanja|perbelanjaan|spend|spent|spending|expenses?|bayar|paid|beli|bought|purchases?|habis)\b/i.test(words);
  const income = /\b(?:income|pendapatan|earned|earn|masuk|received|dapat|terima|salary|gaji)\b/i.test(words);
  const order = /\b(?:tertinggi|terbesar|paling mahal|largest|biggest|most expensive|highest)\b/i.test(words) ? "LARGEST"
    : /\b(?:terendah|terkecil|paling murah|smallest|cheapest|lowest)\b/i.test(words) ? "SMALLEST" : "LATEST";
  if (!records && !expense && !income && !/^(?:cari|find|search)\b/i.test(words)) return null;
  if (/\b(?:top|categories|pecahan|ranking|cadangan|recent|latest|terkini|jimat|savings)\b/i.test(words) && !hasDate) return null;
  const simpleMonth = !hasDate || /\b(?:bulan|month|\d{4}-\d\d(?!-))\b/i.test(text);
  if (/\b(?:dan|and|atau|or|vs)\b/i.test(words) || (income && expense)) return null;
  const subject = words.replace(/\b(?:duit|wang|money|cash|ringgit|punya|sekarang|sudah|telah|pernah|lagi|habis|dapat|terima|berbelanja|sebenarnya|really|actually|exactly|je|saja|please|pula|pulak|boleh|can|you|could|myself|during|pada|sepanjang)\b/gi, " ").replace(/\b(?:cari(?:kan)?|find|search|senarai(?:kan)?|tunjuk(?:kan)?|list|show|me|my|for|semak|check|berapa(?:kah)?|apa|what|was|is|how|many|times|which|much|did|have|i|bila|when|jumlah|purata|average|total|kali|aku|saya|dah|telah|yang|semua|all|the|transaksi|transactions?|rekod|records?|catatan|entries|belanja|perbelanjaan|spend|spent|spending|expenses?|bayar|paid|beli|bought|purchases?|income|pendapatan|earned|earn|masuk|received|tertinggi|terbesar|paling mahal|largest|biggest|most expensive|highest|terendah|terkecil|paling murah|smallest|cheapest|lowest|recent|latest|terkini|untuk|kat|di|dekat|on|at|in|from|dari|hingga|sampai|through|to|kategori|category)\b/gi, " ")
    .replace(/\s+/g, " ").trim();
  if (/\d/.test(subject) || subject.length > 80) {
    if (/\b(?:\d{1,2}[/.]\d{1,2}[/.]\d{2,4})\b/.test(subject)) return { error: askDates() };
    return null;
  }
  // Leave conversational questions with an unclear subject for the consented interpreter.
  if (!read && subject && !/^(?:apa|berapa(?:kah)?|how|which|what|bila|when|total|jumlah|purata|average)\b/i.test(words)) return null;
  if (/\b(?:vs|versus|banding|compare|lebih|kurang|above|below|over|under|than|between|more|less|since|sejak)\b/i.test(subject)) return null;
  const category = subject && matchCategory(subject, categories, income ? "INCOME" : "EXPENSE");
  if (simpleMonth && !records && !read && order === "LATEST" && (!subject || (category && !income)) && !/\b(?:kali|times|many|purata|average)\b/i.test(words)) return null;
  if (/\b(?:kategori|category)\b/i.test(words) && !category) return null;
  const range = historyRange(text, now);
  if (!range) return { error: askDates() };
  const parsed = historySchema.safeParse({ operation: "search_records", ...range, order,
    type: income ? "INCOME" : expense || category ? "EXPENSE" : undefined,
    ...(category ? { categoryName: category.name } : subject ? { keyword: subject } : {}),
  });
  return parsed.success ? { query: parsed.data } : { error: askDates() };
}
