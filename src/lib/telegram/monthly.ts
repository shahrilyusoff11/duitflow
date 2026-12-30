import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { monthRange } from "@/lib/finance/dates";
import { activeBudgetMonth } from "@/lib/finance/budget-cycles";
import { periodDates } from "@/lib/finance/budget-period";
import { getDatabase } from "@/lib/db";
import { botText } from "@/lib/i18n/bot";
import { readIntegrated, type IntegratedReport } from "@/lib/finance/monthly-read";
import { linkedLimits, monthlyRows, openAllocations } from "@/lib/finance/monthly-projection";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { monthSchema } from "@/lib/finance/validation";
import { authorizeTelegram, TelegramAccessError } from "./access";

// Run inside the caller's authorized transaction. A user-defined category
// budget takes precedence over the derived limit in every Telegram view.
export async function readBotLimits(tx: Prisma.TransactionClient, userId: string, month: string, categoryId?: string, until?: Date, activeDay?: string) {
  const { start, end } = monthRange(month);
  const rows = await tx.budget.findMany({
    where: { userId, year: start.getUTCFullYear(), month: start.getUTCMonth() + 1, categoryId },
    select: { id: true, categoryId: true, limitAmount: true, category: { select: { name: true } } },
    orderBy: until ? { id: "asc" } : { category: { name: "asc" } },
  });
  const totals = await tx.transaction.groupBy({ by: ["categoryId"],
    where: { userId, type: "EXPENSE", occurredOn: { gte: start, lt: until ?? end }, categoryId: { in: rows.map(r => r.categoryId) } },
    _sum: { amount: true } });
  const amounts = new Map(totals.map(r => [r.categoryId, r._sum.amount!]));
  const budgets = rows.map(r => ({ ...r, spent: amounts.get(r.categoryId) ?? new Decimal(0),
    cycle: null as null | { month: string; days: number; end: string } }));
  if (categoryId && budgets.length) return budgets;
  const label = activeDay ? await activeBudgetMonth(tx, userId, activeDay) : month;
  const report = label && await readIntegrated(tx, userId, label, activeDay);
  if (!report) return budgets;
  const added = linkedLimits(report).filter(c => (!categoryId || c.id === categoryId) && !rows.some(r => r.categoryId === c.id));
  if (!added.length) return budgets;
  const names = await tx.category.findMany({ where: { userId, transactionType: "EXPENSE", id: { in: added.map(c => c.id) } },
    select: { id: true, name: true } });
  for (const c of added) {
    const category = names.find(n => n.id === c.id);
    if (category) budgets.push({ id: "monthly-" + c.id, categoryId: c.id, category: { name: category.name },
      spent: new Decimal(c.spent), limitAmount: new Decimal(c.limit),
      cycle: report.cycle ? { month: report.month, days: report.days, end: report.end } : null });
  }
  return budgets;
}

export function monthlyBreakdown(plan: IntegratedReport, brief = false) {
  const { pending, flexible } = openAllocations(plan);
  const lines = (rows: typeof pending) => brief ? [] : [
    ...rows.slice(0, 8).map(i => "• " + i.name + " · " + formatMyr(i.left)),
    rows.length > 8 && botText("Lihat senarai penuh di DuitFlow."),
  ];
  return [
    botText("Bajet bersepadu · {0}", plan.month),
    plan.cycle && botText("Kitaran gaji · {0} – {1}", plan.start, periodDates(plan.cycle).to),
    botText("Komitmen tetap {0}", formatMyr(plan.committed)),
    botText("Sudah dibayar {0} · Belum dibayar {1}", formatMyr(plan.paid), formatMyr(plan.unpaid)),
    plan.fixedMarked !== "0.00" && botText("Ditanda sahaja {0}", formatMyr(plan.fixedMarked)),
    ...lines(pending),
    botText("Bajet fleksibel {0}", formatMyr(plan.flexible)),
    botText("Dibelanjakan {0} · Baki fleksibel {1}", formatMyr(plan.flexibleSpent), formatMyr(plan.flexibleLeft)),
    plan.flexibleMarked !== "0.00" && botText("Ditanda sahaja {0}", formatMyr(plan.flexibleMarked)),
    ...lines(flexible),
    botText("Simpanan {0}", formatMyr(plan.savings)),
    botText("Sudah disimpan {0} · Baki sasaran {1}", formatMyr(plan.saved), formatMyr(plan.savingsLeft)),
  ].filter(Boolean).join("\n");
}

export function monthlyMessage(plan: IntegratedReport, brief = false) {
  return [
    monthlyBreakdown(plan, brief),
    botText("Lebihan belanja {0} · Luar bajet {1}", formatMyr(plan.over), formatMyr(plan.outside)),
    botText("Baki bebas dijangka {0}", formatMyr(plan.projected)),
    botText("Penjimatan bil {0} · Baki selamat {1}",formatMyr(plan.released),formatMyr(plan.safe)),
    plan.daily && botText(plan.cycle ? "Sehingga {0} sehari hingga akhir kitaran." : "Sehingga {0} sehari hingga akhir bulan.", formatMyr(plan.daily)),
  ].filter(Boolean).join("\n");
}

export function categoryUpdate(plan: IntegratedReport, categoryId: string) {
  const row = linkedLimits(plan).find(c => c.id === categoryId);
  if (!row) return botText("Baki bebas dijangka {0}", formatMyr(plan.projected));
  const rest = new Decimal(row.limit).minus(row.spent);
  return [botText("Bajet {0} · {1} daripada {2}", row.name, formatMyr(row.spent), formatMyr(row.limit)),
    rest.lt(0) ? botText("Melebihi bajet sebanyak {0}.", formatMyr(rest.abs().toFixed(2))) :
      botText("Masih dalam bajet · Baki {0}", formatMyr(rest.toFixed(2)))].join("\n");
}

export async function telegramMonthly(userId: string, sender: string, connectionId: string, period: string, detail = false, activeDay?: string) {
  const month = monthSchema.parse(period);
  return getDatabase().$transaction(async tx => {
    const link = await authorizeTelegram(tx, userId, sender);
    if (link.id !== connectionId) throw new TelegramAccessError();
    const label = activeDay ? await activeBudgetMonth(tx, userId, activeDay) : month;
    const report = label && await readIntegrated(tx, userId, label, activeDay);
    if (!report) return null;
    const rows = monthlyRows(report).slice(0, 10).map(g => botText("{0} · Rancang {1} · Sebenar {2} · Beza {3}",
      g.name, formatMyr(g.planned), formatMyr(g.actual), formatMyr(g.difference)));
    return [monthlyMessage(report, detail), ...(detail ? rows : [])].join("\n");
  }, { isolationLevel: "RepeatableRead", timeout: 15000 });
}
