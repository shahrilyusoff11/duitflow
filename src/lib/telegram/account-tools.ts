import "server-only";
import type { AccountTool } from "@/lib/ai/schemas";
import { renderFinanceAnswer, renderRecordedNet } from "@/lib/ai/render";
import { getDatabase } from "@/lib/db";
import { todayInMalaysia } from "@/lib/finance/dates";
import { balance, splitShares } from "@/lib/finance/debts";
import { readGoalProgress, readProjects, readSalary, readYear, yearSchema } from "@/lib/finance/insights";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { walletBook } from "@/lib/finance/wallet-core";
import { botCategory, botText } from "@/lib/i18n/bot";
import { authorizeTelegram, TelegramAccessError } from "./access";
import { monthDates } from "@/lib/finance/ledger-links";
import { hasHistoryPeriod, historyRange, unboundNumbers } from "./history";
import { getTelegramBills, queryTelegramFinance } from "./dal";
import { disabledWallet, missingWallet } from "./entities";
import { categoryList, describeNotifications } from "./finance-tools";
import { getPlanningMemory, planAnswer } from "./forecast";
import { readIntegrated } from "@/lib/finance/monthly-read";
import { activeBudgetMonth } from "@/lib/finance/budget-cycles";
import { monthlyMessage } from "./monthly";
import { progress } from "./funds";
import { describeMemory } from "./planning";
import type { TelegramCategory } from "./parser";
import { getNotificationSettings } from "./records";
import { explicitChatAmount } from "./text";

type Input = {
  today: string; period: string; walletId?: string; brief?: boolean; text: string; categories: TelegramCategory[];
};

function reportYear(text: string, now: Date) {
  const years = text.match(/\b\d{4}\b/g) ?? [];
  const relative = text.match(/\b(?:(?:this|last|previous) year|tahun (?:ini|ni|lalu|lepas))\b/gi) ?? [];
  if (years.length + relative.length > 1 || /\d/.test(text.replace(/\b\d{4}\b/, "")) || /\b(?:next|depan)\b/i.test(text)) return;
  const current = Number(todayInMalaysia(now).slice(0, 4));
  return yearSchema.safeParse(years[0] ?? String(current - (/last|previous|lalu|lepas/i.test(relative[0] ?? "") ? 1 : 0))).data;
}

// A calculation only. Reuse the web payer-first allocation of spare sen.
export function splitEstimate(text: string) {
  const count = /\b(\d{1,2})\s*(?:orang|pax|people|ways?|of us)\b/i.exec(text)
    ?? /\b(?:among|between|by|antara|bahagi)\s+(\d{1,2})\b/i.exec(text);
  const amount = count && explicitChatAmount(text.replace(count[0], " "));
  const n = Number(count?.[1]);
  if (!amount || n < 2 || n > 21 || new Decimal(amount).times(100).lt(n))
    return botText("Saya boleh kira bahagian sama rata. Berapa jumlah bil dan berapa orang termasuk anda?");
  const shares = splitShares(amount, Array.from({ length: n - 1 }, (_, i) => String(i + 2)));
  const lines = [formatMyr(amount) + " ÷ " + n, "1. " + formatMyr(shares.own)];
  for (const share of shares.others) lines.push(share.person + ". " + formatMyr(share.amount));
  return [...lines, botText("Untuk catat hutang setiap orang, buka Perancangan → Bahagi bil.")].join("\n");
}

