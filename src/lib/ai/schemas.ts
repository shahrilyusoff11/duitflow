import { z } from "zod";
import { dateSchema, idSchema, moneySchema, monthSchema, tagSchema, typeSchema } from "@/lib/finance/validation";
import { genericCategoryNames, referencePattern } from "./input";

const period = z.union([z.enum(["this_month", "last_month"]), monthSchema]);
const categoryName = z.string().trim().min(1).max(80);
const analysisQuery = z.object({ operation: z.literal("analyze_for_period"), period, focus: z.enum(["OVERVIEW", "SAVINGS"]) }).strict();
const trendQuery = z.object({ operation: z.literal("spending_trend"), period, months: z.number().int().min(2).max(6) }).strict();
const purchaseQuery = z.object({ operation: z.literal("purchase_check"), period, categoryName: categoryName.optional(), amount: moneySchema.optional() }).strict();
const monthlyQueries = [
  analysisQuery,
  trendQuery,
  z.object({ operation: z.literal("net_for_period"), period }).strict(),
  z.object({ operation: z.literal("total_for_period"), period, type: z.enum(["INCOME", "EXPENSE"]) }).strict(),
  z.object({ operation: z.literal("report_for_period"), period, view: z.enum(["EXPENSE", "FULL"]) }).strict(),
  z.object({ operation: z.literal("spend_by_category"), period, categoryName }).strict(),
  z.object({ operation: z.literal("top_categories"), period, limit: z.number().int().min(1).max(10) }).strict(),
  z.object({ operation: z.literal("budget_status"), period, categoryName: categoryName.optional() }).strict(),
] as const;
export const financeQuerySchema = z.discriminatedUnion("operation", [
  ...monthlyQueries,
  purchaseQuery,
  z.object({ operation: z.literal("recent_transactions"), limit: z.number().int().min(1).max(10) }).strict(),
]);
export type FinanceQuery = z.infer<typeof financeQuerySchema>;
export const reviewTool = z.enum(["summary", "changes", "budgets", "trend", "commitments", "plan", "scenario"]);
export const accountTool = z.enum(["wallets", "wallet_scenario", "debts", "payables", "receivables", "goals", "salary_plan", "monthly_plan",
  "daily", "projects", "annual", "categories", "notifications", "memory", "split", "csv", "bills", "budgets", "net", "income", "spending"]);
export type AccountTool = z.infer<typeof accountTool>;
export const previousTopic = z.enum(["none", "history", "month", "category", "purchase", ...reviewTool.options, ...accountTool.options]);
const toolList = z.array(accountTool).min(1).max(3).refine(tools => new Set(tools).size === tools.length);
export const financeTopicQuerySchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("account_view"), period: monthSchema, tools: toolList, walletId: idSchema.optional() }).strict(),
  z.object({ operation: z.literal("assistant_review"), period: monthSchema, tools: z.array(reviewTool).min(1).max(3), nextCheck: reviewTool.exclude(["scenario"]).optional(),
    suggestionCategory: z.string().min(1).max(100).optional() }).strict(),
  ...monthlyQueries,
  purchaseQuery.omit({ amount: true }).required({ categoryName: true }),
]);
export type FinanceTopicQuery = z.infer<typeof financeTopicQuerySchema>;
const historyOrder = z.enum(["LATEST", "LARGEST", "SMALLEST"]);
export const historySchema = z.object({
  operation: z.literal("search_records"), from: dateSchema, to: dateSchema,
  walletId: idSchema.optional(), tag: tagSchema.optional(),
  view: z.literal("NET").optional(),
  type: typeSchema.optional(), order: historyOrder, keyword: categoryName.optional(), categoryName: categoryName.optional(),
}).strict().refine((query) => query.from <= query.to && !(query.keyword && query.categoryName));
export type HistoryQuery = z.output<typeof historySchema>;
export const detailOffer = z.enum(["details", "why", "reduce"]);
export type DetailOffer = z.infer<typeof detailOffer>;
export const financeTopicSchema = z.object({
  offer: detailOffer.optional(),
  updateId: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  query: z.union([financeTopicQuerySchema, historySchema]).nullable(),
}).strict();

