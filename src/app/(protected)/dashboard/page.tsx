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
import { displayDate, monthRange, todayInMalaysia } from "@/lib/finance/dates";
import { approachingPayday, displayCycleDates, periodDates } from "@/lib/finance/budget-period";
import { categoryHref, ledgerHref } from "@/lib/finance/ledger-links";
import { PrivateAmount } from "@/components/finance/privacy";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { RecentActivity } from "@/components/finance/recent-activity";
import { UpcomingBills } from "@/components/finance/upcoming-bills";
import { WalletMascot } from "@/components/finance/wallet-mascot";
import { DailyAllowance, PaydayLink, PlanningOverview } from "@/components/finance/planning-overview";
import { planningHref } from "@/components/finance/planning-links";
import { BalanceRollover } from "./balance-rollover";
import { PaydaySurplus } from "./payday-surplus";
import { BudgetItems } from "./budget-items";
import { MonthlyOverview } from "@/components/finance/monthly-overview";
import { DashboardBalance, WalletBalance } from "./dashboard-balance";
import { SpendingInsights } from "./spending-insights";
import "./activity.css";
import "./overview.css";
import "./balance.css";

export const metadata = { title: "Dashboard — DuitFlow" };

export default async function DashboardPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations();
  const user = await requirePageUser();
  const { month, report } = await searchParams;
  const now = new Date();
  const today = todayInMalaysia(now);
  const period = selectedMonth(month ?? today.slice(0, 7));
  if (!period) return <p role="alert">{t(invalidFiltersMessage)} <Link href="/dashboard">{t("Tetapkan semula")}</Link></p>;
  const [dashboard, bills, wallets] = await Promise.all([getDashboard(user.id, period, now, report === "monthly"), getUpcomingBills(user.id, now), getWalletBook(user.id)]);
  const { categories, recordCount, budgets, integrated, reachedGoal, planning } = dashboard;
  const cycle = integrated?.cycle;
  const payday = cycle && planning && integrated.closeAmount === null && report !== "monthly"
    ? approachingPayday(cycle, today) : null;
  const ended = dashboard.endedCycle;
  const cycleLabel = (month: string) => t.month.format(monthRange(month).start);
  const cycleDate = (value: string) => displayDate(value, t.locale);
  const editPayday = (label: string) => <Link className="cycle-edit" href={"/budgets?month=" + label + "&arrival=edit#tempoh"}
    aria-label={t("Ubah tarikh gaji")} title={t("Ubah tarikh gaji")}><Icon name="edit" size={17} /></Link>;
  const overdueDebts = planning?.debts?.overdue ?? 0;
  const showLimits = dashboard.categoryDisplay !== "hidden";
  const alertEnabled = (status: string) => dashboard.categoryAlerts !== "hidden" &&
    (status === "EXCEEDED" || (dashboard.categoryAlerts === "all" && status === "WARNING"));
  const warnings = budgets.filter(({ status }) => alertEnabled(status)).length;
  const limitMonth = budgets.find(row => row.fromPlan)?.period ?? period;
  const limitsHref = `/budgets/limits?month=${limitMonth}`;
  const spendingWallets = wallets.rows.filter(row => !row.savingsOnly);
  const wallet = planning && report !== "monthly" && spendingWallets.length > 0
    ? { balance: wallets.spending, rows: spendingWallets }
    : undefined;
  const showPlan = integrated && !(planning && cycle && today < cycle.start);
  const combineWallet = !!wallet && showPlan && integrated.closeAmount === null && integrated.days > 0;
  const hasTrend = dashboard.trend.some((row) => !new Decimal(row.income).isZero() || !new Decimal(row.expense).isZero());
  const hasSpending = dashboard.breakdown.length > 0;
  const nextBill = bills.occurrences[0];
  const billDueSoon = nextBill && Date.parse(nextBill.dueOn) - Date.parse(today) <= 2 * 86_400_000;
  const hasAlerts = warnings > 0 || bills.overdue > 0 || billDueSoon || overdueDebts > 0;
  const hasOverview = !!integrated || hasTrend || budgets.length > 0 || hasAlerts || bills.occurrences.length > 0;
  const summary = planning?.partialMonth
    ? <StartingSummary partial={planning.partialMonth} totals={dashboard} period={period} />
    : <Summary totals={dashboard} period={period} linkRecords />;
  // Preserve the one-off starting balance and its calendar rollover.
  const summaryFirst = !wallet && !integrated && (!!planning?.partialMonth || !!planning?.paydayBalance || (!planning?.salary && !hasAlerts));
  const billLabel = bills.overdue ? t("{0} bil tertunggak", bills.overdue) :
    bills.occurrences.length === 1 && nextBill.dueOn === today ? t("1 bil hari ini") :
    bills.occurrences.length ? t("{0} bil akan datang", bills.occurrences.length) : t("Bil berulang");
  const allowance = planning?.paydayBalance && !combineWallet ? <PaydayLink plan={planning.paydayBalance} />
    : !integrated && planning?.salary ? <DailyAllowance salary={planning.salary} />
    : !integrated && planning && !planning.paydayBalance && !planning.partialMonth && !planning.paydaySurplus
      ? <PaydayLink plan={null} /> : null;
  const shortcuts = [
    { id: "bil", icon: "receipt", label: billLabel, alert: bills.overdue > 0 || billDueSoon },
    { id: "bajet", icon: warnings ? "alert" : "wallet", label: warnings ? t("{0} amaran bajet", warnings) : budgets.length ? t("{0} bajet", budgets.length) : dashboard.integrated ? t("Had Kategori") : t("Belum ada bajet"), alert: warnings > 0 },
    { id: "terkini", icon: "net", label: t("{0} transaksi", recordCount), alert: false },
    { id: hasSpending ? "kategori" : "trend", icon: hasSpending ? "pie" : "chart", label: hasSpending ? t("Pecahan belanja") : t("Trend enam bulan"), alert: false },
  ] as const;
  return <div className="dashboard-page">
    <FinanceRefresh />
    {(planning?.partialMonth || planning?.paydayBalance || planning?.paydaySurplus || (planning && cycle)) && <BalanceRollover today={today} />}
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
      {wallet && !combineWallet && <div className="wallet-summary">
        <WalletBalance wallet={wallet} />
        {allowance}
      </div>}
      {integrated && cycle && <section className="cycle-banner">
        <div className="cycle-info"><h2><Icon name="calendar" size={17} />
          {integrated.days ? t("Kitaran gaji aktif") : today < cycle.start ? t("Kitaran gaji akan datang") : t("Kitaran gaji tamat")}</h2>
          {integrated.closeAmount === null && editPayday(integrated.month)}
          <p>{displayCycleDates(cycle, t.locale)}{integrated.days > 0 && <> · {t("{0} hari berbaki", integrated.days)}</>}</p>

        </div>
        {payday && <div className="cycle-tools">
          <span>{t("Gaji pada {0}", cycleDate(payday))}</span>
          <Link href={"/budgets?month=" + integrated.month + "&arrival=1#tempoh"}>{t("Gaji dah masuk")}</Link>
        </div>}
      </section>}
      {showPlan && <DashboardBalance plan={integrated} wallet={combineWallet ? wallet : undefined}
        payday={planning?.paydayBalance} />}
      {ended && <div className="cycle-ended">
        <span>{t("Kitaran {0} sudah tamat.", cycleLabel(ended.month))}</span>
        <Link className="inline-link" href={"/budgets?month=" + ended.month + "&close=1"}>{t("Semak lebihan")} <Icon name="arrow" size={16} /></Link>
        {ended.month !== integrated?.month && editPayday(ended.month)}
      </div>}
      {summaryFirst && summary}
      {!wallet && allowance}
      {planning && <PaydaySurplus pending={planning.paydaySurplus} />}
      {wallets.enabled && planning && !wallets.rows.length && report !== "monthly" &&
        <Link className="inline-link wallet-create" href="/wallets"><Icon name="wallet" />{t("Tambah dompet pertama")}</Link>}
      <nav className={hasOverview ? "dashboard-shortcuts" : "dashboard-shortcuts mobile-only"} aria-label={t("Bahagian dashboard")}>
        {hasAlerts && <strong className="attention-title">{t("Perlu perhatian")}</strong>}
        {overdueDebts > 0 && <Link href={planningHref("debts")} data-alert="true">
          <Icon name="net" />{t("{0} hutang tertunggak", overdueDebts)}<Icon name="arrow" size={15} />
        </Link>}
        {shortcuts.toSorted((a, b) => Number(b.alert) - Number(a.alert)).map(item => item.id === "bajet" && !showLimits
          ? warnings > 0 && <Link key={item.id} href={limitsHref} data-alert="true"><Icon name="alert" />{item.label}<Icon name="chevron" size={15} /></Link>
          : <Fragment key={item.id}>
          {item.id === "bil" && <Link className="mobile-only" href={bills.overdue ? "/bills#tertunggak" : "/bills"} data-alert={item.alert}>
            <Icon name="receipt" />{billLabel}<Icon name="arrow" size={15} />
          </Link>}
          <a href={`#${item.id}`} className={item.id === "bajet" ? undefined : "desktop-only"} data-alert={item.alert}>
            <Icon name={item.icon} />{item.label}<Icon name="chevron" size={15} />
          </a>
        </Fragment>)}
      </nav>
      {!summaryFirst && summary}
      {integrated && <MonthlyOverview plan={integrated} openReport={report === "monthly"}>
          {dashboard.budgetActions && <BudgetItems month={integrated.month} cycle={cycle} today={today} categories={categories}
          closable={integrated.closable} surplusSaved={integrated.surplusSaved}
          closeAmount={integrated.closeAmount} groups={integrated.groups} {...dashboard.budgetActions} />}
      </MonthlyOverview>}
    </div>
    <div className="dashboard-activity">
      <div className="dashboard-column">
        <RecentActivity hasCategories={categories.length > 0} rows={dashboard.recent} period={period} spendingDays={dashboard.spendingDays} />
      {planning && <div className="df-compact"><Link href="/planning?tab=goals">{t("Caruman bulan ini")} · <b><PrivateAmount>{formatMyr(dashboard.calendarDeposits??"0.00")}</PrivateAmount></b></Link>
        <Link className="inline-link" href="/planning?tab=goals#external">{t("Rekod simpanan")} <Icon name="arrow" size={16}/></Link></div>}
        {reachedGoal && <div className="goal-reached">
          <WalletMascot mood="celebrating" />
          <div><strong>{t("Sasaran simpanan tercapai!")}</strong><p><Link href={planningHref("goals")}>{t("Tabung")} →</Link></p></div>
        </div>}
        {planning && <PlanningOverview data={planning} />}
        <section id="trend" tabIndex={-1} className="dashboard-card" aria-labelledby="trend-title">
          <header className="activity-heading"><h2 id="trend-title"><Icon name="chart" />{t("Trend enam bulan")}</h2></header>
          <div className="dashboard-card-body">
            <SpendingInsights dashboard={dashboard} period={period} />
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
        {showLimits && <section id="bajet" tabIndex={-1} className="dashboard-card" aria-labelledby="budget-title">
          <header className="activity-heading">
            <h2 id="budget-title"><Icon name="wallet" />{budgets.length || dashboard.integrated ? t("Had Kategori") : t("Bajet Bulanan")}</h2>
            <Link className="activity-link" href={budgets.length || dashboard.integrated ? limitsHref : "/budgets?month=" + period}>
              {budgets.length || dashboard.integrated ? t("Urus bajet") : t("Tetapkan bajet")} <Icon name="arrow" size={16} />
            </Link>
          </header>
          {budgets.length ? <details className="df-limits" open={dashboard.categoryDisplay === "expanded"}>
            <summary><span>{t("Lihat had kategori")}</span><span>{t("Lipat senarai")}</span> ({budgets.length})</summary>
            <div className="budget-items">{budgets.map((budget) =>
            <section key={budget.id}>
              <h3><Link prefetch={false} href={budget.fromPlan && cycle ? ledgerHref({ ...periodDates(cycle), type: "EXPENSE", categoryId: budget.categoryId }) : categoryHref(period, budget.categoryId)}
                aria-label={t("Semak perbelanjaan bajet {0}", t.category(budget.categoryName, budget.categoryId))}>
                {t.category(budget.categoryName, budget.categoryId)} <Icon name="outward" size={14} />
              </Link></h3>
              <BudgetStatus budget={budget} showWarning={budget.status === "OK" || alertEnabled(budget.status)} compact />
            </section>
          )}</div></details> : <div className="dashboard-empty empty-hint">
            <WalletMascot mood="planning" />
            <p>{dashboard.integrated ? t("Tetapkan had belanja mengikut kategori untuk memantau baki dan menerima amaran.") :
              t("Mulakan bajet dengan nama item dan amaun.")}</p>
          </div>}
        </section>}
      </div>
    </div>
  </div>;
}
