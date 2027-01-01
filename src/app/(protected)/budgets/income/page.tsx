import { requirePageUser } from "@/lib/auth/session";
import { getTranslations } from "@/lib/i18n/server";
import { selectedMonth, type SearchParams } from "@/lib/finance/page-params";
import { todayInMalaysia } from "@/lib/finance/dates";
import { Salary } from "../../planning/savings";
import { BudgetTabs } from "../tabs";

export default async function Income({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePageUser();
  const t = await getTranslations();
  const query = await searchParams;
  const month = selectedMonth(query.month) ?? todayInMalaysia().slice(0, 7);
  return (
    <div className="planning">
      <header className="workspace-heading">
        <h1 className="account-title">{t("Gaji dan hari gaji")}</h1>
      </header>
      <BudgetTabs month={month} current="income" />
      <section aria-label={t("Pelan gaji")}>
        <Salary
          userId={user.id}
          year={typeof query.year === "string" && query.year ? query.year : month.slice(0, 4)}
          basis={query.basis}
        />
      </section>
    </div>
  );
}
