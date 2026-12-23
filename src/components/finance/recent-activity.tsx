import Image from "next/image";
import Link from "next/link";
import { Icon } from "@/components/icon";
import type { getDashboard } from "@/lib/finance/dal";
import { displayDate, monthRange } from "@/lib/finance/dates";
import { ledgerHref, ledgerQuery, monthDates } from "@/lib/finance/ledger-links";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { SpendingCalendar } from "./spending-calendar";
import { TransactionLedger } from "./transaction-ledger";

type Dashboard = Awaited<ReturnType<typeof getDashboard>>;

function DailySpending({ period, spendingDays }: { period: string; spendingDays: Dashboard["spendingDays"] }) {
  if (!spendingDays.length) return null;
  const peak = spendingDays.reduce((best, day) => new Decimal(day.amount).gt(best.amount) ? day : best);
  const { start, end } = monthRange(period);
  end.setUTCDate(0);
  const days = Array.from({ length: end.getUTCDate() }, (_, index) => {
    const date = `${period}-${String(index + 1).padStart(2, "0")}`;
    const day = spendingDays.find((entry) => entry.date === date);
    if (!day) return null;
    return {
      date, label: displayDate(date), count: day.count, amount: formatMyr(day.amount),
      share: new Decimal(day.amount).div(peak.amount).mul(100).toFixed(2) + "%",
      href: ledgerHref({ from: date, to: date, type: "EXPENSE" }),
    };
  });
  return <details className="daily-spending" key={period}>
    <summary>
      <span>Kalendar perbelanjaan</span>
      <span className="daily-spark" aria-hidden="true">{days.map((day, index) =>
        <i key={index} style={{ height: day?.share }} data-spent={Boolean(day)} />
      )}</span>
      <Icon name="chevron" size={16} />
    </summary>
    <SpendingCalendar days={days} peakDate={peak.date} offset={(start.getUTCDay() + 6) % 7} />
  </details>;
}

export function RecentActivity({ hasCategories, rows, period, spendingDays }: {
  hasCategories: boolean; rows: Dashboard["recent"]; period: string; spendingDays: Dashboard["spendingDays"];
}) {
  return <section id="terkini" tabIndex={-1} className="dashboard-card activity-ledger" aria-labelledby="recent-title">
    <header className="activity-heading">
      <h2 id="recent-title">Transaksi terkini</h2>
      <Link className="activity-link" href={ledgerHref(monthDates(period))}>Semua transaksi <Icon name="arrow" size={16} /></Link>
    </header>
    {rows.length ? <TransactionLedger rows={rows} query={ledgerQuery(monthDates(period))} /> :
      <div className="dashboard-empty empty-ledger">
        <Image src="/wallet.png" width={1452} height={1083} sizes="112px" loading="eager" alt="" />
        <h3>Belum ada transaksi bulan ini</h3>
        {hasCategories ? <p>Gunakan <strong>Tambah transaksi</strong> untuk mencatat pendapatan atau belanja. Anda juga boleh mencatat melalui Telegram.</p> :
          <p>Pilih <strong>Tambah kategori</strong> dahulu untuk mula mencatat transaksi.</p>}
        <Link className="activity-link" href="/settings#telegram"><Icon name="chat" size={16} />Tetapan Telegram</Link>
      </div>}
    <DailySpending period={period} spendingDays={spendingDays} />
  </section>;
}
