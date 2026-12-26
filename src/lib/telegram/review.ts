import "server-only";
import { botCategory, botLanguage, botText } from "@/lib/i18n/bot";
import { getDatabase } from "@/lib/db";
import { billsDueBetween } from "@/lib/finance/bill-schedule";
import { monthRange, shiftMonth, todayInMalaysia } from "@/lib/finance/dates";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { moneySchema } from "@/lib/finance/validation";
import { nextCheck, type Analysis, type Review, type Signals } from "@/lib/ai/assistant";
import type { FinanceTopicQuery, HistoryQuery } from "@/lib/ai/schemas";
import { renderFinanceAnswer } from "@/lib/ai/render";
import { authorizeTelegram, TelegramAccessError } from "./access";
import { queryTelegramFinance } from "./dal";
import { explainSpendingChange } from "./spending-change";

export function previousSignal(topic: FinanceTopicQuery | HistoryQuery | null): Signals["previous"] {
  switch (topic?.operation) {
    case undefined: return "none";
    case "assistant_review": return topic.tools[0];
    case "account_view": return topic.tools[0];
    case "search_records": return "history";
    case "purchase_check": return "purchase";
    case "spend_by_category": return "category";
    case "budget_status": return "budgets";
    case "spending_trend": return "trend";
    default: return "month";
  }
}

export async function monthlyAnalysis(userId: string, sender: string, now: Date) {
  const result = await queryTelegramFinance(userId, sender, { operation: "analyze_for_period", period: "this_month", focus: "OVERVIEW" }, now);
  if (result.kind !== "ANALYSIS") throw new TelegramAccessError();
  return result;
}

// Use all open occurrences, including overdue instalments. A limited /bills
// page could undercount commitments or miss multiple payments on one schedule.
async function commitments(userId: string, sender: string, month: string) {
  const { end } = monthRange(month);
  return getDatabase().$transaction(async (tx) => {
    await authorizeTelegram(tx, userId, sender);
    const bills = await tx.recurringBill.findMany({
      where: { userId, active: true, completed: false, nextDueOn: { lt: end } },
      select: { nextDueOn: true, dayOfMonth: true, amount: true, cadence: true, paymentsMade: true, paymentLimit: true, endsOn: true },
    });
    let count = 0;
    let total = new Decimal(0);
    for (const bill of bills) {
      const due = billsDueBetween(bill, bill.nextDueOn, end).length;
      count += due;
      total = total.plus(bill.amount.times(due));
    }
    return { count, total };
  });
}

