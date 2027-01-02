import { botCategory, botText } from "@/lib/i18n/bot";
import { budgetWarning } from "@/lib/telegram/monthly";
import { Decimal, formatMyr } from "@/lib/finance/money";
import type { getTelegramReport, queryTelegramFinance } from "@/lib/telegram/dal";

export function renderRecordedNet(period: string, report: { income: string; expense: string; net: string }) {
  return botText("{0}\nPendapatan: {1}\nBelanja: {2}\nBersih direkod (pendapatan − belanja): {3}", period, formatMyr(report.income), formatMyr(report.expense), formatMyr(report.net));
}

export function renderMonthlyReport(report: Awaited<ReturnType<typeof getTelegramReport>>, month: string, view: "BALANCE" | "EXPENSE" | "FULL") {
  const base = renderRecordedNet(month, report);
  if (view === "BALANCE") return base;
  const breakdown = report.breakdown.map((row) => `${row.categoryName}: ${formatMyr(row.amount)}`).join("\n") || botText("Tiada belanja.");
  if (view === "EXPENSE") {
    const label = report.breakdown.length === 10 ? botText("Kategori belanja teratas") : botText("Belanja mengikut kategori");
    return botText("Laporan perbelanjaan {0}\nJumlah belanja: {1}\n{2}\n{3}", month, formatMyr(report.expense), label, breakdown);
  }
  const recent = report.recent.map((row, index) => `${index + 1}. ${row.occurredOn} · ${row.description}: ${formatMyr(row.amount)} (${row.type === "INCOME" ? botText("pendapatan") : botText("belanja")})`).join("\n") || botText("Tiada transaksi.");
  return botText("{0}\nBelanja mengikut kategori:\n{1}\nTransaksi terkini:\n{2}", base, breakdown, recent);
}

export type FinanceAnswer = Awaited<ReturnType<typeof queryTelegramFinance>>;

function renderAnalysis(result: Extract<FinanceAnswer, { kind: "ANALYSIS" }>) {
  const period = `${result.month}${result.monthToDate ? botText(" setakat hari ini") : ""}`;
  if (!result.hasRecords) {
    return botText("Belum ada transaksi direkod untuk {0}. Untuk mula, catat pendapatan, bil tetap dan belanja harian. Dari situ kita boleh tengok kategori mana yang sesuai diberi had.", period);
  }
  const lines = [
    `${result.focus === "SAVINGS" ? botText("Ruang untuk berjimat") : botText("Ringkasan kewangan")} · ${period}`,
    botText("Pendapatan {0} · Belanja {1} · Bersih direkod {2}", formatMyr(result.income), formatMyr(result.expense), formatMyr(result.net)),
  ];
  if (result.change !== null && result.previousExpense !== null) {
    const change = new Decimal(result.change);
    const baseline = `${result.monthToDate ? botText("tempoh sepadan (hari 1–{0}) pada ", result.comparisonDays) : botText("bulan ")}${result.previousMonth} (${formatMyr(result.previousExpense)})`;
    lines.push(change.isZero() ? botText("Belanja sama dengan {0}.", baseline)
      : botText("Belanja {0} {1} berbanding {2}.", change.isNegative() ? botText("turun") : botText("naik"), formatMyr(change.abs().toFixed(2)), baseline));
  }
  if (result.top) lines.push(botText("Kategori belanja terbesar ialah {0}, {1}.", result.top.name, formatMyr(result.top.amount)));
  for (const warning of result.warnings) {
    const remaining = new Decimal(warning.remaining);
    const progress = remaining.isNegative() ? botText("terlebih {0}", formatMyr(remaining.abs().toFixed(2)))
      : remaining.isZero() ? botText("had sudah digunakan sepenuhnya") : botText("baki {0}", formatMyr(warning.remaining));
    lines.push(botText("Bajet {0} · {1} daripada {2}, {3}.", warning.categoryName, formatMyr(warning.spent), formatMyr(warning.limit), progress));
  }
  const reviewCategory = result.warnings[0]?.categoryName ?? result.top?.name;
  if (reviewCategory) lines.push(botText("Untuk berjimat, mula dengan semak belian {0}. Selepas asingkan perbelanjaan wajib, pilih satu belian yang boleh dikurangkan atau ditangguh.", reviewCategory));
  else lines.push(botText("Catat belanja harian untuk nampak kategori mana yang sesuai disemak."));
  return lines.join("\n");
}

