import Link from "next/link";
import { Icon } from "@/components/icon";
import { PrivateAmount } from "./privacy";
import { getTranslations } from "@/lib/i18n/server";
import { displayDate, monthRange } from "@/lib/finance/dates";
import { periodDates } from "@/lib/finance/budget-period";
import { dailyAmount } from "@/lib/finance/payday-balance";
import { Decimal, formatMyr } from "@/lib/finance/money";
import type { IntegratedReport } from "@/lib/finance/monthly-read";
import { MonthlyBreakdown } from "./monthly-breakdown";
import { BreakdownToggle } from "./breakdown-toggle";
import { linkedLimits, monthlyRows, openAllocations } from "@/lib/finance/monthly-projection";
import "./monthly-overview.css";

function Money({ value }: { value: string }) {
  return <PrivateAmount>{formatMyr(value)}</PrivateAmount>;
}

export async function MonthlyOverview({ plan, showDaily = true, limits = false, openReport = false, demo = false, children }: {
  plan: IntegratedReport; showDaily?: boolean; limits?: boolean; openReport?: boolean; demo?: boolean;
  children?: React.ReactNode;
}) {
  const t = await getTranslations();
  const month = t.month.format(monthRange(plan.month).start);
  const dailyLabel = plan.cycle ? t("sehari hingga akhir kitaran") : t("sehari hingga akhir bulan");
  const title = t("Bajet bersepadu") + " · " + month;
  const href = "/budgets?month=" + plan.month;
  const base = Decimal.max(1, plan.allocated, new Decimal(plan.salary).plus(plan.carry).plus(plan.reserve));
  const share = (v: string) => new Decimal(v).div(base).mul(100).toFixed(2) + "%";
  const cuts = new Decimal(plan.outside).plus(plan.over).plus(plan.upcomingExcess);
  const { pending, flexible } = openAllocations(plan);
  const categories = linkedLimits(plan);
  const dashboard = !!children;
  const daily = demo && plan.days > 0 ? dailyAmount(new Decimal(plan.safe), plan.days) : plan.daily;
  const primary = dashboard ? plan.closeAmount ?? plan.safe : plan.projected;
  const breakdown = <MonthlyBreakdown plan={plan} t={t} pendingCount={pending.length} />;
  const adjustments = <div className="integrated-split">
    {!dashboard && <div><span>{t("Baki selamat dibelanjakan")}</span><b><Money value={plan.safe} /></b></div>}
    {dashboard && <div><span>{t("Baki dirancang")}</span><b><Money value={plan.free} /></b></div>}
    <div><span>{t("Penjimatan bil")}</span><b><Money value={plan.released} /></b></div>
    {plan.carry !== "0.00" && <div><span>{t("Baki dibawa")}</span><b><Money value={plan.carry} /></b></div>}
    {plan.reserve !== "0.00" && <div><span>{t("Sasaran tambahan")}</span><b><Money value={plan.reserve} /></b></div>}
    <div data-low={cuts.gt(0)}><span>{t("Lebihan dan luar bajet")}</span><b><Money value={cuts.toFixed(2)} /></b></div>
  </div>;
  const totals = [
    ...(children ? [] : monthlyRows(plan)).map(g => ({ label: g.name, planned: g.planned, actual: g.actual, balance: g.difference })),
    { label: t("Luar bajet"), planned: null, actual: plan.outside, balance: null },
    { label: t("Pendapatan"), planned: plan.salary, actual: plan.income, balance: null },
    { label: t("Baki"), planned: plan.free, actual: plan.recordedBalance, balance: null },
  ];
  return <section className="integrated-overview" aria-label={title}>
    <header data-dashboard={dashboard}><strong><Icon name="calendar" />
      <span>{t("Bajet bersepadu")}<span className="overview-month">{month}</span>
        {plan.cycle && <span className="overview-month">{displayDate(plan.start, t.locale)} – {displayDate(periodDates(plan.cycle).to, t.locale)}</span>}</span></strong>
      {demo ? <a className="inline-link" href="#bajet">{t("Had kategori")}<Icon name="down" size={16} /></a>
        : <Link className="inline-link" prefetch={false} href={href}>{t("Lihat bajet penuh")}<Icon name="arrow" size={16} /></Link>}
    </header>
    <div className="integrated-figures" data-dashboard={dashboard}>
      {(!dashboard || demo) && <div className="integrated-hero" data-low={primary.startsWith("-")}>
        <span>{dashboard ? plan.closeAmount !== null ? t("Baki akhir bulan") : t("Baki selamat dibelanjakan") : t("Baki bebas dijangka")}</span>
        <strong><Money value={primary} /></strong>
        {showDaily && daily && <span><Money value={daily} /> {dailyLabel}</span>}
        {dashboard && <div className="dashboard-projected">{t("Baki bebas dijangka")}
          <b data-low={plan.projected.startsWith("-")}><Money value={plan.projected} /></b></div>}
      </div>}
      <div className="integrated-split">
        <div><b>{t("Gaji dirancang")}</b><b><Money value={plan.salary} /></b></div>
        <PrivateAmount><div className="integrated-meter" aria-hidden="true">
          <i style={{ width: share(plan.committed) }} /><i style={{ width: share(plan.flexible) }} /><i style={{ width: share(plan.savings) }} />
        </div></PrivateAmount>
        <div><span>{t("Jumlah diperuntukkan")}</span><b><Money value={plan.allocated} /></b></div>
        {!dashboard && <div><span>{t("Baki dirancang")}</span><b><Money value={plan.free} /></b></div>}
      </div>
      {dashboard ? <>
        <table className="breakdown-compact" aria-label={t("Pecahan bajet")}>
          <thead><tr><th>{t("Jenis")}</th><th>{t("Dirancang")}</th><th>{t("Digunakan")}</th></tr></thead>
          <tbody>{[[t("Tetap"),plan.committed,plan.paid],[t("Fleksibel"),plan.flexible,plan.flexibleSpent],
            [t("Simpanan"),plan.savings,plan.saved]].map(([label, planned, used]) =>
              <tr key={label}><th scope="row">{label}</th><td><Money value={planned} /></td><td><Money value={used} /></td></tr>)}</tbody>
        </table>
        {!demo && <BreakdownToggle />}
        <div id="dashboard-breakdown">{adjustments}{breakdown}</div>
      </> : adjustments}
    </div>
    {!dashboard && breakdown}
    {children}
    {limits && categories.length > 0 && <div className="integrated-limits">
      <strong>{t("Peruntukan kategori dalam pelan")}</strong>
      {categories.map(c => <div key={c.id}><span>{c.name}</span><b><Money value={c.spent} /> / <Money value={c.limit} /></b></div>)}
      <p>{t("Had kategori yang ditetapkan berasingan tidak ditolak lagi daripada gaji.")}</p>
    </div>}
    <details id="monthly-report" open={openReport}><summary>{t("Laporan bulanan")} · {t("Rancangan dan rekod sebenar")}</summary>
      <p>{t("Baki selamat mengambil kira wang diterima, komitmen tetap, bajet fleksibel dan simpanan. Bil ikut bulan matang, aliran tunai ikut tarikh bayaran.")}</p>
      {plan.days > 0 && categories.map(c => {
        const left = new Decimal(c.limit).minus(c.spent);
        return <p key={c.id}><b>{c.name}</b> · {t("Baki")} <Money value={left.toFixed(2)} /> · <Money value={dailyAmount(Decimal.max(0,left),plan.days)} /> {dailyLabel}</p>;
      })}
      {pending.length > 0 && <p><b>{t("Belum dibayar")}</b> {pending.map(i =>
        <span key={i.id}> · {i.name} <Money value={i.left} /></span>)}</p>}
      {flexible.length > 0 && <p><b>{t("Baki fleksibel")}</b> {flexible.map(i =>
        <span key={i.id}> · {i.name} <Money value={i.left} /></span>)}</p>}
      <div className="integrated-table" tabIndex={0}>
        <table aria-label={t("Laporan bulanan")}>
          <thead><tr><th>{children ? t("Laporan bulanan") : t("Item atau kumpulan")}</th><th>{t("Dirancang")}</th><th>{t("Sebenar")}</th>{!children && <th>{t("Baki peruntukan")}</th>}</tr></thead>
          <tbody>
            {totals.map((g, i) => <tr key={i}><th scope="row">{g.label}</th>
              <td data-label={t("Dirancang")}>{g.planned ? <Money value={g.planned} /> : "—"}</td>
              <td data-label={t("Sebenar")}><Money value={g.actual} /></td>
              {!children && <td data-label={t("Baki peruntukan")} data-low={g.balance?.startsWith("-")}>
                {g.balance ? <Money value={g.balance} /> : "—"}
              </td>}</tr>)}
          </tbody>
        </table>
      </div>
      <p>{t("Baki sebenar menggunakan pendapatan direkod selepas belanja, bayaran hutang dan caruman tabung. Tanda manual hanya mengubah senarai semak.")}</p>
      <p>{t("Lebihan bil selesai menambah baki bebas. Peruntukan fleksibel kekal hingga akhir bulan.")}</p>
    </details>
  </section>;
}
