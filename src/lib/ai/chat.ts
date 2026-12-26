import { shiftMonth, todayInMalaysia } from "@/lib/finance/dates";
import { expenseCategoriesIn, matchCategory } from "@/lib/telegram/categories";
import { monthSchema } from "@/lib/finance/validation";
import { type BillIntent, resolveBillDate } from "@/lib/telegram/bills";
import type { ParseResult, TelegramCategory } from "@/lib/telegram/parser";
import { explicitChatAmount, parseChatAmount, plannedWrite } from "@/lib/telegram/text";
import type { PartialTransaction } from "@/lib/telegram/schemas";
import { genericCategoryNames, type prepareAiInput } from "./input";
import { interpretAiTransactions } from "./interpret";
import type { FinanceFollowup } from "./question";
import { aiChatSchema, financeQuerySchema, historySchema, MAX_AI_OUTPUT_BYTES, type AccountTool, type DetailOffer, type FinanceQuery, type HistoryQuery } from "./schemas";
import type { z } from "zod";
import { historyRange, periodsIn, unboundNumbers } from "@/lib/telegram/history";
import { currentReviewPeriod, normalizeQuestion } from "@/lib/telegram/questions";

type Input = NonNullable<ReturnType<typeof prepareAiInput>>;
type Read = z.infer<typeof aiChatSchema>;
export type LedgerIntent = Omit<Extract<Read, { intent: "ledger" }>, "categoryName" | "inherit"> & { categoryName?: string; inherit: boolean };
export type ChatIntent =
  | { kind: "BUDGET"; categoryId: string; amount: string; month: string }
  | { kind: "ACCOUNT"; tools: AccountTool[] }
  | { kind: "LEDGER"; request: LedgerIntent }
  | { kind: "HISTORY"; query: HistoryQuery }
  | { kind: "FINANCE"; query: FinanceQuery; offer?: DetailOffer }
  | { kind: "FOLLOWUP"; followup: FinanceFollowup }
  | { kind: "BILL"; bill: BillIntent }
  | { kind: "TRANSACTIONS"; result: ParseResult }
  | { kind: "SPENDING_CHANGE" }
  | { kind: "CLARIFY"; field?: Extract<Read, { intent: "clarify" }>["field"] };

function referenced(input: Input, key: string, ...kinds: string[]) {
  const value = input.references.get(key);
  if (!value || !kinds.includes(value.kind)) throw new Error("UNBOUND_AI_REFERENCE");
  return value.text;
}

function fromMonth(value: string) {
  if (/^(?:this month|(?:bulan|bln) (?:ini|ni))$/i.test(value)) return "this_month";
  if (/^(?:(?:last|previous|prior) month|(?:bulan|bln) (?:lepas|lps|lalu|sebelumnya))$/i.test(value)) return "last_month";
  return monthSchema.parse(value);
}

