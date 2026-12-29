import { PrivateAmount } from "@/components/finance/privacy";
import { getTranslations } from "@/lib/i18n/server";
import Link from "next/link";
import { Icon } from "@/components/icon";
import type { getDashboard } from "@/lib/finance/dal";
import { displayDate } from "@/lib/finance/dates";
import { ledgerHref, monthDates } from "@/lib/finance/ledger-links";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { planningHref } from "./planning-links";
import "./summary.css";

function Amount({ value }: { value: string }) {
  const [currency, digits] = formatMyr(value).split(" ");
  return <strong className="metric-amount" data-long={digits.length > 8 || (currency.startsWith("−") && digits.length >= 8)}><PrivateAmount><span key={value} className="metric-value"><small>{currency}</small>{" "}{digits}</span></PrivateAmount></strong>;
}

type Dashboard = Awaited<ReturnType<typeof getDashboard>>;
type PartialMonth = NonNullable<NonNullable<Dashboard["planning"]>["partialMonth"]>;

export async function StartingSummary({ partial, totals, period }: {
  partial: PartialMonth; totals: Pick<Dashboard, "net" | "income" | "expense">; period: string;
}) {
  const t = await getTranslations();
  const dates = monthDates(period);
  return <>
    <div className="summary-grid starting-summary">
      <section className="net-panel">
        <h2><Icon name="wallet" size={22} />{t("Baki semasa")}</h2>
        <Amount value={partial.balance} />
        <p><time dateTime={partial.start}>{t("Mula pada {0}", displayDate(partial.start, t.locale))}</time></p>
        <Link className="metric-link" href={planningHref("salary") + "&basis=balance"} aria-label={t("Semak baki permulaan")}>
          <Icon name="outward" size={19} />
        </Link>
      </section>
      <section className="flow-total flow-income">
        <h2><Icon name="income" size={22} />{t("Pendapatan sejak mula")}</h2>
        <Amount value={partial.income} />
      </section>
      <section className="flow-total flow-expense">
        <h2><Icon name="expense" size={22} />{t("Belanja sejak mula")}</h2>
        <Amount value={partial.spent} />
      </section>
    </div>
    <details className="partial-records">
      <summary><Icon name="calendar" size={16} />{t("Rekod separa bulan")}<Icon name="chevron" size={16} /></summary>
      <p>{t("Jumlah bulan ini hanya meliputi transaksi yang direkodkan. Baki permulaan tidak dikira sebagai pendapatan.")}</p>
      <dl>
        {(["income", "expense"] as const).map(key => <div key={key}>
          <dt><Link href={ledgerHref({ ...dates, type: key === "income" ? "INCOME" : "EXPENSE" })} prefetch={false}
            aria-label={key === "income" ? t("Lihat rekod pendapatan") : t("Lihat rekod perbelanjaan")}>
            {key === "income" ? t("Pendapatan") : t("Perbelanjaan")} <Icon name="outward" size={14} />
          </Link></dt>
          <dd><PrivateAmount>{formatMyr(totals[key])}</PrivateAmount></dd>
        </div>)}
        <div><dt>{t("Pendapatan bersih direkod")}</dt><dd><PrivateAmount>{formatMyr(totals.net)}</PrivateAmount></dd></div>
      </dl>
    </details>
  </>;
}

async function MiniTrend({ values }: { values: string[] }) {
  const t = await getTranslations();
  if (values.length < 2 || values.every((v) => new Decimal(v).isZero())) return null;
  const max = Decimal.max(...values);
  const range = max.minus(Decimal.min(...values));
  const points = values.map((value, index) => ({
    x: 4 + 100 * index / (values.length - 1),
    y: range.isZero() ? "24" : max.minus(value).div(range).mul(36).plus(6).toFixed(2),
  }));
  const line = points.map(({ x, y }) => `${x},${y}`).join(" ");
  return <svg className="mini-trend" viewBox="0 0 110 50" aria-hidden="true">
    <title>{t("Trend {0} bulan", values.length)}</title>
    <polygon points={`4,48 ${line} 104,48`} fill="currentColor" opacity=".1" />
    <polyline points={line} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="104" cy={points.at(-1)?.y} r="4.5" stroke="currentColor" strokeWidth="2.5" fill="var(--surface)" />
  </svg>;
}

export async function Summary({ totals, period, level = 2, linkRecords = false, deposits }: {
  totals: { income: string; expense: string; net: string; trend: { income: string; expense: string }[] };
  period: string;
  level?: 2 | 3;
  linkRecords?: boolean;
  deposits?: string;
}) {
  const t = await getTranslations();
  const Heading = level === 2 ? "h2" : "h3";
  const previousMonth = totals.trend.at(-2);
  return <div className="summary-grid" data-savings={deposits !== undefined}>
    <section className="net-panel">
      <time className="sr-only" dateTime={period}>{t.month.format(new Date(`${period}-01T00:00:00Z`))}</time>
      <Heading><Icon name="wallet" size={22} />{t("Pendapatan bersih direkod")}</Heading>
      <Amount value={totals.net} />
      <p>{t("Pendapatan tolak perbelanjaan")}</p>
      <MiniTrend values={totals.trend.map((row) => new Decimal(row.income).minus(row.expense).toFixed(2))} />
    </section>
    {(["income", "expense"] as const).map((key) => <section className={`flow-total flow-${key}`} key={key}>
      <div className="flow-label">
        <Heading><Icon name={key} size={22} />{key === "income" ? t("Pendapatan") : t("Perbelanjaan")}</Heading>
        <Amount value={totals[key]} />
        <p>{previousMonth ? <>{t("Bulan lalu")} <span><PrivateAmount>{formatMyr(previousMonth[key])}</PrivateAmount></span></> : t("Bulan pertama demo")}</p>
      </div>
      <MiniTrend values={totals.trend.map((row) => row[key])} />
      {linkRecords && <Link className="metric-link" prefetch={false}
        href={ledgerHref({ ...monthDates(period), type: key === "income" ? "INCOME" : "EXPENSE" })}
        aria-label={key === "income" ? t("Lihat rekod pendapatan") : t("Lihat rekod perbelanjaan")}>
        <Icon name="outward" size={19} />
      </Link>}
    </section>)}
    {deposits !== undefined && <section className="flow-total flow-savings">
      <Heading><Icon name="sparkle" size={22} />{t("Simpanan")}</Heading>
      <Amount value={deposits} />
      <p>{t("Caruman tabung")}</p>
    </section>}
  </div>;
}
