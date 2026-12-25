import "server-only";
import { z } from "zod";
import { getDatabase } from "@/lib/db";
import { authorize } from "./dal";
import { parseDate } from "./dates";
import { Decimal } from "./money";

export const yearSchema = z.string().regex(/^(?:20\d\d|2100)$/);
export function yearDates(year: string) {
  const start = parseDate(`${yearSchema.parse(year)}-01-01`);
  const end = new Date(start);
  end.setUTCFullYear(start.getUTCFullYear() + 1);
  return { gte: start, lt: end };
}

export async function annualReport(userId: string, year: string) {
  await authorize(userId);
  const occurredOn = yearDates(year);
  return getDatabase().$transaction(async tx => {
    const accounts = await tx.financialAccount.findMany({ where: { userId, user: { walletsEnabled: true } },
      select: { id: true, name: true }, orderBy: { name: "asc" } });
    const byWallet = accounts.length ? await tx.transaction.groupBy({
      by: ["financialAccountId", "type"], where: { userId, occurredOn }, _sum: { amount: true },
    }) : [];
    const entries = await tx.transaction.groupBy({
      by: ["occurredOn", "type"], where: { userId, occurredOn }, _sum: { amount: true }, _count: { _all: true },
    });
    const categories = await tx.transaction.groupBy({
      by: ["categoryId"], where: { userId, occurredOn, type: "EXPENSE" }, _sum: { amount: true },
      orderBy: [{ _sum: { amount: "desc" } }, { categoryId: "asc" }],
    });
    const names = await tx.category.findMany({ where: { userId, transactionType: "EXPENSE" }, select: { name: true, id: true } });
    const months = Array.from({ length: 12 }, (_, i) => ({
      period: `${year}-${String(i + 1).padStart(2, "0")}`, INCOME: new Decimal(0), EXPENSE: new Decimal(0), count: 0,
    }));
    let income = new Decimal(0), expense = new Decimal(0);
    for (const entry of entries) {
      const month = months[entry.occurredOn.getUTCMonth()];
      const amount = entry._sum.amount ?? new Decimal(0);
      month[entry.type] = month[entry.type].plus(amount);
      month.count += entry._count._all;
      if (entry.type === "INCOME") income = income.plus(amount);
      else expense = expense.plus(amount);
    }
    const net = income.minus(expense);
    const peak = Decimal.max(1, ...months.flatMap(m => [m.INCOME, m.EXPENSE]));
    return {
      wallets: [...accounts, { id: null, name: null }].flatMap(a => {
        const groups = byWallet.filter(g => g.financialAccountId === a.id);
        const amount = (type: string) => groups.find(g => g.type === type)?._sum.amount?.toFixed(2) ?? "0.00";
        return groups.length ? [{ ...a, income: amount("INCOME"), expense: amount("EXPENSE") }] : [];
      }),
      year, income: income.toFixed(2), expense: expense.toFixed(2), net: net.toFixed(2),
      rate: income.gt(0) ? net.mul(100).div(income).toFixed(1) : null,
      months: months.map(m => ({ period: m.period, count: m.count, income: m.INCOME.toFixed(2), expense: m.EXPENSE.toFixed(2),
        net: m.INCOME.minus(m.EXPENSE).toFixed(2), incomeHeight: m.INCOME.mul(100).div(peak).toFixed(2),
        expenseHeight: m.EXPENSE.mul(100).div(peak).toFixed(2) })),
      categories: categories.map(c => ({ id: c.categoryId, name: names.find(n => n.id === c.categoryId)!.name,
        amount: c._sum.amount!.toFixed(2), share: c._sum.amount!.mul(100).div(expense).toFixed(1) })),
    };
  }, { isolationLevel: "RepeatableRead" });
}

export async function projectReport(userId: string) {
  await authorize(userId);
  // Aggregate on the database. One record contributes once to each distinct tag.
  return getDatabase().$queryRaw<{ tag: string; count: number; income: string; expense: string; net: string }[]>`
    SELECT tag, count(*)::int AS count,
      coalesce(sum("amount") FILTER (WHERE "type" = 'INCOME'), 0)::text AS income,
      coalesce(sum("amount") FILTER (WHERE "type" = 'EXPENSE'), 0)::text AS expense,
      sum(CASE WHEN "type" = 'INCOME' THEN "amount" ELSE -"amount" END)::text AS net
    FROM "Transaction" CROSS JOIN LATERAL unnest("tags") AS tag
    WHERE "userId" = ${userId} GROUP BY tag ORDER BY max("occurredOn") DESC, tag`;
}
