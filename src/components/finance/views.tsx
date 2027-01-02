import { WalletImpact, WalletSelect } from "@/components/finance/wallet-select";
import { PrivateAmount, AmountInput } from "@/components/finance/privacy";
import { getTranslations } from "@/lib/i18n/server";
import type { ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { categoryHref } from "@/lib/finance/ledger-links";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { shiftMonth, todayInMalaysia } from "@/lib/finance/dates";
import { MonthMenu } from "./month-menu";
import type { listBudgets, listCategories } from "@/lib/finance/dal";
import { TypeCategoryFields } from "./type-category-fields";
import { EntryFields } from "./entry-fields";
import { WalletMascot } from "./wallet-mascot";
import { InteractiveTrendPlot, type TrendPoint } from "./interactive-trend-plot";

export type Categories = (Awaited<ReturnType<typeof listCategories>>[number] & { frequency?: number })[];

export async function CategorySelect({ categories, value, expenseOnly = false }: { categories: Categories; value?: string; expenseOnly?: boolean }) {
  const t = await getTranslations();
  return <label>{t("Kategori")}<select name="categoryId" defaultValue={value ?? ""} required>
    <option value="" disabled>{t("Pilih kategori")}</option>
    {categories.filter((category) => !expenseOnly || category.transactionType === "EXPENSE").map((category) => <option key={category.id} value={category.id}>{t.category(category.name, category.id)} ({category.transactionType === "INCOME" ? t("Pendapatan") : t("Perbelanjaan")})</option>)}
  </select></label>;
}

export async function TransactionFields({ categories, value }: { categories: Categories; value?: { amount: string; type: Categories[number]["transactionType"]; categoryId: string; description: string; occurredOn: string; isBillPayment: boolean; inOpening?:boolean; financialAccountId: string | null; tags: string[] } }) {
  const t = await getTranslations();
  if (!value) return <EntryFields categories={categories} initialDate={todayInMalaysia()} />;
  return <>
    <TypeCategoryFields categories={categories} initialType={value.type} initialCategory={value.categoryId} />
    <TransactionDetailsFields value={value} payment={value.isBillPayment} />
    <WalletSelect optional initial={value.financialAccountId} />{!value.isBillPayment && <WalletImpact editing included={value.inOpening}/> }
    <label>{t("Projek & tag")}<input name="tags" maxLength={350} defaultValue={value.tags.join(", ")} placeholder={t("Percutian, Keluarga")} /></label>
  </>;
}

export async function TransactionDetailsFields({ value, payment = false, initialDate, children }: {
  value?: { amount: string; description: string; occurredOn: string };
  payment?: boolean;
  initialDate?: string;
  children?: ReactNode;
}) {
  const t = await getTranslations();
  return <>
    <label>{t("Amaun (MYR)")}<AmountInput name="amount" inputMode="decimal" defaultValue={value?.amount} placeholder="RM12.50" maxLength={80} title={t("Amaun positif, maksimum dua tempat perpuluhan. Contoh: RM12.50 atau 12 ringgit 50 sen.")} required /></label>
    {children}
    <label>{t("Keterangan")}<input name="description" defaultValue={value?.description} placeholder={t("Contoh: Makan tengah hari")} maxLength={500} required /></label>
    <label>{t("Tarikh")}<input name="occurredOn" type="date" defaultValue={value?.occurredOn ?? initialDate ?? todayInMalaysia()} min="2000-01-01" max={payment ? todayInMalaysia() : "2100-12-31"} required /></label>
  </>;
}

export async function MonthPicker({ period }: { period: string }) {
  const t = await getTranslations();
  const current = todayInMalaysia().slice(0, 7);
  const arrow = (step: -1 | 1) => {
    const month = shiftMonth(period, step);
    const label = step === -1 ? t("Bulan sebelumnya") : t("Bulan seterusnya");
    return month < "2000-01" || month > "2100-12"
      ? <span className="month-step" aria-hidden="true"><Icon name="chevron" /></span>
      : <Link className="month-step" prefetch={false} href={`?month=${month}`} aria-label={label}><Icon name="chevron" /></Link>;
  };
  return <nav className="month-picker" aria-label={t("Pilihan bulan")}>
    {arrow(-1)}
    <MonthMenu period={period} current={current} />
    {arrow(1)}
  </nav>;
}

export async function BudgetStatus({ budget, compact = false, showWarning = true }: {
  budget: Omit<Awaited<ReturnType<typeof listBudgets>>[number], "version" | "fromPlan">;
  compact?: boolean; showWarning?: boolean;
}) {
  const t = await getTranslations();
  return <div className="budget-status" data-status={showWarning ? budget.status : undefined}>
    <div className="budget-usage"><strong>{budget.percent}%</strong><span>{t("digunakan")}</span></div>
    <progress aria-label={t("Penggunaan bajet {0}", t.category(budget.categoryName, budget.categoryId))} max={100} value={budget.bar} />
    <p><PrivateAmount>{formatMyr(budget.spent)}</PrivateAmount> {t("daripada")} <PrivateAmount>{formatMyr(budget.limitAmount)}</PrivateAmount></p>
    <p className="budget-remaining"><span>{t("Baki")}</span><strong><PrivateAmount>{formatMyr(budget.remaining)}</PrivateAmount></strong></p>
    {showWarning && (!compact || budget.status !== "OK") && <p className={budget.status === "OK" ? "" : "budget-warning"}>
      {budget.status !== "OK" && <WalletMascot mood={budget.status === "EXCEEDED" ? "surprised" : "worried"} />}
      {budget.status === "EXCEEDED" ? t("Had bajet dicapai atau dilebihi (100%).") : budget.status === "WARNING" ? t("Amaran: sekurang-kurangnya {0}% telah digunakan.", budget.warningAt) : t("Amaran bermula pada {0}%.", budget.warningAt)}
    </p>}
  </div>;
}

export async function TrendChart({ rows, interactive = false }: { rows: { month: string; income: string; expense: string }[]; interactive?: boolean }) {
  const t = await getTranslations();
  const maximum = rows.reduce((max, row) => Decimal.max(max, row.income, row.expense), new Decimal(0));
  const expenseMax = rows.reduce((max, row) => Decimal.max(max, row.expense), new Decimal(0));
  const height = (value: string, scale = maximum) => scale.isZero() ? "0%" : `${new Decimal(value).div(scale).mul(100).toFixed(2)}%`;
  const points: TrendPoint[] = maximum.isZero() ? [] : rows.map((row) => {
    const date = new Date(`${row.month}-01T00:00:00Z`);
    return {
      month: row.month,
      label: t.shortMonth.format(date),
      period: t.month.format(date),
      income: formatMyr(row.income),
      expense: formatMyr(row.expense),
      incomeHeight: height(row.income),
      expenseHeight: height(row.expense),
      expenseOnlyHeight: height(row.expense, expenseMax),
    };
  });
  return <figure className="trend-chart">
    {!points.length ? <p className="chart-empty">{t("Belum ada transaksi dalam tempoh enam bulan ini.")}</p> :
      interactive ? <InteractiveTrendPlot points={points} scale={formatMyr(maximum.toFixed(2))}
        expenseScale={expenseMax.isZero() ? null : formatMyr(expenseMax.toFixed(2))} /> : <>
      <figcaption className="legend"><span>{t("Pendapatan")}</span><span>{t("Perbelanjaan")}</span></figcaption>
      <div className="chart-frame">
        <div className="plot-scale" aria-hidden="true"><span>{formatMyr(maximum.toFixed(2))}</span><span>RM 0</span></div>
        <div className="plot" aria-hidden="true">{points.map((point) => <div key={point.month} className="plot-month">
            <div className="plot-pair"><i style={{ height: point.incomeHeight }} /><i style={{ height: point.expenseHeight }} /></div>
            <span>{point.label}</span>
          </div>)}</div>
      </div>
    </>}
    <details className="chart-data"><summary>{t("Lihat angka bulanan")}</summary><table>
      <caption className="sr-only">{t("Pendapatan dan perbelanjaan mengikut bulan")}</caption>
      <thead><tr><th scope="col">{t("Bulan")}</th><th scope="col">{t("Pendapatan")}</th><th scope="col">{t("Perbelanjaan")}</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.month}>
        <th scope="row">{interactive && row.month >= "2000-01"
          ? <Link prefetch={false} href={`/dashboard?month=${row.month}`}>{row.month}</Link>
          : row.month}</th>
        <td><PrivateAmount>{formatMyr(row.income)}</PrivateAmount></td><td><PrivateAmount>{formatMyr(row.expense)}</PrivateAmount></td>
      </tr>)}</tbody>
    </table></details>
  </figure>;
}

