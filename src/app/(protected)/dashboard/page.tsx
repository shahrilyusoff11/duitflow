import Link from "next/link";
import { requirePageUser } from "@/lib/auth/session";
import { getDashboard, getUpcomingBills } from "@/lib/finance/dal";
import { Summary } from "@/components/finance/summary";
import { Icon } from "@/components/icon";
import { invalidFiltersMessage, selectedMonth, type SearchParams } from "@/lib/finance/page-params";
import { BudgetStatus, ExpenseBreakdown, MonthPicker, TransactionDetailsFields, TrendChart } from "@/components/finance/views";
import { QuickTransaction } from "@/components/finance/quick-transaction";
import { TypeCategoryFields } from "@/components/finance/type-category-fields";
import { todayInMalaysia } from "@/lib/finance/dates";
import { categoryHref } from "@/lib/finance/ledger-links";
import { Decimal } from "@/lib/finance/money";
import { RecentActivity } from "@/components/finance/recent-activity";
import { UpcomingBills } from "@/components/finance/upcoming-bills";
import "./activity.css";
import "./overview.css";

export const metadata = { title: "Dashboard — DuitFlow" };

export default async function DashboardPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePageUser();
  const period = selectedMonth((await searchParams).month);
  if (!period) return <p role="alert">{invalidFiltersMessage} <Link href="/dashboard">Tetapkan semula</Link></p>;
  const now = new Date();
  const today = todayInMalaysia(now);
  const [dashboard, bills] = await Promise.all([getDashboard(user.id, period), getUpcomingBills(user.id, now)]);
  const { categories, recordCount } = dashboard;
  const rank = (status: string) => status === "EXCEEDED" ? 2 : status === "WARNING" ? 1 : 0;
  const budgets = dashboard.budgets.toSorted((a, b) =>
    rank(b.status) - rank(a.status) || new Decimal(b.percent).cmp(a.percent));
  const warnings = budgets.filter(({ status }) => status !== "OK").length;
  const hasTrend = dashboard.trend.some((row) => !new Decimal(row.income).isZero() || !new Decimal(row.expense).isZero());
  const hasSpending = dashboard.breakdown.length > 0;
  const shortcuts = [
    { id: "terkini", icon: "net", label: `${recordCount} transaksi` },
    { id: "bil", icon: "receipt", label: bills.overdue ? `${bills.overdue} bil tertunggak` : `${bills.occurrences.length} bil akan datang`, alert: bills.overdue > 0 },
    { id: "bajet", icon: warnings ? "alert" : "wallet", label: warnings ? `${warnings} amaran bajet` : budgets.length ? `${budgets.length} bajet` : "Belum ada bajet", alert: warnings > 0 },
    { id: hasSpending ? "kategori" : "trend", icon: hasSpending ? "pie" : "chart", label: hasSpending ? "Pecahan belanja" : "Trend enam bulan" },
  ] as const;
  return <div className="dashboard-page">
    <header className="workspace-heading dashboard-heading">
      <div className="dashboard-title">
        <h1 className="account-title">Dashboard</h1>
        <p>Selamat datang, {user.name}.</p>
      </div>
      <div className="workspace-tools">
        <MonthPicker key={period} period={period} />
        {categories.length ? <QuickTransaction key={`add-${period}`} period={period}>
          <TransactionDetailsFields initialDate={today.startsWith(period) ? today : `${period}-01`}>
            <TypeCategoryFields categories={categories} segmented initialType={categories.some((category) => category.transactionType === "EXPENSE") ? "EXPENSE" : "INCOME"} />
          </TransactionDetailsFields>
        </QuickTransaction> : <Link className="button" href="/categories">Tambah kategori</Link>}
      </div>
    </header>
    <div className="month-overview">
      <Summary totals={dashboard} period={period} linkRecords />
      {(hasTrend || budgets.length > 0 || bills.overdue > 0 || bills.occurrences.length > 0) &&
        <nav className="dashboard-shortcuts" aria-label="Bahagian dashboard">
          {shortcuts.map((item) => <a key={item.id} href={`#${item.id}`} data-alert={"alert" in item && item.alert}>
            <Icon name={item.icon} />{item.label}<Icon name="chevron" size={15} />
          </a>)}
        </nav>}
    </div>
    <div className="dashboard-activity">
      <div className="dashboard-column">
        <RecentActivity hasCategories={categories.length > 0} rows={dashboard.recent} period={period} spendingDays={dashboard.spendingDays} />
        <section id="trend" tabIndex={-1} className="dashboard-card" aria-labelledby="trend-title">
          <header className="activity-heading"><h2 id="trend-title">Trend enam bulan</h2></header>
          <div className="dashboard-card-body"><TrendChart key={period} rows={dashboard.trend} interactive /></div>
        </section>
      </div>
      <div className="dashboard-column">
        <UpcomingBills bills={bills} today={today} />
        <section id="bajet" tabIndex={-1} className="dashboard-card" aria-labelledby="budget-title">
          <header className="activity-heading">
            <h2 id="budget-title">Bajet bulanan</h2>
            <Link className="activity-link" href={`/budgets?month=${period}`}>
              {dashboard.budgets.length ? "Urus bajet" : "Tetapkan bajet"} <Icon name="arrow" size={16} />
            </Link>
          </header>
          {budgets.length ? <div className="budget-items">{budgets.map((budget) =>
            <section key={budget.id}>
              <h3><Link prefetch={false} href={categoryHref(period, budget.categoryId)}
                aria-label={`Semak perbelanjaan bajet ${budget.categoryName}`}>
                {budget.categoryName} <Icon name="outward" size={14} />
              </Link></h3>
              <BudgetStatus budget={budget} compact />
            </section>
          )}</div> : <p className="dashboard-empty">Tetapkan had belanja mengikut kategori untuk memantau baki dan menerima amaran.</p>}
        </section>
        {hasSpending && <section id="kategori" tabIndex={-1} className="dashboard-card" aria-labelledby="breakdown-title">
          <header className="activity-heading"><h2 id="breakdown-title">Perbelanjaan mengikut kategori</h2></header>
          <div className="dashboard-card-body"><ExpenseBreakdown rows={dashboard.breakdown} total={dashboard.expense} period={period} /></div>
        </section>}
      </div>
    </div>
  </div>;
}
