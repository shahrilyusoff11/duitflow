import { getTranslations } from "@/lib/i18n/server";
import { WalletMascot } from "./wallet-mascot";
import Link from "next/link";
import { Icon } from "@/components/icon";
import type { getDashboard } from "@/lib/finance/dal";
import { displayDate, monthRange } from "@/lib/finance/dates";
import { ledgerHref, ledgerQuery, monthDates } from "@/lib/finance/ledger-links";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { SpendingCalendar } from "./spending-calendar";
import { TransactionLedger } from "./transaction-ledger";

type Dashboard = Awaited<ReturnType<typeof getDashboard>>;

async function DailySpending({ period, spendingDays }: { period: string; spendingDays: Dashboard["spendingDays"] }) {
  const t = await getTranslations();
  if (!spendingDays.length) return null;
  const peak = spendingDays.reduce((best, day) => new Decimal(day.amount).gt(best.amount) ? day : best);
  const { start, end } = monthRange(period);
  end.setUTCDate(0);
  const days = Array.from({ length: end.getUTCDate() }, (_, index) => {
    const date = `${period}-${String(index + 1).padStart(2, "0")}`;
    const day = spendingDays.find((entry) => entry.date === date);
    if (!day) return null;
    return {
      date, label: displayDate(date, t.locale), count: day.count, amount: formatMyr(day.amount),
      share: new Decimal(day.amount).div(peak.amount).mul(100).toFixed(2) + "%",
      href: ledgerHref({ from: date, to: date, type: "EXPENSE" }),
    };
  });
  return <details className="daily-spending" key={period}>
    <summary>
      <span>{t("Kalendar perbelanjaan")}</span>
      <span className="daily-spark" aria-hidden="true">{days.map((day, index) =>
        <i key={index} style={{ height: day?.share }} data-spent={Boolean(day)} />
      )}</span>
      <Icon name="chevron" size={16} />
    </summary>
    <SpendingCalendar days={days} peakDate={peak.date} offset={(start.getUTCDay() + 6) % 7} />
  </details>;
}

export async function RecentActivity({ hasCategories, rows, period, spendingDays }: {
  hasCategories: boolean; rows: Dashboard["recent"]; period: string; spendingDays: Dashboard["spendingDays"];
}) {
  const t = await getTranslations();
  return <section id="terkini" tabIndex={-1} className="dashboard-card activity-ledger" aria-labelledby="recent-title">
    <header className="activity-heading">
      <h2 id="recent-title"><Icon name="net" />{t("Transaksi terkini")}</h2>
      <Link className="activity-link" href={ledgerHref(monthDates(period))}>{t("Semua transaksi")} <Icon name="arrow" size={16} /></Link>
    </header>
    {rows.length ? <TransactionLedger rows={rows} query={ledgerQuery(monthDates(period))} /> :
      <div className="dashboard-empty empty-ledger">
        <WalletMascot mood="welcome" />
        <h3>{t("Belum ada transaksi bulan ini")}</h3>
        {hasCategories ? <>
          <p className="mobile-only">{t("Tekan + di bawah untuk mencatat pendapatan atau belanja. Anda juga boleh mencatat melalui Telegram.")}</p>
          <p className="desktop-only">{t("Gunakan")} <strong>{t("Tambah transaksi")}</strong> {t("untuk mencatat pendapatan atau belanja. Anda juga boleh mencatat melalui Telegram.")}</p>
        </> :
          <p>{t("Pilih")} <strong>{t("Tambah kategori")}</strong> {t("dahulu untuk mula mencatat transaksi.")}</p>}
        <Link className="activity-link" href="/settings#telegram"><Icon name="chat" size={16} />{t("Tetapan Telegram")}</Link>
      </div>}
    <DailySpending period={period} spendingDays={spendingDays} />
  </section>;
}
