import Link from "next/link";
import { Icon } from "@/components/icon";
import { getTranslations } from "@/lib/i18n/server";
import "../planning/planning.css";
import "./budgets.css";

const tabs = [
  ["monthly", "/budgets", "Bajet Bulanan", "calendar"],
  ["income","/budgets/income","Gaji dan hari gaji","briefcase"],
  ["limits", "/budgets/limits", "Had Kategori", "tag"],
  ["history", "/budgets/history", "Sejarah Bulanan", "book"],
] as const;

export async function BudgetTabs({ month, current }: { month: string; current: typeof tabs[number][0] }) {
  const t = await getTranslations();
  return <nav className="planning-tabs budget-tabs" aria-label={t("Bajet")}>
    {tabs.map(([id, path, label, icon]) => <Link key={id} href={path + "?month=" + month}
      prefetch={false} aria-current={current === id ? "page" : undefined}>
      <Icon name={icon} size={16} />{t(label)}
    </Link>)}
  </nav>;
}
