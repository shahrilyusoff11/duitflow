import { defaultCategories } from "@/lib/finance/default-categories";
import { finishParse, resolveTransactionDate, type ParseResult, type TelegramCategory } from "@/lib/telegram/parser";
import type { PartialTransaction } from "@/lib/telegram/schemas";
import type { AiTransactions } from "./schemas";
import type { SourceItem } from "./input";

export { matchCategory } from "@/lib/telegram/categories";
export { resolveTransactionDate as resolveAiDate };

export function interpretAiTransactions(output: AiTransactions, items: SourceItem[], categories: TelegramCategory[], now: Date, localItems?: PartialTransaction[]): ParseResult {
  if (output.transactions.length !== items.length || (localItems && localItems.length !== items.length)) throw new Error("UNSUPPORTED_AI_INPUT");
  const byIndex = new Map(output.transactions.map((item) => [item.sourceIndex, item]));
  const transactions: PartialTransaction[] = items.map((source, index) => {
    const item = byIndex.get(index + 1);
    if (!item || item.type !== source.type) throw new Error("UNGROUNDED_TRANSACTION");
    let occurredOn: string | undefined;
    if (source.dateExpression) {
      try { occurredOn = resolveTransactionDate(source.dateExpression, now); } catch { /* Clarify. */ }
    }
    const genericMatch = defaultCategories.some((entry) => entry.transactionType === source.type && entry.name === item.categoryName);
    const category = genericMatch ? categories.find((entry) => entry.transactionType === source.type && entry.name === item.categoryName) : undefined;
    const local = localItems?.[index];
    if (local && local.type !== source.type) throw new Error("UNGROUNDED_TRANSACTION");
    return local ? { ...local, categoryId: local.categoryId ?? category?.id } : { type: source.type, description: source.description, amount: source.amount, occurredOn, categoryId: category?.id };
  });
  return finishParse(transactions);
}