export async function budgetIdeas(userId: string, sender: string, now: Date) {
  const month = todayInMalaysia(now).slice(0, 7);
  const start = monthRange(shiftMonth(month, -3)).start;
  const end = monthRange(month).start;
  return getDatabase().$transaction(async (tx) => {
    await authorizeTelegram(tx, userId, sender);
    const where = { userId, type: "EXPENSE" as const, occurredOn: { gte: start, lt: end } };
    const months = await tx.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(DISTINCT date_trunc('month', "occurredOn")) AS count
      FROM "Transaction" WHERE "userId" = ${userId} AND "type" = 'EXPENSE'
      AND "occurredOn" >= ${start.toISOString().slice(0, 10)}::date AND "occurredOn" < ${month + "-01"}::date`;
    if (months[0].count !== BigInt(3)) return null;
    const budgets = await tx.budget.findMany({
      where: { userId, year: end.getUTCFullYear(), month: end.getUTCMonth() + 1 }, select: { categoryId: true },
    });
    const rows = await tx.transaction.groupBy({
      by: ["categoryId"], where: { ...where, categoryId: { notIn: budgets.map((row) => row.categoryId) } },
      _sum: { amount: true }, orderBy: [{ _sum: { amount: "desc" } }, { categoryId: "asc" }], take: 5,
    });
    const categories = await tx.category.findMany({
      where: { userId, id: { in: rows.map((row) => row.categoryId) }, transactionType: "EXPENSE" }, select: { id: true, name: true },
    });
    return rows.flatMap((row) => {
      const category = categories.find((item) => item.id === row.categoryId);
      const amount = moneySchema.safeParse(row._sum.amount?.div(3).toFixed(2));
      return category && amount.success ? [{ category, amount: amount.data }] : [];
    });
  }, { isolationLevel: "RepeatableRead" });
}

export async function buildReview(userId: string, sender: string, request: Review, now: Date, snapshot?: Analysis) {
  const period = todayInMalaysia(now).slice(0, 7);
  const english = botLanguage() === "en";
  const blocks: string[] = [];
  if (request.intro) {
    if (english) blocks.push(request.intro === "Jom kita tengok apa yang berubah."
      ? "Let’s see what changed." : "Let’s check your records.");
    else blocks.push(request.intro === "Let's check your records." ? "Mari kita semak rekod anda." : request.intro);
  }
  let ids: string[] = [];
  let suggestionCategory: string | undefined;
  for (const tool of request.tools) {
    switch (tool) {
      case "summary":
        snapshot ??= await monthlyAnalysis(userId, sender, now);
        blocks.push(renderFinanceAnswer(snapshot));
        break;
      case "changes": {
        const result = await explainSpendingChange(userId, sender, now);
        blocks.push(result.text);
        ids = result.ids;
        break;
      }
      case "trend":
      case "budgets": {
        const query = tool === "trend" ? { operation: "spending_trend", months: 3, period } : { operation: "budget_status", period };
        blocks.push(renderFinanceAnswer(await queryTelegramFinance(userId, sender, query, now)));
        break;
      }
      case "commitments":
      case "scenario": {
        if (tool === "commitments" && request.tools.includes("scenario")) break;
        if (tool === "scenario" && !request.amount) {
          blocks.push(botText("Berapa amaun yang hendak disemak? Cuba ‘Kalau RM150 pula?’"));
          break;
        }
        snapshot ??= await monthlyAnalysis(userId, sender, now);
        const due = await commitments(userId, sender, period);
        const left = new Decimal(snapshot.net).minus(due.total);
        const lines = [
          botText("Simulasi hingga akhir {0} · bersih direkod setakat hari ini {1}.", period, formatMyr(snapshot.net)),
          botText("{0} bayaran bil termasuk tunggakan · {1}. Selepas bil tinggal {2}.", due.count, formatMyr(due.total.toFixed(2)), formatMyr(left.toFixed(2))),
        ];
        if (tool === "scenario" && request.amount) {
          const after = left.minus(request.amount);
          lines.push(botText("Kalau belanja {0}, {1} {2}.", formatMyr(request.amount), after.isNegative() ? botText("kurang") : botText("tinggal"), formatMyr(after.abs().toFixed(2))));
        }
        lines.push(botText("Anggaran ini hanya guna rekod DuitFlow. Baki bank, pendapatan akan datang dan belanja harian seterusnya tidak diambil kira."));
        blocks.push(lines.join("\n"));
        break;
      }
      case "plan": {
        const ideas = await budgetIdeas(userId, sender, now);
        if (!ideas?.length) {
          blocks.push(!ideas ? botText("Saya perlukan rekod belanja dalam setiap satu daripada tiga bulan penuh sebelum bulan ini untuk mengira purata.")
            : botText("Tiada kategori dengan purata yang sesuai untuk bajet baharu. Semak /budget."));
          break;
        }
        suggestionCategory = ideas[0].category.id;
        blocks.push([
          botText("Cadangan bajet {0} · purata bulanan {1} hingga {2}.", period, shiftMonth(period, -3), shiftMonth(period, -1)),
          botText("Jumlah setiap kategori dibahagi tiga, termasuk bulan tanpa belanja dalam kategori itu. Bajet sedia ada dikekalkan."),
          ...ideas.map(({ category, amount }) => `• ${botCategory(category.name, category.id)} — ${formatMyr(amount)}`),
          botText("Balas “Ikut cadangan tadi” untuk pratonton bajet {0}. Untuk kategori lain, taip “Bajet nama-kategori RM100”.", botCategory(ideas[0].category.name, ideas[0].category.id)),
        ].join("\n"));
        break;
      }
    }
  }
  const followup = !request.tools.includes("plan") && (!request.tools.includes("scenario") || request.amount)
    ? request.offer ?? nextCheck(request.question) : undefined;
  const offers = {
    plan: botText("Nak saya susun cadangan bajet ikut tiga bulan lepas?"),
    changes: botText("Nak tengok apa yang paling banyak berubah berbanding bulan lepas?"),
    budgets: botText("Nak semak baki bajet setiap kategori?"),
    trend: botText("Nak tengok trend belanja tiga bulan ini?"),
    commitments: botText("Nak saya kira berapa tinggal selepas semua bil hingga hujung bulan?"),
    summary: botText("Nak tengok ringkasan kewangan bulan ini?"),
  };
  if (followup) {
    const question = request.question;
    const matchesLanguage = question && /^(?:shall we|can i|would you like|want to) /i.test(question) === english;
    blocks.push(!request.offer && matchesLanguage ? question : offers[followup]);
  }
  return { text: blocks.join("\n\n"), ids, topic: {
    operation: "assistant_review" as const, period, tools: request.tools,
    ...(suggestionCategory ? { suggestionCategory } : {}), ...(followup ? { nextCheck: followup } : {}),
  } };
}
