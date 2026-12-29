import { FinanceRefresh } from "@/components/finance/finance-refresh";
import { getWalletBook } from "@/lib/finance/wallets";
import { getTranslations } from "@/lib/i18n/server";
import Link from "next/link";
import { Fragment } from "react";
import { requirePageUser } from "@/lib/auth/session";
import { getDashboard, getUpcomingBills } from "@/lib/finance/dal";
import { StartingSummary, Summary } from "@/components/finance/summary";
import { Icon } from "@/components/icon";
import { invalidFiltersMessage, selectedMonth, type SearchParams } from "@/lib/finance/page-params";
import { BudgetStatus, ExpenseBreakdown, MonthPicker, TrendChart } from "@/components/finance/views";
import { QuickTransaction } from "@/components/finance/quick-transaction";
import { todayInMalaysia } from "@/lib/finance/dates";
import { categoryHref } from "@/lib/finance/ledger-links";
import { PrivateAmount } from "@/components/finance/privacy";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { RecentActivity } from "@/components/finance/recent-activity";
import { UpcomingBills } from "@/components/finance/upcoming-bills";
import { WalletMascot } from "@/components/finance/wallet-mascot";
import { DailyAllowance, PaydayLink, PlanningOverview } from "@/components/finance/planning-overview";
import { planningHref } from "@/components/finance/planning-links";
import { BalanceRollover } from "./balance-rollover";
import { BudgetItems } from "./budget-items";
import { MonthlyOverview } from "@/components/finance/monthly-overview";
import "./activity.css";
import "./overview.css";

export const metadata = { title: "Dashboard — DuitFlow" };

