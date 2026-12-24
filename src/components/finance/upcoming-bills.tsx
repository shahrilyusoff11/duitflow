import Link from "next/link";
import { Icon } from "@/components/icon";
import { WalletMascot } from "./wallet-mascot";
import type { getUpcomingBills } from "@/lib/finance/dal";
import { displayDate } from "@/lib/finance/dates";
import { formatMyr } from "@/lib/finance/money";

type BillForecast = Awaited<ReturnType<typeof getUpcomingBills>>;

function BillDueList({ rows, today }: { rows: BillForecast["occurrences"]; today: string }) {
  return <ul className="bill-due-list">
    {rows.map((bill) => {
      const [day, month] = displayDate(bill.dueOn).split(" ");
      const days = (Date.parse(bill.dueOn) - Date.parse(today)) / 86_400_000;
      return <li key={`${bill.id}:${bill.dueOn}`} data-soon={days <= 2}>
        <time className="bill-date" dateTime={bill.dueOn} aria-label={displayDate(bill.dueOn)}>{day}<small>{month}</small></time>
        <div className="bill-due-name"><strong>{bill.name}</strong>
          <span>{days === 0 ? "Hari ini" : days === 1 ? "Esok" : `${days} hari lagi`}</span>
        </div>
        <strong className="bill-due-amount">{formatMyr(bill.amount)}</strong>
        {bill.canPay && <Link className="bill-payment" href={`/bills/${bill.id}/payment`} aria-label={`Rekod bayaran ${bill.name}`}>Rekod</Link>}
      </li>;
    })}
  </ul>;
}

export function UpcomingBills({ bills, today }: { bills: BillForecast; today: string }) {
  const preview = bills.occurrences.slice(0, 3);
  const remaining = bills.occurrences.slice(preview.length);
  return <section id="bil" tabIndex={-1} className="dashboard-card" aria-labelledby="upcoming-bills-heading">
    <header className="activity-heading">
      <h2 id="upcoming-bills-heading">Bil akan datang</h2>
      <Link className="activity-link" href="/bills">Urus bil <Icon name="arrow" size={16} /></Link>
    </header>
    {preview.length > 0 && <div className="bill-forecast">
      <span>Unjuran 30 hari dari hari ini</span>
      <strong>{formatMyr(bills.total)}</strong>
    </div>}
    {bills.overdue > 0 && <Link className="activity-link overdue-link" href="/bills#tertunggak">{bills.overdue} bil tertunggak <Icon name="arrow" size={15} /></Link>}
    {preview.length ? <BillDueList rows={preview} today={today} /> :
      <div className="dashboard-empty empty-hint">
        <WalletMascot mood="resting" />
        <div>Tiada bil dijadualkan dalam 30 hari ini.
          <Link className="activity-link" href="/bills#tambah-bil"><Icon name="plus" size={16} />Tambah bil</Link>
        </div>
      </div>}
    {remaining.length > 0 && <details className="bill-disclosure">
      <summary>Lihat {remaining.length} lagi</summary>
      <BillDueList rows={remaining} today={today} />
    </details>}
  </section>;
}