async function accountSection(userId: string, sender: string, connectionId: string,
  tool: Exclude<AccountTool, "bills">, input: Input): Promise<string> {
  const { text, today, period, walletId } = input;
  switch (tool) {
    case "csv": return botText("Buka Perancangan → CSV di web untuk semak import atau muat turun rekod. Fail kekal di web.");
    case "split": return splitEstimate(text);
    case "categories": return categoryList(input.categories);
    case "notifications": return describeNotifications((await getNotificationSettings(userId, sender)).settings);
    case "memory": return describeMemory((await getPlanningMemory(userId, sender, connectionId)).memory);
    case "daily": {
      const result = await planAnswer(userId, sender, connectionId, { kind: "daily" }, new Date(today + "T00:00:00Z"));
      if (typeof result !== "string") throw new TelegramAccessError();
      return result;
    }
    case "net": case "budgets": case "income": case "spending": {
      const query = tool === "net" ? { operation: "net_for_period", period }
        : tool === "budgets" ? { operation: "budget_status", period }
        : { operation: "total_for_period", period, type: tool === "income" ? "INCOME" : "EXPENSE" };
      return renderFinanceAnswer(await queryTelegramFinance(userId, sender, query));
    }
  }
  return getDatabase().$transaction(async tx => {
    const link = await authorizeTelegram(tx, userId, sender);
    if (link.id !== connectionId) throw new TelegramAccessError();
    switch (tool) {
      case "wallets": case "wallet_scenario": {
        const book = await walletBook(tx, userId, today);
        if (!book.rows.length) return disabledWallet();
        const selected = book.rows.find(row => row.id === walletId);
        if (walletId && !selected) return missingWallet();
        if (tool === "wallet_scenario") {
          const amount = explicitChatAmount(text);
          if (!amount || !selected) return botText("Sebut dompet dan satu harga untuk simulasi ini.");
          return botText("Anggaran baki {0} selepas belian · {1}", selected.name,
            formatMyr(new Decimal(selected.balance).minus(amount).toFixed(2)));
        }
        if (!selected && input.brief) return botText("Jumlah direkod") + " · " + formatMyr(book.total);
        const rows = (selected ? [selected] : book.rows).map(row => row.name + " · " + formatMyr(row.balance));
        if (!selected) rows.push(botText("Jumlah direkod") + " · " + formatMyr(book.total));
        return [botText("Dompet") + " · " + today, ...rows].join("\n");
      }
      case "goals": {
        const { rows, saved, remaining } = await readGoalProgress(tx, userId);
        if (!rows.length) return botText("Tiada sasaran lagi.");
        if (input.brief) return botText("Jumlah simpanan {0} · Masih diperlukan {1}", formatMyr(saved), formatMyr(remaining));
        return [botText("Tabung simpanan"), ...rows.slice(0, 12).map(goal =>
          (goal.telegram ? "Telegram · " : "Web · ") + progress(goal)),
          rows.length > 12 && botText("Lihat senarai penuh di DuitFlow.")].filter(Boolean).join("\n\n");
      }
      case "monthly_plan": {
        const label = today.startsWith(period) ? await activeBudgetMonth(tx, userId, today) : period;
        const report = label && await readIntegrated(tx, userId, label, today);
        return report ? monthlyMessage(report, input.brief) : botText("Tiada bajet bersepadu untuk {0}.", period);
      }
      case "salary_plan": {
        const label = await activeBudgetMonth(tx, userId, today);
        const integrated = label && await readIntegrated(tx, userId, label, today);
        if (integrated) return monthlyMessage(integrated, true);
        const plan = await readSalary(tx, userId, today);
        return [botText("Pelan gaji") + " · " + plan.start + " → " + today,
          !input.brief && botText("Gaji untuk kiraan {0} · Belanja {1} · Bil {2} · Simpanan {3} · Peruntukan {4}",
            ...[plan.salary, plan.spent, plan.due, plan.savings, plan.reserved].map(formatMyr)),
          botText("Baki anggaran {0} · {1} sehari hingga sebelum {2}", formatMyr(plan.remaining), formatMyr(plan.daily), plan.end),
        ].filter(Boolean).join("\n");
      }
      case "annual": {
        const report = await readYear(tx, userId, period.slice(0, 4));
        return [renderRecordedNet(botText("Ringkasan tahunan") + " · " + report.year, report),
          report.rate && botText("Kadar simpanan") + " · " + report.rate + "%",
          ...report.categories.slice(0, input.brief ? 0 : 5).map(row => botCategory(row.name, row.id) + " · " + formatMyr(row.amount)),
        ].filter(Boolean).join("\n");
      }
      case "projects": {
        const rows = await readProjects(tx, userId);
        if (!rows.length) return botText("Belum ada projek bertag.");
        if (input.brief) return [botText("Tag projek"), ...rows.slice(0, 10).map(row => "#" + row.tag)].join(" · ");
        return [botText("Tag projek"), ...rows.slice(0, 10).map(row => renderRecordedNet("#" + row.tag, row)),
          botText("Tag boleh bertindih."), rows.length > 10 && botText("Lihat senarai penuh di DuitFlow.")].filter(Boolean).join("\n");
      }
      case "debts": case "payables": case "receivables": {
        const rows = await tx.debt.findMany({ where: { userId }, include: { payments: { where: { userId } } },
          orderBy: [{ dueOn: "asc" }, { createdAt: "desc" }] });
        const lines = [];
        for (const incoming of [false, true]) {
          if (incoming && tool === "payables" || !incoming && tool === "receivables") continue;
          const open = rows.filter(row => row.receivable === incoming && balance(row).gt(0));
          const sum = open.reduce((total, row) => total.plus(balance(row)), new Decimal(0));
          lines.push(botText(incoming ? "Belum terima" : "Belum bayar") + " · " + formatMyr(sum.toFixed(2)));
          if (input.brief) continue;
          lines.push(...open.slice(0, 8).map(row => [row.person, formatMyr(balance(row).toFixed(2)), row.dueOn?.toISOString().slice(0, 10)].filter(Boolean).join(" · ")));
          if (open.length > 8) lines.push(botText("Lihat senarai penuh di DuitFlow."));
        }
        return lines.join("\n");
      }
    }
  }, { isolationLevel: "RepeatableRead" });
}

