import Link from "next/link";
import { Icon } from "@/components/icon";
import { ledgerHref, monthDates } from "@/lib/finance/ledger-links";
import { Decimal, formatMyr } from "@/lib/finance/money";
import "./summary.css";

const monthName = new Intl.DateTimeFormat("ms-MY", { month: "long", year: "numeric", timeZone: "UTC" });

function Amount({ value }: { value: string }) {
  const [currency, digits] = formatMyr(value).split(" ");
  return <strong className="metric-amount" data-long={digits.length > 8 || (currency.startsWith("−") && digits.length >= 8)}><small>{currency}</small>{" "}{digits}</strong>;
}

function MiniTrend({ values }: { values: string[] }) {
  if (values.length < 2 || values.every((v) => new Decimal(v).isZero())) return null;
  const max = Decimal.max(...values);
  const range = max.minus(Decimal.min(...values));
  const points = values.map((value, index) => ({
    x: 4 + 100 * index / (values.length - 1),
    y: range.isZero() ? "24" : max.minus(value).div(range).mul(36).plus(6).toFixed(2),
  }));
  const line = points.map(({ x, y }) => `${x},${y}`).join(" ");
  return <svg className="mini-trend" viewBox="0 0 110 50" aria-hidden="true">
    <title>{`Trend ${values.length} bulan`}</title>
    <polyline points={line} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="104" cy={points.at(-1)?.y} r="4.5" stroke="currentColor" strokeWidth="2.5" fill="var(--surface)" />
  </svg>;
}

export function Summary({ totals, period, level = 2, linkRecords = false }: {
  totals: { income: string; expense: string; net: string; trend: { income: string; expense: string }[] };
  period: string;
  level?: 2 | 3;
  linkRecords?: boolean;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  const previousMonth = totals.trend.at(-2);
  return <div className="summary-grid">
    <section className="net-panel">
      <time className="sr-only" dateTime={period}>{monthName.format(new Date(`${period}-01T00:00:00Z`))}</time>
      <Heading><Icon name="wallet" size={22} />Pendapatan bersih direkod</Heading>
      <Amount value={totals.net} />
      <p>Pendapatan tolak perbelanjaan</p>
      <MiniTrend values={totals.trend.map((row) => new Decimal(row.income).minus(row.expense).toFixed(2))} />
    </section>
    {(["income", "expense"] as const).map((key) => <section className={`flow-total flow-${key}`} key={key}>
      <div className="flow-label">
        <Heading><Icon name={key} size={22} />{key === "income" ? "Pendapatan" : "Perbelanjaan"}</Heading>
        <Amount value={totals[key]} />
        <p>{previousMonth ? <>Bulan lalu <span>{formatMyr(previousMonth[key])}</span></> : "Bulan pertama demo"}</p>
      </div>
      <MiniTrend values={totals.trend.map((row) => row[key])} />
      {linkRecords && <Link className="metric-link" prefetch={false}
        href={ledgerHref({ ...monthDates(period), type: key === "income" ? "INCOME" : "EXPENSE" })}
        aria-label={key === "income" ? "Lihat rekod pendapatan" : "Lihat rekod perbelanjaan"}>
        <Icon name="outward" size={19} />
      </Link>}
    </section>)}
  </div>;
}