export default async function DashboardPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations();
  const user = await requirePageUser();
  const { month, report } = await searchParams;
  const now = new Date();
  const today = todayInMalaysia(now);
  const period = selectedMonth(month ?? today.slice(0, 7));
  if (!period) return <p role="alert">{t(invalidFiltersMessage)} <Link href="/dashboard">{t("Tetapkan semula")}</Link></p>;
  const [dashboard, bills, wallets] = await Promise.all([getDashboard(user.id, period, now), getUpcomingBills(user.id, now), getWalletBook(user.id)]);
  const { categories, recordCount, budgets, change, reachedGoal, planning } = dashboard;
  const overdueDebts = planning?.debts?.overdue ?? 0;
  const compared = categories.find(category => category.id === change?.categoryId);
  const warnings = budgets.filter(({ status }) => status !== "OK").length;
  const hasTrend = dashboard.trend.some((row) => !new Decimal(row.income).isZero() || !new Decimal(row.expense).isZero());
  const hasSpending = dashboard.breakdown.length > 0;
  const nextBill = bills.occurrences[0];
  const billDueSoon = nextBill && Date.parse(nextBill.dueOn) - Date.parse(today) <= 2 * 86_400_000;
  const hasAlerts = warnings > 0 || bills.overdue > 0 || billDueSoon || overdueDebts > 0;
  const hasOverview = hasTrend || budgets.length > 0 || hasAlerts || bills.occurrences.length > 0;
  const billLabel = bills.overdue ? t("{0} bil tertunggak", bills.overdue) :
    bills.occurrences.length === 1 && nextBill.dueOn === today ? t("1 bil hari ini") :
    bills.occurrences.length ? t("{0} bil akan datang", bills.occurrences.length) : t("Bil berulang");
  const walletLinks = <>
    {wallets.rows.map(w => <Link key={w.id} href={`/transactions?walletId=${encodeURIComponent(w.id)}`} prefetch={false}>
      <span>{w.name}</span><strong><PrivateAmount>{formatMyr(w.balance)}</PrivateAmount></strong>
    </Link>)}
    <Link href="/wallets" className="inline-link" aria-label={t("Urus dompet")} title={t("Urus dompet")}>
      <span>{t("Urus dompet")}</span> <Icon name="arrow" />
    </Link>
  </>;
  const walletTotal = <>
    <span><Icon name="wallet" />{t("Baki hari ini")}</span>
    <strong>{wallets.rows.length ? <PrivateAmount>{formatMyr(wallets.total)}</PrivateAmount> : t("Tambah dompet pertama")}</strong>
  </>;
  const shortcuts = [
    { id: "bil", icon: "receipt", label: billLabel, alert: bills.overdue > 0 || billDueSoon },
    { id: "bajet", icon: warnings ? "alert" : "wallet", label: warnings ? t("{0} amaran bajet", warnings) : budgets.length ? t("{0} bajet", budgets.length) : dashboard.integrated ? t("Had Kategori") : t("Belum ada bajet"), alert: warnings > 0 },
    { id: "terkini", icon: "net", label: t("{0} transaksi", recordCount), alert: false },
    { id: hasSpending ? "kategori" : "trend", icon: hasSpending ? "pie" : "chart", label: hasSpending ? t("Pecahan belanja") : t("Trend enam bulan"), alert: false },
  ] as const;
  return <div className="dashboard-page">
    <FinanceRefresh />
    {(planning?.partialMonth || planning?.paydayBalance) && <BalanceRollover today={today} />}
    <header className="workspace-heading dashboard-heading">
      <div className="dashboard-title">
        <p><Icon name="sparkle" size={17} />{t("Selamat datang,")} {user.name}.</p>
        <h1 className="account-title">Dashboard</h1>
      </div>
      <div className="workspace-tools">
        <MonthPicker key={period} period={period} />
        {categories.length ? <QuickTransaction key={`add-${period}`} period={period} categories={categories} today={today} />
          : <Link className="button" href="/categories">{t("Tambah kategori")}</Link>}
      </div>
    </header>
    <div className="month-overview month-change" key={period}>
      {planning?.partialMonth
        ? <StartingSummary partial={planning.partialMonth} totals={dashboard} period={period} />
        : <Summary totals={dashboard} period={period} linkRecords />}
      {planning?.paydayBalance && <PaydayLink plan={planning.paydayBalance} />}
      {dashboard.integrated && <MonthlyOverview plan={dashboard.integrated} openReport={report === "monthly"} showDaily={!planning?.paydayBalance}>
        {dashboard.budgetActions && <BudgetItems month={period} today={today} categories={categories}
          closable={dashboard.integrated.closable} surplusSaved={dashboard.integrated.surplusSaved}
          closeAmount={dashboard.integrated.closeAmount} groups={dashboard.integrated.groups} {...dashboard.budgetActions} />}
      </MonthlyOverview>}
      {!dashboard.integrated && planning?.salary && <DailyAllowance salary={planning.salary} />}
      {!dashboard.integrated && planning && !planning.salary && !planning.paydayBalance && !planning.partialMonth && <PaydayLink plan={null} />}
      {wallets.enabled && <section className="overview-wallets" aria-label={t("Dompet")}>
        {wallets.rows.length <= 2 && <div className="wallet-strip desktop-only">
          <Link href="/wallets">{walletTotal}</Link>{walletLinks}
        </div>}
        {wallets.rows.length ? <details className={wallets.rows.length <= 2 ? "mobile-only" : undefined}>
          <summary>{walletTotal}<Icon name="chevron" size={16} /></summary>
          {walletLinks}
        </details> : <Link className="mobile-only" href="/wallets">{walletTotal}</Link>}
      </section>}
      <nav className={hasOverview ? "dashboard-shortcuts" : "dashboard-shortcuts mobile-only"} aria-label={t("Bahagian dashboard")}>
        {hasAlerts && <strong className="attention-title">{t("Perlu perhatian")}</strong>}
        {overdueDebts > 0 && <Link href={planningHref("debts")} data-alert="true">
          <Icon name="net" />{t("{0} hutang tertunggak", overdueDebts)}<Icon name="arrow" size={15} />
        </Link>}
        {shortcuts.toSorted((a, b) => Number(b.alert) - Number(a.alert)).map(item => <Fragment key={item.id}>
          {item.id === "bil" && <Link className="mobile-only" href={bills.overdue ? "/bills#tertunggak" : "/bills"} data-alert={item.alert}>
            <Icon name="receipt" />{billLabel}<Icon name="arrow" size={15} />
          </Link>}
          <a href={`#${item.id}`} className={item.id === "bajet" ? undefined : "desktop-only"} data-alert={item.alert}>
            <Icon name={item.icon} />{item.label}<Icon name="chevron" size={15} />
          </a>
        </Fragment>)}
      </nav>
    </div>
    <div className="dashboard-activity" data-integrated={!!dashboard.integrated}>
      <div className="dashboard-column">
        <RecentActivity hasCategories={categories.length > 0} rows={dashboard.recent} period={period} spendingDays={dashboard.spendingDays} />
        {reachedGoal && <div className="goal-reached">
          <WalletMascot mood="celebrating" />
          <div><strong>{t("Sasaran simpanan tercapai!")}</strong><p><Link href={planningHref("goals")}>{t("Tabung")} →</Link></p></div>
        </div>}
        {planning && <PlanningOverview data={planning} />}
        <section id="trend" tabIndex={-1} className="dashboard-card" aria-labelledby="trend-title">
          <header className="activity-heading"><h2 id="trend-title"><Icon name="chart" />{t("Trend enam bulan")}</h2></header>
          <div className="dashboard-card-body">
            {change && compared && <div className="spending-insight">
              <Icon name="sparkle" />
              <p>{t(change.increased ? "Belanja {0} naik {1}% berbanding bulan lalu." : "Belanja {0} turun {1}% berbanding bulan lalu.",
                t.category(compared.name, compared.id), change.percent.replace(/\.0$/, ""))}
                {change.days && <> {t("Perbandingan hingga hari ke-{0} bagi kedua-dua bulan.", change.days)}</>}
              </p>
            </div>}
            <TrendChart key={period} rows={dashboard.trend} interactive />
          </div>
        </section>
      </div>
      <div className="dashboard-column">
        <div className="dashboard-review">
          {dashboard.integrated && <UpcomingBills bills={bills} today={today} />}
          {hasSpending && <section id="kategori" tabIndex={-1} className="dashboard-card" aria-labelledby="breakdown-title">
            <header className="activity-heading"><h2 id="breakdown-title"><Icon name="pie" />{t("Perbelanjaan mengikut kategori")}</h2></header>
            <div className="dashboard-card-body"><ExpenseBreakdown rows={dashboard.breakdown} total={dashboard.expense} period={period} /></div>
          </section>}
          {!dashboard.integrated && <UpcomingBills bills={bills} today={today} />}
        </div>
        <section id="bajet" tabIndex={-1} className="dashboard-card" aria-labelledby="budget-title">
          <header className="activity-heading">
            <h2 id="budget-title"><Icon name="wallet" />{budgets.length || dashboard.integrated ? t("Had Kategori") : t("Bajet Bulanan")}</h2>
            <Link className="activity-link" href={`/budgets${budgets.length || dashboard.integrated ? "/limits" : ""}?month=${period}`}>
              {budgets.length || dashboard.integrated ? t("Urus bajet") : t("Tetapkan bajet")} <Icon name="arrow" size={16} />
            </Link>
          </header>
          {budgets.length ? <div className="budget-items">{budgets.map((budget) =>
            <section key={budget.id}>
              <h3><Link prefetch={false} href={categoryHref(period, budget.categoryId)}
                aria-label={t("Semak perbelanjaan bajet {0}", t.category(budget.categoryName, budget.categoryId))}>
                {t.category(budget.categoryName, budget.categoryId)} <Icon name="outward" size={14} />
              </Link></h3>
              <BudgetStatus budget={budget} compact />
            </section>
          )}</div> : <div className="dashboard-empty empty-hint">
            <WalletMascot mood="planning" />
            <p>{dashboard.integrated ? t("Tetapkan had belanja mengikut kategori untuk memantau baki dan menerima amaran.") :
              t("Mulakan bajet dengan nama item dan amaun.")}</p>
          </div>}
        </section>
      </div>
    </div>
  </div>;
}
