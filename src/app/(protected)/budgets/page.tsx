import Link from "next/link";
import { requirePageUser } from "@/lib/auth/session";
import { getTranslations } from "@/lib/i18n/server";
import { todayInMalaysia } from "@/lib/finance/dates";
import { getMonthlyPlan } from "@/lib/finance/monthly-plan";
import { invalidFiltersMessage, selectedMonth, type SearchParams } from "@/lib/finance/page-params";
import { BudgetTabs } from "./tabs";
import { MonthlyPlanner } from "../planning/monthly/editor";

export async function generateMetadata() {
  return { title: (await getTranslations())("Bajet Bulanan") };
}

export default async function BudgetPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePageUser();
  const t = await getTranslations();
  const query = await searchParams;
  const month = selectedMonth(query.month);
  if (!month) return <p role="alert">{t(invalidFiltersMessage)} <Link href="/budgets">{t("Tetapkan semula")}</Link></p>;
  const today = todayInMalaysia();
  const data = await getMonthlyPlan(user.id, month, query.month ? undefined : today);
  return <div className="planning">
    <header className="workspace-heading"><h1 className="account-title">{t("Bajet Bulanan")}</h1></header>
    <BudgetTabs current="monthly" month={data.month} />
    <MonthlyPlanner data={data} today={today} arrival={query.arrival === "1" ? "today" : query.arrival === "edit" ? "edit" : undefined}
      closeCycle={query.close === "1"} />
  </div>;
}
