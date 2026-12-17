import Link from "next/link";
import { Icon } from "@/components/icon";
import { ledgerHref, monthDates } from "@/lib/finance/ledger-links";
import { Decimal, formatMyr } from "@/lib/finance/money";
import "./summary.css";

const monthName = new Intl.DateTimeFormat("ms-MY", { month: "long", year: "numeric", timeZone: "UTC" });

function Amount({ value }: { value: string }) {
  const [currency, digits] = formatMyr(value).split(" ");
  return <strong className="metric-amount"><small>{currency}</small>{" "}{digits}</strong>;
}

function MiniTrend({ values }: { values: string[] }) {
  if (values.filter((value) => !new Decimal(value).isZero()).length < 2) return null;
  const max = Decimal.max(...values);
  return <div className="mini-trend" aria-hidden="true" title={`Trend ${values.length} bulan`}>
    {values.map((value, index) => <i key={index}
      style={{ height: `${new Decimal(value).div(max).mul(100).toFixed(2)}%` }} />)}
  </div>;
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
      <time dateTime={period}>{monthName.format(new Date(`${period}-01T00:00:00Z`))}</time>
      <Heading>Pendapatan bersih direkod</Heading>
      <Amount value={totals.net} />
      <p>Pendapatan tolak perbelanjaan</p>
    </section>
    <div className="flow-totals">
      {(["income", "expense"] as const).map((key) => <section className={`flow-total flow-${key}`} key={key}>
        <span className="flow-symbol"><Icon name={key} size={21} /></span>
        <div className="flow-label"><Heading>{key === "income" ? "Pendapatan" : "Perbelanjaan"}</Heading>
          <p>{previousMonth ? <>Bulan lalu <span>{formatMyr(previousMonth[key])}</span></> : "Bulan pertama demo"}</p>
        </div>
        <Amount value={totals[key]} />
        {!linkRecords && <MiniTrend values={totals.trend.map((row) => row[key])} />}
        {linkRecords && <Link className="metric-link" prefetch={false}
          href={ledgerHref({ ...monthDates(period), type: key === "income" ? "INCOME" : "EXPENSE" })}
          aria-label={key === "income" ? "Lihat rekod pendapatan" : "Lihat rekod perbelanjaan"}>
          <Icon name="outward" size={16} />
        </Link>}
      </section>)}
    </div>
  </div>;
}