type BreakdownRow = { name: string; amount: string; categoryId?: string };

const categoryColors = ["#ff773c", "#ac93ec", "#58c495", "#ffcc50", "#7fc0ef", "#ff96a4"];

function ringBackground(rows: BreakdownRow[], total: string) {
  // Use cumulative amounts to keep adjacent edges aligned despite rounding.
  let spent = new Decimal(0);
  const segments = [];
  for (const [index, row] of rows.entries()) {
    const start = spent.div(total).mul(100).toFixed(3);
    spent = spent.plus(row.amount);
    const end = spent.div(total).mul(100).toFixed(3);
    segments.push(`${categoryColors[index]} ${start}% ${end}%`);
  }
  return `conic-gradient(${segments.join(", ")})`;
}

export async function ExpenseBreakdown({ rows, total, period }: { rows: BreakdownRow[]; total: string; period?: string }) {
  const t = await getTranslations();
  if (!rows.length || new Decimal(total).isZero()) return <p className="empty-state">{t("Belum ada perbelanjaan bulan ini.")}</p>;
  const showRing = rows.length > 1 && rows.length <= categoryColors.length;
  const shares = rows.toSorted((a, b) => new Decimal(b.amount).cmp(a.amount)).map((row, index) => ({
    ...row, color: showRing ? categoryColors[index] : undefined,
    percent: new Decimal(row.amount).div(total).mul(100).toFixed(1),
  }));

  return <div className="category-chart">
    <div className={showRing ? "category-split" : undefined}>
      {showRing && <div className="category-ring" style={{ background: ringBackground(shares, total) }}>
        <div><span>{t("Jumlah")}</span><strong><PrivateAmount>{formatMyr(total)}</PrivateAmount></strong></div>
      </div>}
      <ul className="breakdown">{shares.map((row) => <li key={row.name}>
        <div className="category-line">
          {showRing && <i style={{ background: row.color }} />}
          {period && row.categoryId
            ? <Link prefetch={false} className="category-records" href={categoryHref(period, row.categoryId)}>
              {t.category(row.name, row.categoryId)} <Icon name="outward" size={14} />
            </Link>
            : <span>{t.category(row.name, row.categoryId)}</span>}
          <strong><PrivateAmount>{formatMyr(row.amount)}</PrivateAmount></strong>
        </div>
        <div className="breakdown-share">
          <div className="breakdown-meter"><i style={{ width: `${row.percent}%`, background: row.color }} /></div>
          <small>{row.percent}%<span className="sr-only"> {t("daripada perbelanjaan")}</span></small>
        </div>
      </li>)}</ul>
    </div>
  </div>;
}