export function billList(bills: Awaited<ReturnType<typeof getTelegramBills>>, today: string) {
  if (!bills.length) return botText("Tiada bil tertunggak atau perlu dibayar dalam 30 hari akan datang.");
  return botText("Bil tertunggak dan bil dalam 30 hari akan datang:\n{0}{1}", bills.slice(0, 10).map((bill, index) =>
    `${index + 1}. ${bill.name} · ${formatMyr(bill.amount)} · ${bill.nextDueOn}${bill.nextDueOn < today ? botText(" (tertunggak)") : ""}${bill.progress ? ` · ${bill.progress}` : ""}`).join("\n"), bills.length > 10 ? botText("\nBuka DuitFlow untuk semua bil.") : "");
}

export async function readAccount(userId: string, sender: string, connectionId: string, tools: AccountTool[],
  input: Pick<Input, "text" | "categories" | "walletId" | "brief"> & { question: string; now: Date; previousPeriod?: string }) {
  const { question, now, previousPeriod } = input;
  const today = todayInMalaysia(now);
  const annual = tools.includes("annual");
  const year = annual && reportYear(question, now);
  if (annual && (!year || tools.some(tool => ["income", "spending", "net", "budgets"].includes(tool)))) return { error: botText("Saya perlukan satu tahun, contohnya 2025.") };
  const range = historyRange(question, now);
  const monthly = tools.every(t => ["net", "income", "spending", "budgets", "monthly_plan"].includes(t));
  const month = range?.from.slice(0, 7);
  if (!annual && hasHistoryPeriod(question) && (!monthly || !month || range?.from !== month + "-01" || range.to !== monthDates(month).to)) {
    return { error: tools.includes("wallets") ? botText("Baki dompet ini setakat hari ini. Untuk tempoh tertentu saya boleh semak pendapatan atau belanja.") : botText("Perlu satu tempoh yang jelas sebelum saya boleh semak.") };
  }
  if (unboundNumbers(question) && !annual && !tools.includes("split") && !tools.includes("wallet_scenario"))
    return { error: botText("Nak catat bayaran yang sudah dibuat atau semak anggaran sahaja?") };
  const period = previousPeriod ?? (year ? year + "-01" : month ?? today.slice(0, 7));
  const blocks = [];
  const ids: string[] = [];
  for (const tool of tools) {
    if (tool === "bills") {
      const bills = await getTelegramBills(userId, sender, undefined, now);
      ids.push(...bills.slice(0, 10).map(b => b.id));
      blocks.push(billList(bills, today));
    } else blocks.push(await accountSection(userId, sender, connectionId, tool, { ...input, today, period }));
  }
  return { ids, text: blocks.join("\n\n"), period };
}
