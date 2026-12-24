import Link from "next/link";
import { requirePageUser } from "@/lib/auth/session";
import { getBudgetPlan } from "@/lib/finance/dal";
import { monthRange, shiftMonth } from "@/lib/finance/dates";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { budgetCopyLimit } from "@/lib/finance/validation";
import { invalidFiltersMessage, selectedMonth, type SearchParams } from "@/lib/finance/page-params";
import { MutationForm } from "@/components/finance/mutation-form";
import { BudgetStatus, CategorySelect, type Categories, MonthPicker } from "@/components/finance/views";
import { CategoryMark } from "@/components/finance/category-mark";
import { WalletMascot } from "@/components/finance/wallet-mascot";
import { Icon } from "@/components/icon";
import { categoryHref } from "@/lib/finance/ledger-links";
import { CopyBudgets } from "./copy-budgets";
import "./budgets.css";

export const metadata = { title: "Bajet — DuitFlow" };

type Plan = Awaited<ReturnType<typeof getBudgetPlan>>;
type Budget = Plan["budgets"][number];
const monthName = new Intl.DateTimeFormat("ms-MY", { month: "long", year: "numeric", timeZone: "UTC" });

function LimitFields({ value }: { value?: Budget }) {
  return <>
    <label>Had (MYR)<input name="limitAmount" inputMode="decimal" defaultValue={value?.limitAmount} maxLength={80} placeholder="RM500" required /></label>
    <label>Ambang amaran (%)<input name="warningAt" type="number" min={1} max={99} defaultValue={value?.warningAt ?? 80} required /></label>
  </>;
}

function Fields({ categories, period, value }: { categories: Categories; period: string; value?: Budget }) {
  return <>
    <CategorySelect categories={categories} value={value?.categoryId} expenseOnly />
    <label>Bulan bajet<input name="period" type="month" defaultValue={period} min="2000-01" max="2100-12" required /></label>
    <LimitFields value={value} />
  </>;
}

function BudgetOverview({ plan }: { plan: Plan }) {
  const { summary, budgets, unbudgeted } = plan;
  if (summary.percent === null) return null;
  const usage = new Decimal(summary.percent);
  const outside = <>
    <h2>Belanja tanpa bajet</h2>
    <strong>{formatMyr(summary.outside)}</strong>
    <span>{unbudgeted.length ? <>{unbudgeted.length} kategori <Icon name="down" size={15} /></> : "Tiada belanja di luar bajet"}</span>
  </>;
  return <section className="budget-overview month-change" aria-label="Ringkasan bajet">
    <div className="budget-balance" data-negative={summary.remaining.startsWith("-")}>
      <div className="budget-dial" style={{ background: `conic-gradient(var(--usage) ${usage.clamp(0, 100).toFixed(1)}%, #ffffff30 0)` }}>
        <strong>
          <span aria-hidden="true">{usage.gte(1000) ? ">999" : summary.percent}%</span>
          <span className="sr-only">{summary.percent}% digunakan</span>
        </strong>
      </div>
      <div>
        <h2>Baki bajet</h2>
        <strong>{formatMyr(summary.remaining)}</strong>
        <p>{budgets.length} kategori · {summary.warnings ? `${summary.warnings} amaran` : "Tiada amaran"}</p>
      </div>
    </div>
    <dl>
      <div><dt>Jumlah had</dt><dd>{formatMyr(summary.limit)}</dd></div>
      <div><dt>Belanja berbajet</dt><dd>{formatMyr(summary.spent)}</dd></div>
    </dl>
    {unbudgeted.length
      ? <a className="budget-outside" href="#tanpa-bajet">{outside}</a>
      : <div className="budget-outside">{outside}</div>}
  </section>;
}

