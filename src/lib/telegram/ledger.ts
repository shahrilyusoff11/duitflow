import { botText } from "@/lib/i18n/bot";
import { historySchema, type FinanceQuery, type FinanceTopicQuery, type HistoryQuery } from "@/lib/ai/schemas";
import type { LedgerIntent } from "@/lib/ai/chat";
import type { Focus } from "@/lib/ai/assistant";
import { shiftMonth, todayInMalaysia } from "@/lib/finance/dates";
import { monthDates } from "@/lib/finance/ledger-links";
import { categoriesIn, matchCategory } from "./categories";
import type { Mention } from "./entities";
import { historyRange, periodsIn, topicHistory, unboundNumbers } from "./history";
import type { TelegramCategory } from "./parser";

type Topic = HistoryQuery | FinanceTopicQuery | null;
type Range = Pick<HistoryQuery, "from" | "to">;
export type LedgerRead = { query: HistoryQuery; focus?: Focus; compare?: Range } | { error: string };

const comparison = /\b(?:banding(?:kan)?|compare(?:d)?|comparison|versus|vs|beza|difference|berbanding)\b/i;
const income = /\b(?:earn(?:ed|ings)?|income|gaji|masuk|pendapatan|received|salary)\b/i;
const expense = /\b(?:belanja|perbelanjaan|spen[dt]|spending|expenses?|keluar|habis|beli|paid|bayar)\b/i;
const carry = /\b(?:instead|pula|pulak|plak|same|sama|what about|how about|yang (?:tu|itu|tadi)|only|sahaja|je)\b/i;
export function isComparison(text: string) {
  return comparison.test(text) || periodsIn(text).length === 2 && /\b(?:dan|and)\b/i.test(text);
}

export function localLedger(text: string, topic: Topic, mention: Mention): LedgerIntent {
  const inherit = !!topic && (carry.test(text) || !text.trim() || isComparison(text) && periodsIn(text).length <= 1);
  return { intent: "ledger", inherit,
    metric: /\b(?:net|bersih)\b/i.test(text) ? "net" : income.test(text) ? "income" : expense.test(text) ? "expense" : inherit ? "same"
      : /\b(?:transaksi|transactions?|activity|rekod|entries|records?)\b/i.test(text) ? "activity"
      : mention.tag && !mention.account ? "activity" : "expense",
    display: isComparison(text) ? "compare" : /\b(?:largest|biggest|terbesar|paling mahal)\b/i.test(text) ? "largest"
      : /\b(?:smallest|cheapest|terkecil|paling murah)\b/i.test(text) ? "smallest"
      : /\b(?:show|list|tunjuk|senarai|transaksi|transactions?|records?|details|kali|purata|average)\b/i.test(text) ? "details" : "total" };
}

// The same request can arrive as a monthly query, history lookup or
// ledger plan. Keep the semantic filter when adding a private scope.
export function scopedPlan(text: string, topic: Topic, mention: Mention, selected?: LedgerIntent | FinanceQuery | HistoryQuery): LedgerIntent {
  const local = localLedger(text, topic, mention);
  if (!selected) return local;
  if ("intent" in selected) {
    // An explicit "instead" is a modification even if the model omitted
    // inheritance. A period-only reply must not reset a wallet or tag.
    return { ...selected, inherit: selected.inherit || local.inherit };
  }
  switch (selected.operation) {
    case "spend_by_category": return { ...local, metric: "expense", categoryName: selected.categoryName };
    case "total_for_period": return { ...local, metric: selected.type === "INCOME" ? "income" : "expense" };
    case "net_for_period": return { ...local, metric: "net" };
    case "search_records": return { ...local, keyword: selected.keyword, categoryName: selected.categoryName,
      display: selected.order === "LARGEST" ? "largest" : selected.order === "SMALLEST" ? "smallest" : "details",
      metric: selected.type === "INCOME" ? "income" : selected.type === "EXPENSE" ? "expense" : local.metric };
    default: return local;
  }
}

