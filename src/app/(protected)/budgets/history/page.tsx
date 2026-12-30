import Link from "next/link";
import { requirePageUser } from "@/lib/auth/session";
import { getTranslations } from "@/lib/i18n/server";
import { displayDate, monthRange } from "@/lib/finance/dates";
import { periodDates } from "@/lib/finance/budget-period";
import { monthlyHistory } from "@/lib/finance/monthly-plan";
import { invalidFiltersMessage, selectedMonth, type SearchParams } from "@/lib/finance/page-params";
import { Icon } from "@/components/icon";
import { BudgetTabs } from "../tabs";

export async function generateMetadata() {
  return { title: (await getTranslations())("Sejarah Bulanan") };
}

export default async function HistoryPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePageUser();
  const t = await getTranslations();
  const month = selectedMonth((await searchParams).month);
  if (!month) return <p role="alert">{t(invalidFiltersMessage)} <Link href="/budgets/history">{t("Tetapkan semula")}</Link></p>;
  const plans = await monthlyHistory(user.id);
  const years = [...new Set(plans.map(p => p.month.slice(0, 4)))];
  return <div className="planning">
    <header className="workspace-heading"><h1 className="account-title">{t("Sejarah Bulanan")}</h1></header>
    <BudgetTabs current="history" month={month} />
    {!plans.length && <div className="account-card">
      <p>{t("Belum ada bajet yang disimpan.")}</p>
      <Link className="inline-link" href={"/budgets?month=" + month}>{t("Bajet Bulanan")} <Icon name="arrow" /></Link>
    </div>}
    <div className="project-grid">
      {years.map(year => <section className="account-card" key={year}>
        <h2>{year}</h2>
        {plans.filter(p => p.month.startsWith(year)).map(p => <Link key={p.month} prefetch={false}
          className="budget-history-row" href={"/budgets?month=" + p.month}>
          <span><b>{t.month.format(monthRange(p.month).start)}</b>
            <small>{p.closed ? t("Bulan ditutup") : p.integrated ? t("Bersepadu") : t("Manual")} · {p.count} {t("item", p.count)}</small>
            {p.cycle && <small>{displayDate(p.cycle.start, t.locale)} – {displayDate(periodDates(p.cycle).to, t.locale)}</small>}
          </span><Icon name="arrow" size={18} />
        </Link>)}
      </section>)}
    </div>
  </div>;
}