// The model classifies numbered items. User-authored values stay on the server.
export const aiTransactionsSchema = z.object({
  intent: z.literal("add_transactions"),
  transactions: z.array(z.object({
    sourceIndex: z.number().int().min(1).max(10),
    type: z.enum(["INCOME", "EXPENSE"]),
    categoryName: z.enum(genericCategoryNames).nullable(),
  }).strict()).min(1).max(10),
  requiresConfirmation: z.literal(true),
}).strict();
export type AiTransactions = z.infer<typeof aiTransactionsSchema>;

export const MAX_AI_OUTPUT_BYTES = 20_000;

const reference = z.string().regex(new RegExp("^" + referencePattern.source + "$"));
const aiCategory = z.union([z.enum(genericCategoryNames), reference]);
const billTarget = z.union([reference, z.literal("context")]);
const aiPeriod = reference.optional();
export const aiQuerySchema = z.discriminatedUnion("operation", [
  analysisQuery.extend({ period: aiPeriod }),
  trendQuery.extend({ period: aiPeriod, months: reference.optional() }),
  z.object({ operation: z.literal("net_for_period"), period: aiPeriod }).strict(),
  z.object({ operation: z.literal("total_for_period"), period: aiPeriod, type: z.enum(["INCOME", "EXPENSE"]) }).strict(),
  z.object({ operation: z.literal("report_for_period"), period: aiPeriod, view: z.enum(["EXPENSE", "FULL"]) }).strict(),
  z.object({ operation: z.literal("spend_by_category"), period: aiPeriod, categoryName: aiCategory }).strict(),
  z.object({ operation: z.literal("top_categories"), period: aiPeriod, limit: reference.optional() }).strict(),
  z.object({ operation: z.literal("budget_status"), period: aiPeriod, categoryName: aiCategory.optional() }).strict(),
  purchaseQuery.extend({ period: aiPeriod, categoryName: aiCategory.optional(), amount: reference.optional() }),
  z.object({ operation: z.literal("recent_transactions"), limit: reference.optional() }).strict(),
]);
const readIntents = [
  z.object({ intent: z.literal("account"), tools: toolList }).strict(),
  z.object({ intent: z.literal("ledger"), metric: z.enum(["expense", "income", "net", "activity", "same"]),
    display: z.enum(["total", "details", "largest", "smallest", "compare"]),
    inherit: z.boolean().optional(), categoryName: aiCategory.optional(), keyword: reference.optional() }).strict(),
  z.object({ intent: z.literal("search_records"), type: typeSchema.optional(), order: historyOrder,
    keyword: reference.optional(), categoryName: aiCategory.optional() }).strict(),
  z.object({ intent: z.literal("finance_query"), query: aiQuerySchema, offer: detailOffer.optional() }).strict(),
  z.object({ intent: z.literal("spending_change") }).strict(),
  z.object({ intent: z.literal("follow_up"), kind: z.enum(["PERIOD", "AMOUNT", "SAVINGS"]), value: reference.optional() }).strict(),
  z.object({ intent: z.literal("list_bills"), view: z.enum(["DUE", "NEXT", "NEXT_INSTALLMENT"]) }).strict(),
  z.object({ intent: z.literal("lookup_bill"), target: billTarget }).strict(),
  z.object({ intent: z.literal("clarify"), field: z.enum(["amount", "period", "category", "wallet", "bill", "purpose"]).optional() }).strict(),
  z.object({ intent: z.literal("unsupported") }).strict(),
] as const;
export const readIntentSchema = z.discriminatedUnion("intent", readIntents);
export const aiChatSchema = z.discriminatedUnion("intent", [
  ...readIntents,
  aiTransactionsSchema,
  z.object({ intent: z.literal("prepare_budget"), categoryName: aiCategory, amount: reference, requiresConfirmation: z.literal(true) }).strict(),
  z.object({ intent: z.literal("pay_bill"), target: billTarget.optional(), requiresConfirmation: z.literal(true) }).strict(),
]);