function comparisonRanges(periods: string[], now: Date, base?: Range | null) {
  if (periods.length > 2) return;
  const current = todayInMalaysia(now).slice(0, 7);
  const ranges = periods.map(value => historyRange(value, now));
  if (ranges.some(range => !range)) return;
  if (ranges.length < 2) {
    const primary = base ?? monthDates(current);
    if (!ranges.length || ranges[0]?.from !== primary.from) ranges.push(primary);
    if (ranges.length === 1) {
      const first = ranges[0]!;
      const month = first.from.slice(0, 7);
      if (!first.from.endsWith("-01") || first.to !== monthDates(month).to || month === "2000-01") return;
      ranges.push(monthDates(shiftMonth(month, -1)));
    }
  }
  const [earlier, later] = ranges.sort((a, b) => a!.from.localeCompare(b!.from));
  return earlier && later && earlier.to < later.from ? { compare: earlier, range: later } : undefined;
}

// Reduce a semantic request to a single verified filter. An inherited
// dimension can be changed independently, but cannot create an account ID,
// a date, a price or a name that wasn't present in this turn or its topic.
export function resolveLedger(plan: LedgerIntent, text: string, mention: Mention, categories: TelegramCategory[],
  topic: Topic, now: Date, explicit?: HistoryQuery): LedgerRead {
  const inheritedWallet = plan.inherit && topic?.operation === "account_view" ? topic.walletId : undefined;
  const base = plan.inherit && topic ? topicHistory(topic, now) : null;
  const dates = { error: botText("Pilih tempoh untuk perbandingan ini.") };
  const clarify = { error: botText("Saya boleh semak ikut tempoh, kategori, dompet atau tag projek. Yang mana satu?") };
  if (unboundNumbers(text) || /\b(?:before|after|since|sejak|esok|tomorrow|depan|next|above|below|lebih dari|kurang dari)\b/i.test(text)) return clarify;
  if (plan.inherit && !base && !mention.account && !mention.tag && plan.metric === "same") return clarify;
  const periods = periodsIn(text);
  const compare = plan.display === "compare" || isComparison(text);
  const pair = compare ? comparisonRanges(periods, now, base) : undefined;
  if (compare && !pair) return dates;
  const range = pair?.range ?? (base && !periods.length ? base : historyRange(text, now));
  if (!range) return dates;
  const direction = income.test(text) !== expense.test(text) ? income.test(text) ? "INCOME" : "EXPENSE" : undefined;
  let type = explicit?.type ?? direction ?? (plan.metric === "same" ? base?.type : plan.metric === "expense" ? "EXPENSE" : plan.metric === "income" ? "INCOME" : undefined);
  const named = categoriesIn(text, categories, type ?? "EXPENSE");
  const specified = explicit?.categoryName ?? (named.length === 1 ? named[0].name : plan.categoryName);
  const category = specified && matchCategory(specified, categories, type ?? "EXPENSE");
  if (named.length > 1 || specified && !category) return { error: botText("Sebut satu kategori atau kata kunci untuk saya semak.") };
  const keyword = explicit?.keyword ?? plan.keyword;
  if (keyword && category && !explicit?.keyword) return clarify;
  const sameType = !type || base?.type === type;
  const categoryName = keyword ? undefined : category ? category.name : sameType ? base?.categoryName : undefined;
  if (categoryName && !type) type = "EXPENSE";
  const net = explicit?.view === "NET" || plan.metric === "net" || (plan.metric === "same" && base?.view === "NET");
  if (net && (type || categoryName || keyword) || compare && !type) return clarify;
  const focus = plan.display === "total" ? "simple" : undefined;
  const parsed = historySchema.safeParse({
    operation: "search_records", from: range.from, to: range.to, type, categoryName,
    keyword: keyword ?? (!categoryName && !net ? base?.keyword : undefined),
    walletId: mention.account?.id ?? base?.walletId ?? inheritedWallet, tag: mention.tag ?? base?.tag,
    view: net ? "NET" : undefined,
    order: plan.display === "smallest" ? "SMALLEST" : plan.display === "largest" ? "LARGEST" : explicit?.order ?? "LATEST",
  });
  return parsed.success ? { query: parsed.data, focus, compare: pair?.compare } : clarify;
}