function monthFor(input: Input, key: string | undefined, text: string) {
  const months = [...input.references.values()].filter((slot) => slot.kind === "MONTH");
  if (months.length > 1 || /(?:\[DATE_|\b(?:weeks?|minggu|years?|tahun)\b)/i.test(input.message) ||
      /\b(?:banding|compare|versus)\b/i.test(text)) throw new Error("UNSUPPORTED_AI_PERIOD");
  const value = key ? referenced(input, key, "MONTH") : months[0]?.text;
  return value ? fromMonth(value.replace(/\s+(?:yang|yg)\s+/i, " ")) : "this_month";
}

function actionAmount(input: Input, key: string) {
  const amounts = [...input.references.values()].filter((slot) => slot.kind === "AMOUNT" || slot.kind === "NUMBER");
  const amount = amounts.length === 1 && parseChatAmount(referenced(input, key, "AMOUNT", "NUMBER"));
  if (!amount) throw new Error("INVALID_AI_AMOUNT");
  return amount;
}

function count(input: Input, key: string | undefined, fallback: number) {
  const numbers = [...input.references.values()].filter((slot) => slot.kind === "NUMBER");
  if (numbers.length > 1) throw new Error("AMBIGUOUS_AI_COUNT");
  const text = key ? referenced(input, key, "NUMBER") : numbers[0]?.text;
  if (!text) return fallback;
  if (!/^\d{1,2}$/.test(text)) throw new Error("INVALID_AI_COUNT");
  return Number(text);
}

function category(input: Input, value: string) {
  return genericCategoryNames.some((name) => name === value) ? value : referenced(input, value, "NAME");
}

// The model may identify the expense category, never choose a price,
// scope or date. Restrict this draft path to a single explicit instruction.
export function budgetInstruction(text: string) {
  return /^(?:(?:please|tolong|boleh|boleh tak|can you|could you)\s+)*(?:(?:cap|limit|hadkan)\b|(?:set|make|tetapkan)\b.*\b(?:budget|bajet|limit|had)\b)/i.test(text) &&
    !/[;\n]|\b(?:if|kalau|not|never|jangan|sepatutnya|should|would|advice|maybe|how|why|kenapa|weekly|minggu|harian|daily|year|tahun|and|dan|or|atau|delete|padam)\b/i.test(text)
    && !!explicitChatAmount(text);
}

function budgetMonth(input: Input, now: Date) {
  const slots = [...input.references.values()];
  const months = slots.filter(ref => ref.kind === "MONTH");
  if (months.length > 1 || slots.some(slot => slot.kind === "DATE" || slot.kind === "NUMBER")) return;
  const period = months[0]?.text.toLowerCase();
  const current = todayInMalaysia(now).slice(0, 7);
  if (!period) return current;
  if (/next|depan/.test(period)) return shiftMonth(current, 1);
  const month = fromMonth(period);
  return month === "this_month" ? current : month === "last_month" ? shiftMonth(current, -1) : month;
}

function billName(input: Input, target: string, text: string) {
  if (target !== "context") {
    const name = referenced(input, target, "NAME").trim();
    if (name.length > 80) throw new Error("INVALID_AI_BILL_NAME");
    return name;
  }
  const ordinal = /\b(?:yang\s+|(?:bil|ansuran)\s+)(ke[- ]?\d{1,2}|pertama|kedua|ketiga|keempat|kelima)\b/i.exec(text);
  if (ordinal) return "yang " + ordinal[1];
  if (/\b(?:yang\s+(?:tadi|tu|itu|ini|ni|tersebut)|(?:that|this|the previous|the earlier)\s+(?:bill|installment|instalment)|(?:bil|ansuran)\s+(?:tadi|tu|itu|ini|ni|tersebut))\b/i.test(text)) return "bil yang tadi";
  throw new Error("UNBOUND_AI_BILL_CONTEXT");
}

export function interpretChat(raw: string, input: Input, text: string, categories: TelegramCategory[], now: Date, localItems?: PartialTransaction[]): ChatIntent | null {
  if (Buffer.byteLength(raw, "utf8") > MAX_AI_OUTPUT_BYTES) throw new Error("INVALID_AI_OUTPUT");
  const output = aiChatSchema.parse(JSON.parse(raw));
  switch (output.intent) {
    case "prepare_budget": {
      if (!budgetInstruction(text) || input.references.get(output.amount)?.kind !== "AMOUNT") return null;
      const amount = actionAmount(input, output.amount);
      const month = budgetMonth(input, now);
      const target = matchCategory(category(input, output.categoryName), categories, "EXPENSE");
      const named = expenseCategoriesIn(text, categories);
      if (!month || !target || named.length > 1 || named.length === 1 && named[0].id !== target.id) return null;
      return { kind: "BUDGET", categoryId: target.id, month: monthSchema.parse(month), amount };
    }
    case "account": return { kind: "ACCOUNT", tools: output.tools };
    case "ledger": {
      if (output.keyword && output.categoryName || [...input.references.values()].some(slot => slot.kind === "AMOUNT"))
        return { kind: "CLARIFY", field: "purpose" };
      // Omission means a fresh read. Only "same" inherently refers back.
      if (output.metric === "same" && output.inherit === false) return { kind: "CLARIFY" };
      return { kind: "LEDGER", request: { ...output, inherit: output.inherit ?? output.metric === "same",
        ...(output.categoryName && { categoryName: category(input, output.categoryName) }),
        ...(output.keyword && { keyword: referenced(input, output.keyword, "NAME") }),
      } };
    }
    case "search_records": {
      const range = historyRange(normalizeQuestion(text, now), now);
      if (!range || [...input.references.values()].some((slot) => slot.kind === "AMOUNT" || slot.kind === "NUMBER") ||
        /\b(?:if|should|would|kalau|mampu|plan|akan|tomorrow|next|esok)\b/i.test(text)) return { kind: "CLARIFY" };
      return { kind: "HISTORY", query: historySchema.parse({
        operation: "search_records", ...range, order: output.order, type: output.type,
        ...(output.keyword ? { keyword: referenced(input, output.keyword, "NAME") } : {}),
        ...(output.categoryName ? { categoryName: category(input, output.categoryName) } : {}),
      }) };
    }
    case "unsupported": return null;
    case "clarify": return { kind: "CLARIFY", ...(output.field && { field: output.field }) };
    case "add_transactions":
      return { kind: "TRANSACTIONS", result: interpretAiTransactions(output, input.items, categories, now, localItems) };
    case "spending_change":
      if (!currentReviewPeriod(normalizeQuestion(text, now)) ||
          [...input.references.values()].some((slot) => slot.kind === "DATE" || slot.kind === "AMOUNT" || slot.kind === "NUMBER" ||
            (slot.kind === "MONTH" && fromMonth(slot.text) !== "this_month"))) return { kind: "CLARIFY" };
      return { kind: "SPENDING_CHANGE" };
    case "follow_up": {
      const { kind, value } = output;
      if (kind === "SAVINGS" && !value) return { kind: "FOLLOWUP", followup: { kind } };
      if (kind === "PERIOD" && value) return { kind: "FOLLOWUP", followup: { kind, period: monthFor(input, value, text) } };
      if (kind === "AMOUNT" && value) return { kind: "FOLLOWUP", followup: { kind, amount: actionAmount(input, value) } };
      return { kind: "CLARIFY" };
    }
    case "finance_query": {
      const query = output.query;
      // An explicit amount cannot disappear into a total or ranking. Only
      // a purchase simulation accepts a price, bound to the exact marker.
      if ([...input.references.values()].some((slot) => slot.kind === "AMOUNT") &&
          (query.operation !== "purchase_check" || !query.amount)) return { kind: "CLARIFY" };
      // A bare number in a purchase question could be an item count.
      if (query.operation === "purchase_check" && query.amount && input.references.get(query.amount)?.kind === "NUMBER") return { kind: "CLARIFY" };
      // A model can identify the right metric but select a monthly tool
      // for a week, day or year. Keep its metric and bind the actual range
      // locally. Never discard an explicit marker, price or condition.
      if ((query.operation === "net_for_period" || query.operation === "total_for_period" || query.operation === "spend_by_category")
        && !query.period) {
        const question = normalizeQuestion(text, now);
        const periods = periodsIn(question);
        if (periods.length === 1 && !/^(?:\d{4}-\d{2}|bulan .+|.+ month)$/i.test(periods[0])) {
          if (unboundNumbers(question) || !historyRange(question, now)) return { kind: "CLARIFY", field: "period" };
          return { kind: "LEDGER", request: {
            intent: "ledger", display: "total", inherit: false,
            metric: query.operation === "net_for_period" ? "net"
              : query.operation === "total_for_period" && query.type === "INCOME" ? "income" : "expense",
            ...(query.operation === "spend_by_category" && { categoryName: category(input, query.categoryName) }),
          } };
        }
      }
      const period = query.operation === "recent_transactions" ? {} : { period: monthFor(input, query.period, text) };
      if (query.operation === "recent_transactions" && [...input.references.values()].some((slot) => slot.kind === "MONTH" || slot.kind === "DATE")) return { kind: "CLARIFY" };
      const grounded = {
        ...query, ...period,
        ...("categoryName" in query && query.categoryName ? { categoryName: category(input, query.categoryName) } : {}),
        ...(query.operation === "recent_transactions" || query.operation === "top_categories" ? {
          limit: count(input, query.limit, 5),
        } : {}),
        ...(query.operation === "spending_trend" ? { months: count(input, query.months, 3) } : {}),
        ...(query.operation === "purchase_check" && query.amount ? { amount: actionAmount(input, query.amount) } : {}),
      };
      return { kind: "FINANCE", query: financeQuerySchema.parse(grounded), ...(output.offer ? { offer: output.offer } : {}) };
    }
    case "list_bills":
      return { kind: "BILL", bill: output.view === "DUE" ? { kind: "LIST" } : { kind: "NEXT", installmentsOnly: output.view === "NEXT_INSTALLMENT" } };
    case "lookup_bill":
      return { kind: "BILL", bill: { kind: "LOOKUP", name: billName(input, output.target, text) } };
    case "pay_bill": {
      if (/[?？]|\b(?:not|never|haven't|wasn't|isn't|did i|have i|has it|if|should|maybe)\b/i.test(text) || plannedWrite.test(text) ||
          !/\b(?:paid|settled|cleared|(?:dah|sudah|telah|baru|selesai)\s+(?:bayar|dibayar|settle|clear))\b/i.test(text) ||
          !/\b(?:bil|bills?|ansuran|installments?|instalments?)\b/i.test(text)) return { kind: "CLARIFY" };
      const slots = [...input.references.values()];
      const dates = slots.filter((slot) => slot.kind === "DATE");
      const amounts = slots.filter((slot) => slot.kind === "AMOUNT");
      const occurredOn = dates.length <= 1 && resolveBillDate(dates[0]?.text ?? "today", now, true);
      const amount = amounts[0] && parseChatAmount(amounts[0].text);
      if (!occurredOn || slots.some((slot) => slot.kind === "MONTH" || slot.kind === "NUMBER") || amounts.length > 1 ||
          (amounts.length && !amount)) return { kind: "CLARIFY" };
      const name = output.target && billName(input, output.target, text);
      return { kind: "BILL", bill: { kind: "PAY", name, payment: { occurredOn, amount } } };
    }
  }
}