function renderPurchaseCheck(result: Extract<FinanceAnswer, { kind: "PURCHASE" }>) {
  const { budget, amount, month } = result;
  const categoryName = botCategory(result.categoryName, result.categoryId);
  if (!budget) return botText("Bajet {0} untuk {1} belum ditetapkan. Tetapkan had kategori di DuitFlow untuk semak pembelian {2} ini.", categoryName, month, formatMyr(amount));
  const after = new Decimal(budget.after);
  const effect = after.isNegative() ? botText("bajet akan terlebih {0}", formatMyr(after.abs().toFixed(2)))
    : after.isZero() ? botText("had bajet akan digunakan sepenuhnya") : botText("baki bajet jadi {0}", formatMyr(budget.after));
  return botText("Simulasi bajet {0} · {1}\nHad {2} · Dah belanja {3} · Baki {4}\nJika tambah {5}, {6}.", categoryName, month, formatMyr(budget.limit), formatMyr(budget.spent), formatMyr(budget.remaining), formatMyr(amount), effect);
}

export function renderFinanceAnswer(result: FinanceAnswer, conversational = false) {
  if (conversational) {
    if (result.kind === "SPEND") return botText("Untuk {0}, anda belanja {1} bagi {2}.", result.month, formatMyr(result.amount), result.categoryName);
    if (result.kind === "NET") return botText("Untuk {0}, saya nampak pendapatan {1} dan belanja {2}. Bersih direkod ialah {3}.",
      result.month, formatMyr(result.income), formatMyr(result.expense), formatMyr(result.net));
    if (result.kind === "TOP" && result.rows.length) {
      const [first, ...rest] = result.rows;
      return [botText("Untuk {0}, belanja terbesar ialah {1} ({2}).", result.month, first.categoryName, formatMyr(first.amount)),
        ...rest.map((row) => row.categoryName + " · " + formatMyr(row.amount))].join("\n");
    }
  }
  switch (result.kind) {
    case "FUTURE_PERIOD": return botText("Pilih bulan ini atau bulan yang sudah lepas untuk semak rekod.");
    case "ANALYSIS": return renderAnalysis(result);
    case "TREND": return botText("Trend belanja yang direkod\n{0}", result.rows.map((row) => `${row.month}${row.partial ? botText(" (setakat hari ini)") : ""} · ${formatMyr(row.amount)}`).join("\n"));
    case "PURCHASE": return renderPurchaseCheck(result);
    case "PURCHASE_AMOUNT": return botText("Berapa harga untuk kategori {0}? Balas dengan amaun seperti RM50 untuk semak bajet {1}.", botCategory(result.categoryName, result.categoryId), result.month);
    case "PURCHASE_DETAILS": return botText("Sebut amaun dan satu kategori bajet supaya saya boleh kira kesannya. Contoh ‘Boleh spend RM100 untuk makan?’");
    case "UNKNOWN_CATEGORY": return botText("Kategori tidak jelas. Hantar semula soalan dengan nama kategori tepat daripada senarai web anda, atau gunakan /report atau /budget.");
    case "NET": return renderRecordedNet(result.month, result);
    case "SPEND": return `${result.month} · ${result.categoryName}: ${formatMyr(result.amount)}`;
    case "TOTAL": return botText("Jumlah {0} yang direkod untuk {1} ialah {2}.", result.type === "EXPENSE" ? botText("belanja") : botText("pendapatan"), result.month, formatMyr(result.amount));
    case "REPORT": return renderMonthlyReport(result.report, result.month, result.view);
    case "TOP": return botText("Kategori belanja tertinggi {0}:\n{1}", result.month, result.rows.map((row) => `${row.categoryName}: ${formatMyr(row.amount)}`).join("\n") || botText("Tiada belanja."));
    case "BUDGET": return botText("Bajet {0}:\n{1}", result.month, result.rows.map(row =>
      botText("{0}: belanja {1} / {2}; baki {3} ({4}%)", row.categoryName, formatMyr(row.spent), formatMyr(row.limit), formatMyr(row.remaining), row.percent) +
      budgetWarning(row.spent, row.limit, row.warningAt)).join("\n") || botText("Tiada bajet. Cuba ‘Bajet makan {0} RM400’.", result.month));
    case "RECENT": return botText("Transaksi terkini:\n{0}", result.rows.map((row, index) => `${index + 1}. ${row.occurredOn} · ${row.description}: ${formatMyr(row.amount)} (${row.type === "INCOME" ? botText("pendapatan") : botText("belanja")})`).join("\n") || botText("Tiada transaksi."));
  }
}
