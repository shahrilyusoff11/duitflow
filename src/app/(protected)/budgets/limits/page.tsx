import { PrivateAmount, AmountInput } from "@/components/finance/privacy";
import { getTranslations } from "@/lib/i18n/server";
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
import { categoryHref, ledgerHref } from "@/lib/finance/ledger-links";
import { periodDates } from "@/lib/finance/budget-period";
import { CopyBudgets } from "../copy-budgets";
import { BudgetTabs } from "../tabs";
import { PlanLimit } from "./plan-limit";
import { MonthlyOverview } from "@/components/finance/monthly-overview";


export async function generateMetadata() {
  const t = await getTranslations();
  return { title: t("Had Kategori") };
}

type Plan = Awaited<ReturnType<typeof getBudgetPlan>>;
type Budget = Plan["budgets"][number];

async function LimitFields({ value }: { value?: Budget }) {
  const t = await getTranslations();
  return <>
    <label>{t("Had (MYR)")}<AmountInput name="limitAmount" inputMode="decimal" defaultValue={value?.limitAmount} maxLength={80} placeholder="RM500" required /></label>
    <label>{t("Ambang amaran (%)")}<input name="warningAt" type="number" min={1} max={99} defaultValue={value?.warningAt ?? 80} required /></label>
  </>;
}

async function Fields({ categories, period, value }: { categories: Categories; period: string; value?: Budget }) {
  const t = await getTranslations();
  return <>
    <CategorySelect categories={categories} value={value?.categoryId} expenseOnly />
    <label>{t("Bulan bajet")}<input name="period" type="month" defaultValue={period} min="2000-01" max="2100-12" required /></label>
    <LimitFields value={value} />
  </>;
}

async function BudgetOverview({ plan }: { plan: Plan }) {
  const t = await getTranslations();
  const { summary, budgets, unbudgeted } = plan;
  if (summary.percent === null) return null;
  const usage = new Decimal(summary.percent);
  const outside = <>
    <h2>{t("Belanja tanpa bajet")}</h2>
    <strong><PrivateAmount>{formatMyr(summary.outside)}</PrivateAmount></strong>
    <span>{unbudgeted.length ? <>{unbudgeted.length} {t("kategori", unbudgeted.length)} <Icon name="down" size={15} /></> : t("Tiada belanja di luar bajet")}</span>
  </>;
  return <section className="budget-overview month-change" aria-label={t("Ringkasan bajet")}>
    <div className="budget-balance" data-negative={summary.remaining.startsWith("-")}>
      <div className="budget-dial" style={{ background: `conic-gradient(var(--usage) ${usage.clamp(0, 100).toFixed(1)}%, #ffffff30 0)` }}>
        <strong>
          <span aria-hidden="true">{usage.gte(1000) ? ">999" : summary.percent}%</span>
          <span className="sr-only">{summary.percent}{t("% digunakan")}</span>
        </strong>
      </div>
      <div>
        <h2>{t("Baki bajet")}</h2>
        <strong><PrivateAmount>{formatMyr(summary.remaining)}</PrivateAmount></strong>
        <p>{budgets.length} {t("kategori ·", budgets.length)} {summary.warnings ? t("{0} amaran", summary.warnings) : t("Tiada amaran")}</p>
      </div>
    </div>
    <dl>
      <div><dt>{t("Jumlah had")}</dt><dd><PrivateAmount>{formatMyr(summary.limit)}</PrivateAmount></dd></div>
      <div><dt>{t("Belanja berbajet")}</dt><dd><PrivateAmount>{formatMyr(summary.spent)}</PrivateAmount></dd></div>
    </dl>
    {unbudgeted.length
      ? <a className="budget-outside" href="#tanpa-bajet">{outside}</a>
      : <div className="budget-outside">{outside}</div>}
  </section>;
}

async function Unbudgeted({ period, plan }: { period: string; plan: Plan }) {
  const t = await getTranslations();
  if (!plan.unbudgeted.length) return null;
  return <section className="account-card uncovered-list" id="tanpa-bajet" tabIndex={-1} aria-labelledby="uncovered-title">
    <header>
      <h2 id="uncovered-title">{t("Belanja tanpa bajet")}</h2>
      <strong><PrivateAmount>{formatMyr(plan.summary.outside)}</PrivateAmount></strong>
    </header>
    <p>{t("Perbelanjaan ini tidak ditolak daripada baki bajet.")}</p>
    {plan.unbudgeted.map((row) => <div className="uncovered-row" key={row.categoryId}>
      <Link className="inline-link" prefetch={false} href={categoryHref(period, row.categoryId)}>
        {t.category(row.name, row.categoryId)} <Icon name="outward" size={15} />
      </Link>
      <strong><PrivateAmount>{formatMyr(row.amount)}</PrivateAmount></strong>
      <details>
        <summary>{t("Tetapkan had")}<span className="sr-only"> {t("untuk")} {t.category(row.name, row.categoryId)}</span></summary>
        <MutationForm operation="createBudget" label={t("Simpan bajet")}>
          <input type="hidden" name="categoryId" value={row.categoryId} />
          <input type="hidden" name="period" value={period} />
          <LimitFields />
        </MutationForm>
      </details>
    </div>)}
  </section>;
}