function Unbudgeted({ period, plan }: { period: string; plan: Plan }) {
  if (!plan.unbudgeted.length) return null;
  return <section className="account-card uncovered-list" id="tanpa-bajet" tabIndex={-1} aria-labelledby="uncovered-title">
    <header>
      <h2 id="uncovered-title">Belanja tanpa bajet</h2>
      <strong>{formatMyr(plan.summary.outside)}</strong>
    </header>
    <p>Perbelanjaan ini tidak ditolak daripada baki bajet.</p>
    {plan.unbudgeted.map((row) => <div className="uncovered-row" key={row.categoryId}>
      <Link className="inline-link" prefetch={false} href={categoryHref(period, row.categoryId)}>
        {row.name} <Icon name="outward" size={15} />
      </Link>
      <strong>{formatMyr(row.amount)}</strong>
      <details>
        <summary>Tetapkan had<span className="sr-only"> untuk {row.name}</span></summary>
        <MutationForm operation="createBudget" label="Simpan bajet">
          <input type="hidden" name="categoryId" value={row.categoryId} />
          <input type="hidden" name="period" value={period} />
          <LimitFields />
        </MutationForm>
      </details>
    </div>)}
  </section>;
}

export default async function BudgetsPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePageUser();
  const period = selectedMonth((await searchParams).month);
  if (!period) return <p role="alert">{invalidFiltersMessage} <Link href="/budgets">Tetapkan semula</Link></p>;
  const plan = await getBudgetPlan(user.id, period);
  const { categories, budgets, available } = plan;
  const previous = shiftMonth(period, -1);
  return <div className="budget-page">
    <header className="workspace-heading">
      <h1 className="account-title">Bajet bulanan</h1>
      <div className="workspace-tools">
        <MonthPicker key={period} period={period} />
        <a className="button" href="#tambah-bajet"><Icon name="plus" size={17} />Tambah bajet</a>
      </div>
    </header>
    <BudgetOverview key={period} plan={plan} />
    <div className="manage-layout">
      <div className="manage-records">
        {previous >= "2000-01" && <CopyBudgets key={period} period={period}
          from={monthName.format(monthRange(previous).start)} to={monthName.format(monthRange(period).start)}
          initiallyOpen={!budgets.length} limit={budgetCopyLimit}
          options={available.map((row) => ({
            selection: row.selection, name: row.categoryName, amount: formatMyr(row.limitAmount), warningAt: row.warningAt,
          }))} />}
        {budgets.length > 0 && <div className="account-card budget-list">
          {budgets.map((budget) => (
            <section className="budget-item" key={budget.id} id={`bajet-${budget.id}`} tabIndex={-1} aria-label={`Bajet ${budget.categoryName}`}>
              <header>
                <h2><CategoryMark name={budget.categoryName} />{budget.categoryName}</h2>
                <Link className="inline-link" prefetch={false} href={categoryHref(period, budget.categoryId)}>
                  Lihat perbelanjaan <Icon name="arrow" size={16} />
                </Link>
              </header>
              <BudgetStatus budget={budget} />
              <div className="budget-tools" key={budget.version}>
                <details><summary>Ubah bajet</summary>
                  <MutationForm operation="updateBudget" id={budget.id} version={budget.version}><Fields categories={categories} period={period} value={budget} /></MutationForm>
                </details>
                <MutationForm operation="deleteBudget" id={budget.id} version={budget.version} label="Padam bajet" destructive />
              </div>
            </section>
          ))}
        </div>}
        <Unbudgeted key={period} plan={plan} period={period} />
        {!budgets.length && !plan.unbudgeted.length && !available.length && <section className="account-card empty-card">
          <WalletMascot mood="planning" />
          <h2>Belum ada bajet bulan ini</h2>
          <p>Tetapkan had untuk satu kategori dahulu. Bulan depan, anda boleh salin had dan ambang amaran yang sama.</p>
        </section>}
      </div>
      <section className="account-card manage-create" id="tambah-bajet" tabIndex={-1}>
        <h2><Icon name="plus" />Tambah bajet</h2>
        {categories.length ? (
          <MutationForm key={period} operation="createBudget" label="Tambah bajet"><Fields categories={categories} period={period} /></MutationForm>
        ) : <p><Link className="text-link" href="/categories">Tambah kategori perbelanjaan dahulu</Link></p>}
      </section>
    </div>
  </div>;
}
