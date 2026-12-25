import Link from "next/link";
import { requirePageUser } from "@/lib/auth/session";
import { getTranslations } from "@/lib/i18n/server";
import { todayInMalaysia } from "@/lib/finance/dates";
import { invalidFiltersMessage, type SearchParams } from "@/lib/finance/page-params";
import { yearSchema } from "@/lib/finance/reports";
import { Icon } from "@/components/icon";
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
  const tabs = [
    ["debts", t("Hutang & piutang"), "net"],
    ["split", t("Pecah bil"), "receipt"],
    ["goals", t("Tabung"), "sparkle"],
    ["salary", t("Pelan gaji"), "briefcase"],
    ["annual", t("Laporan tahunan"), "chart"],
    ["projects", t("Projek & tag"), "tag"],
    ["files", t("Import & eksport"), "book"],
  ] as const;
  const [tab, title] = tabs.find(([id]) => id === query.tab) ?? tabs[0];
  if (!year) return <p role="alert">{t(invalidFiltersMessage)} <Link className="text-link" href={`/planning?tab=${tab}`}>{t("Tetapkan semula")}</Link></p>;
  const yearQuery = query.year === undefined ? "" : `&year=${year}`;
  const props = { userId: user.id, year };
  return <div className="planning">
    <header className="workspace-heading">
      <h1 className="account-title">{t("Perancangan")}</h1>
      <Link href="/transactions" className="inline-link">{t("Transaksi")} <Icon name="arrow" /></Link>
    </header>
    <nav className="planning-tabs" aria-label={t("Perancangan")}>
      {tabs.map(([id, label, icon]) => <Link key={id} href={`/planning?tab=${id}${yearQuery}`} prefetch={false} aria-current={tab === id ? "page" : undefined}>
        <Icon name={icon} size={17} />{label}
      </Link>)}
    </nav>
    <section key={tab} aria-label={title}>
      {tab === "debts" && <DebtBook {...props} />}
      {tab === "split" && <SplitBill {...props} />}
      {tab === "goals" && <Savings {...props} />}
      {tab === "salary" && <Salary {...props} />}
      {tab === "annual" && <Annual {...props} />}
      {tab === "projects" && <Projects {...props} />}
      {tab === "files" && <Files {...props} />}
    </section>
  </div>;
}
