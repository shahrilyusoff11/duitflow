import type { translations } from "@/lib/i18n/web";
import type { Projection } from "@/lib/finance/monthly-projection";
import { formatMyr } from "@/lib/finance/money";
import { PrivateAmount } from "./privacy";
import "./monthly-breakdown.css";

export function MonthlyBreakdown({ plan, t, pendingCount }: {
  plan: Projection; t: typeof translations.ms; pendingCount?: number;
}) {
  const parts = [
    { title: t("Komitmen tetap"), planned: plan.committed, actual: t("Sudah dibayar"), used: plan.paid,
      balance: t("Belum dibayar") + (pendingCount ? " (" + pendingCount + ")" : ""), left: plan.unpaid, marked: plan.fixedMarked },
    { title: t("Bajet fleksibel"), planned: plan.flexible, actual: t("Dibelanjakan"), used: plan.flexibleSpent,
      balance: t("Baki fleksibel"), left: plan.flexibleLeft, marked: plan.flexibleMarked },
    { title: t("Simpanan"), planned: plan.savings, actual: t("Sudah disimpan"), used: plan.saved,
      balance: t("Baki sasaran"), left: plan.savingsLeft, extra: plan.surplusSaved },
  ];
  return <div className="monthly-breakdown">
    {parts.map(part => <dl key={part.title} aria-label={part.title}>
      <div><dt>{part.title}</dt><dd><PrivateAmount>{formatMyr(part.planned)}</PrivateAmount></dd></div>
      <div><dt>{part.actual}</dt><dd><PrivateAmount>{formatMyr(part.used)}</PrivateAmount></dd></div>
      {part.extra && part.extra !== "0.00" && <div><dt>{t("Daripada lebihan")}</dt>
        <dd><PrivateAmount>{formatMyr(part.extra)}</PrivateAmount></dd></div>}
      {part.marked && part.marked !== "0.00" && <div><dt>{t("Ditanda sahaja")}</dt>
        <dd><PrivateAmount>{formatMyr(part.marked)}</PrivateAmount></dd></div>}
      <div><dt>{part.balance}</dt><dd><PrivateAmount>{formatMyr(part.left)}</PrivateAmount></dd></div>
    </dl>)}
  </div>;
}
