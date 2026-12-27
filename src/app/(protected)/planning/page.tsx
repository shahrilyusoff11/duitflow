import Link from "next/link";
import { requirePageUser } from "@/lib/auth/session";
import { getTranslations } from "@/lib/i18n/server";
import { todayInMalaysia } from "@/lib/finance/dates";
import { invalidFiltersMessage, type SearchParams } from "@/lib/finance/page-params";
import { yearSchema } from "@/lib/finance/reports";
import { Icon } from "@/components/icon";
import { planningHref, planningTabs, selectedPlanningTab } from "@/components/finance/planning-links";
import { DebtBook, SplitBill } from "./debts";
import { Savings, Salary } from "./savings";
import { Annual, Projects, Files } from "./reports";
import "./planning.css";

export async function generateMetadata() {
  const t = await getTranslations();
  return { title: t("Perancangan") + " — DuitFlow" };
}

export default async function PlanningPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePageUser();
  const t = await getTranslations();
  const query = await searchParams;
  const year = yearSchema.safeParse(query.year ?? todayInMalaysia().slice(0, 4)).data;
  const [tab, title] = selectedPlanningTab(query.tab);
  if (!year) return <p role="alert">{t(invalidFiltersMessage)} <Link className="text-link" href={`/planning?tab=${tab}`}>{t("Tetapkan semula")}</Link></p>;
  const props = { userId: user.id, year };
  return <div className="planning">
    <header className="workspace-heading">
      <h1 className="account-title">{t("Perancangan")}</h1>
      <Link href="/transactions" className="inline-link desktop-only">{t("Transaksi")} <Icon name="arrow" /></Link>
    </header>
    <nav className="planning-tabs" aria-label={t("Perancangan")}>
      {planningTabs.map(([id, label, icon]) => <Link key={id} href={planningHref(id, query.year === undefined ? undefined : year)} prefetch={false} aria-current={tab === id ? "page" : undefined}>
        <Icon name={icon} size={17} />{t(label)}
      </Link>)}
    </nav>
    <section key={tab} aria-label={t(title)}>
      {tab === "debts" && <DebtBook {...props} />}
      {tab === "split" && <SplitBill {...props} />}
      {tab === "goals" && <Savings {...props} />}
      {tab === "salary" && <Salary {...props} basis={query.basis} />}
      {tab === "annual" && <Annual {...props} />}
      {tab === "projects" && <Projects {...props} />}
      {tab === "files" && <Files {...props} />}
    </section>
  </div>;
}