export default async function BudgetsPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations();
  const user = await requirePageUser();
  const period = selectedMonth((await searchParams).month);
  if (!period) return <p role="alert">{t(invalidFiltersMessage)} <Link href="/budgets/limits">{t("Tetapkan semula")}</Link></p>;
  const plan = await getBudgetPlan(user.id, period);
  const { categories, budgets, available } = plan;
  const styles = new Map(categories.map(category => [category.id, category]));
  const previous = shiftMonth(period, -1);
  return <div className="budget-page">
    <header className="workspace-heading">
      <h1 className="account-title">{t("Had Kategori")}</h1>
      <div className="workspace-tools">
        <MonthPicker key={period} period={period} />
        <a className="button" href="#tambah-bajet"><Icon name="plus" size={17} />{t("Tambah bajet")}</a>
      </div>
    </header>
    <BudgetTabs current="limits" month={period} />
    {plan.integrated && <MonthlyOverview plan={plan.integrated} limits showDaily={false} />}
    <BudgetOverview key={period} plan={plan} />
    <div className="manage-layout">
      <div className="manage-records">
        {previous >= "2000-01" && <CopyBudgets key={period} period={period}
          from={t.month.format(monthRange(previous).start)} to={t.month.format(monthRange(period).start)}
          initiallyOpen={!budgets.length} limit={budgetCopyLimit}
          options={available.map((row) => ({
            selection: row.selection, name: t.category(row.categoryName, row.categoryId), amount: formatMyr(row.limitAmount), warningAt: row.warningAt,
          }))} />}
        {budgets.length > 0 && <div className="account-card budget-list">
          {budgets.map((budget) => (
            <section className="budget-item" key={budget.id} id={`bajet-${budget.id}`} tabIndex={-1} aria-label={t("Bajet {0}", t.category(budget.categoryName, budget.categoryId))}>
              <header>
                <h2><CategoryMark style={styles.get(budget.categoryId)} name={budget.categoryName} />{t.category(budget.categoryName, budget.categoryId)}</h2>
                <Link className="inline-link" prefetch={false} href={budget.fromPlan && plan.integrated?.cycle
                  ? ledgerHref({ ...periodDates(plan.integrated.cycle), type: "EXPENSE", categoryId: budget.categoryId })
                  : categoryHref(period, budget.categoryId)}>
                  {t("Lihat perbelanjaan")} <Icon name="arrow" size={16} />
                </Link>
              </header>
              <BudgetStatus budget={budget} compact={budget.fromPlan} />
              {budget.fromPlan ? <>
                <p className="limit-source">
                  {budget.follows ? t("Ikut peruntukan bulanan") : t("Had tersendiri")}
                  {budget.status !== "WARNING" && <> · {t("Amaran pada")} {budget.warningAt}%</>}
                </p>
                {plan.integrated?.closeAmount === null && <PlanLimit key={budget.version} budget={budget} />}
                <Link className="inline-link" prefetch={false} href={"/budgets?month=" + period}>
                  {t("Ubah dalam Bajet Bulanan")} <Icon name="arrow" size={16} />
                </Link>
              </> : <div className="budget-tools" key={budget.version}>
                <details><summary>{t("Ubah bajet")}</summary>
                  <MutationForm operation="updateBudget" id={budget.id} version={budget.version}><Fields categories={categories} period={period} value={budget} /></MutationForm>
                </details>
                <MutationForm operation="deleteBudget" id={budget.id} version={budget.version} label={t("Padam bajet")} destructive />
              </div>}
            </section>
          ))}
        </div>}
        <Unbudgeted key={period} plan={plan} period={period} />
        {!plan.integrated && !budgets.length && !plan.unbudgeted.length && !available.length && <section className="account-card empty-card">
          <WalletMascot mood="planning" />
          <h2>{t("Belum ada bajet bulan ini")}</h2>
          <p>{t("Tetapkan had untuk satu kategori dahulu. Bulan depan, anda boleh salin had dan ambang amaran yang sama.")}</p>
        </section>}
      </div>
      <section className="account-card manage-create" id="tambah-bajet" tabIndex={-1}>
        <h2><Icon name="plus" />{t("Tambah bajet")}</h2>
        {categories.length ? (
          <MutationForm key={period} operation="createBudget" label={t("Tambah bajet")}><Fields categories={categories} period={period} /></MutationForm>
        ) : <p><Link className="text-link" href="/categories">{t("Tambah kategori perbelanjaan dahulu")}</Link></p>}
      </section>
    </div>
  </div>;
}
