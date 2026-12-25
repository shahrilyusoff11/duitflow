import { getWalletBook } from "@/lib/finance/wallets";
import { getTranslations } from "@/lib/i18n/server";
import Link from "next/link";
import { requirePageUser } from "@/lib/auth/session";
import { getDashboard, getUpcomingBills } from "@/lib/finance/dal";
import { Summary } from "@/components/finance/summary";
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
import "./activity.css";
import "./overview.css";

export const metadata = { title: "Dashboard — DuitFlow" };

export default async function DashboardPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations();
  const user = await requirePageUser();
  const period = selectedMonth((await searchParams).month);
  if (!period) return <p role="alert">{t(invalidFiltersMessage)} <Link href="/dashboard">{t("Tetapkan semula")}</Link></p>;
  const now = new Date();
  const today = todayInMalaysia(now);
  const [dashboard, bills, wallets] = await Promise.all([getDashboard(user.id, period, now), getUpcomingBills(user.id, now), getWalletBook(user.id)]);
  const { categories, recordCount, budgets, change, reachedGoal } = dashboard;
  const compared = categories.find(category => category.id === change?.categoryId);
  const warnings = budgets.filter(({ status }) => status !== "OK").length;
  const hasTrend = dashboard.trend.some((row) => !new Decimal(row.income).isZero() || !new Decimal(row.expense).isZero());
  const hasSpending = dashboard.breakdown.length > 0;
  const hasOverview = hasTrend || budgets.length > 0 || bills.overdue > 0 || bills.occurrences.length > 0;
  const billLabel = bills.overdue ? t("{0} bil tertunggak", bills.overdue) :
    bills.occurrences.length ? t("{0} bil akan datang", bills.occurrences.length) : t("Bil berulang");
  const shortcuts = [
    { id: "terkini", icon: "net", label: t("{0} transaksi", recordCount) },
    { id: "bil", icon: "receipt", label: billLabel, alert: bills.overdue > 0 },
    { id: "bajet", icon: warnings ? "alert" : "wallet", label: warnings ? t("{0} amaran bajet", warnings) : budgets.length ? t("{0} bajet", budgets.length) : t("Belum ada bajet"), alert: warnings > 0 },
    { id: hasSpending ? "kategori" : "trend", icon: hasSpending ? "pie" : "chart", label: hasSpending ? t("Pecahan belanja") : t("Trend enam bulan") },
  ] as const;
  return <div className="dashboard-page">
    <header className="workspace-heading dashboard-heading">
      <div className="dashboard-title">
        <p>{t("Selamat datang,")} {user.name}.</p>
        <h1 className="account-title">Dashboard</h1>
      </div>
      <div className="workspace-tools">
        <MonthPicker key={period} period={period} />
        {categories.length ? <QuickTransaction key={`add-${period}`} period={period} categories={categories} today={today} />
          : <Link className="button" href="/categories">{t("Tambah kategori")}</Link>}
      </div>
    </header>
    <div className="month-overview month-change" key={period}>
      <Summary totals={dashboard} period={period} linkRecords />
      {wallets.enabled && <section className="wallet-strip" aria-label={t("Dompet")}>
        <Link href="/wallets"><span><Icon name="wallet" />{t("Baki hari ini")}</span>
          <strong>{wallets.rows.length ? <PrivateAmount>{formatMyr(wallets.total)}</PrivateAmount> : t("Tambah dompet pertama")}</strong>
        </Link>
        {wallets.rows.map(w => <Link key={w.id} href={`/transactions?walletId=${encodeURIComponent(w.id)}`}>
          <span>{w.name}</span><strong><PrivateAmount>{formatMyr(w.balance)}</PrivateAmount></strong>
        </Link>)}
        <Link href="/wallets" className="inline-link">{t("Urus dompet")} <Icon name="arrow" /></Link>
      </section>}
      {change && compared && <div className="spending-insight">
        <Icon name="sparkle" />
        <p>{t(change.increased ? "Belanja {0} naik {1}% berbanding bulan lalu." : "Belanja {0} turun {1}% berbanding bulan lalu.",
          t.category(compared.name, compared.id), change.percent.replace(/\.0$/, ""))}
          {change.days && <> {t("Perbandingan hingga hari ke-{0} bagi kedua-dua bulan.", change.days)}</>}
        </p>
      </div>}
      {reachedGoal && <div className="goal-reached">
        <WalletMascot mood="celebrating" />
        <div><strong>{t("Sasaran simpanan tercapai!")}</strong><p><Link href="/planning?tab=goals">{t("Perancangan")} →</Link></p></div>
      </div>}
      <nav className={hasOverview ? "dashboard-shortcuts" : "dashboard-shortcuts mobile-only"} aria-label={t("Bahagian dashboard")}>
        <Link className="mobile-only" href={bills.overdue ? "/bills#tertunggak" : "/bills"} data-alert={bills.overdue > 0}>
          <Icon name="receipt" />{billLabel}<Icon name="arrow" size={15} />
        </Link>
        {shortcuts.map((item) => <a key={item.id} href={`#${item.id}`} className={item.id === "bajet" ? undefined : "desktop-only"}
          data-alert={"alert" in item && item.alert}>
          <Icon name={item.icon} />{item.label}<Icon name="chevron" size={15} />
        </a>)}
      </nav>
    </div>
    <div className="dashboard-activity">
      <div className="dashboard-column">
        <RecentActivity hasCategories={categories.length > 0} rows={dashboard.recent} period={period} spendingDays={dashboard.spendingDays} />
        <section id="trend" tabIndex={-1} className="dashboard-card" aria-labelledby="trend-title">
          <header className="activity-heading"><h2 id="trend-title">{t("Trend enam bulan")}</h2></header>
          <div className="dashboard-card-body"><TrendChart key={period} rows={dashboard.trend} interactive /></div>
        </section>
      </div>
      <div className="dashboard-column">
        <UpcomingBills bills={bills} today={today} />
        <section id="bajet" tabIndex={-1} className="dashboard-card" aria-labelledby="budget-title">
          <header className="activity-heading">
            <h2 id="budget-title">{t("Bajet bulanan")}</h2>
            <Link className="activity-link" href={`/budgets?month=${period}`}>
              {dashboard.budgets.length ? t("Urus bajet") : t("Tetapkan bajet")} <Icon name="arrow" size={16} />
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
            <p>{t("Tetapkan had belanja mengikut kategori untuk memantau baki dan menerima amaran.")}</p>
          </div>}
        </section>
      </div>
      {hasSpending && <section id="kategori" tabIndex={-1} className="dashboard-card" aria-labelledby="breakdown-title">
        <header className="activity-heading"><h2 id="breakdown-title">{t("Perbelanjaan mengikut kategori")}</h2></header>
        <div className="dashboard-card-body"><ExpenseBreakdown rows={dashboard.breakdown} total={dashboard.expense} period={period} /></div>
      </section>}
    </div>
  </div>;
}
