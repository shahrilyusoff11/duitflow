import { PrivateAmount } from "@/components/finance/privacy";
import { getTranslations } from "@/lib/i18n/server";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { WalletMascot } from "./wallet-mascot";
import type { getUpcomingBills } from "@/lib/finance/dal";
import { displayDate } from "@/lib/finance/dates";
import { formatMyr } from "@/lib/finance/money";

type BillForecast = Awaited<ReturnType<typeof getUpcomingBills>>;

async function BillDueList({ rows, today }: { rows: BillForecast["occurrences"]; today: string }) {
  const t = await getTranslations();
  return <ul className="bill-due-list">
    {rows.map((bill) => {
      const [day, month] = displayDate(bill.dueOn, t.locale).split(" ");
      const days = (Date.parse(bill.dueOn) - Date.parse(today)) / 86_400_000;
      return <li key={`${bill.id}:${bill.dueOn}`} data-soon={days <= 2}>
        <time className="bill-date" dateTime={bill.dueOn} aria-label={displayDate(bill.dueOn, t.locale)}>{day}<small>{month}</small></time>
        <div className="bill-due-name"><strong>{bill.name}</strong>
          <span>{days === 0 ? t("Hari ini") : days === 1 ? t("Esok") : t("{0} hari lagi", days)}</span>
        </div>
        <strong className="bill-due-amount">{bill.estimated && <small>{t("Anggaran")} · </small>}<PrivateAmount>{formatMyr(bill.amount)}</PrivateAmount></strong>
        {bill.canPay && <Link data-review-bill={bill.id} className="bill-payment" href={`/bills/${bill.id}/payment`} aria-label={t("Rekod bayaran {0}", bill.name)}>{t("Rekod")}</Link>}
      </li>;
    })}
  </ul>;
}

export async function UpcomingBills({ bills, today }: { bills: BillForecast; today: string }) {
  const t = await getTranslations();
  const preview = bills.occurrences.slice(0, 3);
  const remaining = bills.occurrences.slice(preview.length);
  return <section id="bil" tabIndex={-1} className="dashboard-card" aria-labelledby="upcoming-bills-heading">
    <header className="activity-heading">
      <h2 id="upcoming-bills-heading"><Icon name="receipt" />{t("Bil akan datang")}</h2>
      <Link className="activity-link" href="/bills">{t("Urus bil")} <Icon name="arrow" size={16} /></Link>
    </header>
    {preview.length > 0 && <div className="bill-forecast">
      <span>{t("Unjuran 30 hari dari hari ini")}</span>
      <strong><PrivateAmount>{formatMyr(bills.total)}</PrivateAmount></strong>
    </div>}
    {bills.overdue > 0 && <Link className="activity-link overdue-link" href="/bills#tertunggak">{bills.overdue} {t("bil tertunggak", bills.overdue)} <Icon name="arrow" size={15} /></Link>}
    {preview.length ? <BillDueList rows={preview} today={today} /> :
      <div className="dashboard-empty empty-hint">
        <WalletMascot mood="resting" />
        <div>{t("Tiada bil dijadualkan dalam 30 hari ini.")}
          <Link className="activity-link" href="/bills#tambah-bil"><Icon name="plus" size={16} />{t("Tambah bil")}</Link>
        </div>
      </div>}
    {remaining.length > 0 && <details className="bill-disclosure">
      <summary>{t("Lihat")} {remaining.length} {t("lagi")}</summary>
      <BillDueList rows={remaining} today={today} />
    </details>}
  </section>;
}
