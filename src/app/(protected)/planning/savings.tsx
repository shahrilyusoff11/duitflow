import { SavingFields } from "@/components/finance/saving-fields";
import { WalletSelect, WalletName } from "@/components/finance/wallet-select";
import { MonthlyOverview } from "@/components/finance/monthly-overview";
import Link from "next/link";
import { getTranslations } from "@/lib/i18n/server";
import { displayDate, monthRange, todayInMalaysia } from "@/lib/finance/dates";
import { getGoals, getSalary } from "@/lib/finance/planning";
import { WalletMascot } from "@/components/finance/wallet-mascot";
import { Icon } from "@/components/icon";
import { Amount, Figures, Money } from "./common";
import { Allocations, PlanForm } from "./forms";
import { PaydayBalance } from "./payday-balance";
import { planningHref } from "@/components/finance/planning-links";

type Goals = Awaited<ReturnType<typeof getGoals>>;
type Goal = Goals["rows"][number];

async function GoalFields({ row }: { row?: Goal }) {
  const t = await getTranslations();
  return <>
    <label>{t("Nama tabung")}<input name="name" defaultValue={row?.name} required maxLength={60} /></label>
    {row && !row.telegram && <WalletSelect initial={row.walletId} optional label={t("Dompet untuk tabung web (rujukan sahaja)")} />}
    <Amount label={t("Sasaran (MYR)")} name="target" initial={row?.target} />
    <Amount label={t("Sudah disimpan (MYR)")} name="saved" initial={row?.saved} optional />
    <Amount label={t("Simpanan bulanan (MYR)")} name="monthly" initial={row?.monthly} optional />
  </>;
}

function Source({ goals, row }: { goals: Goals; row?: Goal }) {
  return <>
    {row && <input type="hidden" name="source" value={row.telegram ? "telegram" : "web"} />}
    {goals.connection && <>
      <input type="hidden" name="connection" value={goals.connection} />
      <input type="hidden" name="revision" value={goals.revision} />
    </>}
  </>;
}

export async function Savings({ userId }: { userId: string }) {
  const t = await getTranslations();
  const goals = await getGoals(userId);
  const today=todayInMalaysia();
  return <>
    <Figures items={[[t("Sudah disimpan"), goals.saved], [t("Baki sasaran"), goals.remaining]]} />
    <div className="plan-columns">
      <div className="plan-stack">
        <div className="plan-row"><h2>{t("Tabung")}</h2><a className="inline-link" href="#new-goal"><Icon name="plus" />{t("Tambah tabung")}</a></div>
        <details className="account-card plan-item" id="external">
          <summary>{t("Rekod simpanan tanpa sasaran")}</summary>
          <PlanForm operation="newSaving" label={t("Rekod simpanan")}>
            <input name="savingId" type="hidden" value={crypto.randomUUID()}/>
            <label>{t("Nama simpanan")}<input name="label" required maxLength={60} placeholder="ASB"/></label>
            <Amount label={t("Amaun (MYR)")} />
            <label>{t("Tarikh")}<input name="day" type="date" defaultValue={today} max={today} required/></label>
            <SavingFields transfers={goals.transfers}/>
          </PlanForm>
        </details>
        {!!goals.entries.length && <details className="account-card plan-item" id="contributions">
          <summary>{t("Sejarah caruman")}</summary>
          {goals.entries.map(row=><div className="plan-row" key={row.id}>
            <div><b>{row.label || t("Tabung terdahulu")}</b> · <Money value={row.amount}/>
              <p>{displayDate(row.day,t.locale)} · {row.reused?t("Pindahan asal dikekalkan"):row.wallet?t("Termasuk pergerakan dompet"):t("Jejak sahaja")}</p></div>
            <PlanForm operation="reverseSaving" label={t("Batalkan caruman")} id={row.id} danger/>
          </div>)}
        </details>}
        {goals.surplusHistory.length > 0 && <details className="account-card plan-item" id="surplus-history">
          <summary>{t("Sejarah simpanan lebihan")}</summary>
          <dl className="plan-list">{goals.surplusHistory.map(row =>
            <div key={row.id}>
              <dt>{t.month.format(monthRange(row.month).start)} · {row.payday && <>{t("Lebihan sebelum gaji")} · </>}{row.name ?? t("Tabung terdahulu")}{row.telegram && " · Telegram"}</dt>
              <dd><Money value={row.amount} /></dd>
            </div>)}
          </dl>
        </details>}
        {!goals.rows.length && <div className="account-card plan-empty"><WalletMascot mood="planning" />
          <h3>{t("Apa yang anda nak capai?")}</h3>
          <p>{t("Tetapkan sasaran dan jumlah bulanan untuk melihat anggaran tempoh simpanan.")}</p>
        </div>}
        {goals.rows.map(row => {
          const source = <Source goals={goals} row={row} />;
          const revision = { id: row.id, version: row.version };
          return <article key={row.id + ":" + row.version} className="account-card plan-item">
            <div className="plan-row">
              <div><small>{row.telegram ? "Telegram" : "Web"}<WalletName id={row.walletId} /></small><h3>{row.name}</h3></div>
              <strong className="plan-balance">{row.percent}%</strong>
            </div>
            <div className="budget-status" data-status="OK">
              <progress max={100} value={row.percent} aria-label={row.name} />
              <div className="plan-row"><b><Money value={row.saved ?? "0"} /> / <Money value={row.target} /></b>
                {row.remaining === "0.00" ? <b>{t("Sasaran simpanan tercapai!")}</b> :
                  row.months && <span>{t("{0} bulan lagi", row.months)}</span>}
              </div>
            </div>
            {row.monthly && <small>{t("Setiap bulan")} · <Money value={row.monthly} /></small>}
            <details><summary>{t("Tambah simpanan")}</summary>
              <PlanForm {...revision} operation="deposit" label={t("Simpan")}>{source}<Amount label={t("Amaun (MYR)")} />
                <SavingFields initial={row.walletId} transfers={goals.transfers}/>
              </PlanForm>
            </details>
            <details><summary>{t("Ubah tabung")}</summary>
              <PlanForm {...revision} operation="editGoal" label={t("Simpan")}>{source}<GoalFields row={row} /></PlanForm>
              <PlanForm {...revision} operation="deleteGoal" label={t("Padam tabung")} danger>{source}</PlanForm>
            </details>
          </article>;
        })}
      </div>
      <section className="account-card" id="new-goal">
        <h2>{t("Tabung baharu")}</h2>
        <p>{t("Catat simpanan sendiri. Tiada wang dipindahkan.")}</p>
        <PlanForm operation="addGoal" label={t("Simpan tabung")}>
          <GoalFields />
          {goals.connection && <>
            <Source goals={goals} />
            <label>{t("Simpan di")}<select name="source" defaultValue="web">
              <option value="web">{t("Akaun web")}</option>
              <option value="telegram">Telegram · /tabung</option>
            </select></label>
            <p>{t("Tabung Telegram turut berubah dalam chat dan dipadam apabila sambungan diputuskan. Tabung web kekal. Tabung bernama sama di web dan Telegram dikira berasingan.")}</p>
          </>}
        </PlanForm>
      </section>
    </div>
  </>;
}

export async function Salary({ data, month, year, basis }: {
  data: Awaited<ReturnType<typeof getSalary>>; month: string; year: string; basis: unknown;
}) {
  const t = await getTranslations();
  const useBalance = basis === "balance" || (!!data.paydayBalance && basis !== "salary");
  const href = planningHref("salary", year) + "&month=" + month;
  return <>
    <div className="salary-basis">
      <Link href={href + "&basis=balance"} aria-current={useBalance ? "page" : undefined}>{t("Baki hari ini")}</Link>
      <Link href={href + "&basis=salary"} aria-current={!useBalance ? "page" : undefined}>{t("Gaji bulanan")}</Link>
    </div>
    {useBalance ? <PaydayBalance data={data} /> : <>
      {data.paydayBalance && <p className="salary-notice">{t("Anggaran harian menggunakan baki permulaan hingga {0}. Pelan bulanan anda kekal.", displayDate(data.paydayBalance.end, t.locale))}</p>}
      {data.integrated ? <>
        <MonthlyOverview plan={data.integrated} showDaily={!data.paydayBalance} />
        <p className="salary-notice">{t("Gaji dan tarikh bajet ini kekal sehingga anda menyimpan perubahan dalam Bajet Bulanan.")}{" "}
          <Link className="text-link" href={"/budgets?month=" + month + "#tempoh"}>{t("Semak bajet")}</Link></p>
        <details><summary>{t("Ubah gaji biasa dan hari gaji")}</summary><MonthlySalary data={data} /></details>
      </> : <MonthlySalary data={data} />}
    </>}
  </>;
}

async function MonthlySalary({ data }: { data: Awaited<ReturnType<typeof getSalary>> }) {
  const t = await getTranslations();
  const values = [
    [t("Belanja direkod"), data.spent, "/transactions?type=EXPENSE&from=" + data.start + "&to=" + data.today],
    [t("Bil belum dibayar"), data.due, "/bills"],
    [t("Simpanan bulanan"), data.savings, "/planning?tab=goals"],
    ...data.allocations.map(a => [a.name, a.amount, "", a.walletId ?? ""]),
  ];
  return <div className="plan-columns">
    <div className="plan-stack">
      <section className="account-card salary-hero">
        <h2>{t("Anggaran sehari jika gaji diterima")}</h2>
        <strong><Money value={data.daily} /></strong>
        <p>{t("{0} hari hingga gaji seterusnya pada {1}", data.days, displayDate(data.end, t.locale))}</p>
      </section>
      <section className="account-card">
        <h2>{t("Kitaran bermula {0}", displayDate(data.start, t.locale))}</h2>
        <dl className="plan-list">
          <div><dt>{data.version === undefined ? t("Pendapatan direkod") : t("Gaji dirancang")}</dt><dd><Money value={data.salary} /></dd></div>
          {values.map(([label, value, href, wallet], i) => <div key={i}><dt>{href ? <Link className="inline-link" href={href}>{label}<Icon name="outward" size={14} /></Link> : <>{label}<WalletName id={wallet} /></>}</dt>
            <dd>− <Money value={value} /></dd></div>)}
          <div><dt>{t("Baki bebas")}</dt><dd className={data.remaining.startsWith("-") ? "plan-late" : ""}><Money value={data.remaining} /></dd></div>
        </dl>
        <p>{t("Termasuk belanja hingga hari ini dan bil tertunggak atau matang sebelum gaji seterusnya. Simpanan dihadkan kepada baki sasaran.")}</p>
      </section>
    </div>
    <section className="account-card" key={data.version ?? "new"}>
      <h2>{t("Gaji dan hari gaji")}</h2>
        <p>{t("Gaji dan tarikh ini dicadangkan untuk bajet baharu. Pendapatan dan baki dompet kekal sehingga anda merekod transaksi.")}</p>
      <p>{t("Gaji ini menggantikan pendapatan direkod dalam anggaran sahaja.")} {t("Pendapatan direkod")} · <Money value={data.income} /></p>
      <PlanForm operation="salary" version={data.version} label={t("Simpan pelan")}>
        <Amount name="salary" initial={data.salary === "0.00" ? undefined : data.salary} label={t("Gaji bersih (MYR)")} />
        <label>{t("Hari gaji setiap bulan")}<input name="payday" type="number" min={1} max={31} required defaultValue={data.payday} /></label>
        <p>{t("Masukkan baki yang masih perlu diasingkan setiap kitaran. Kurangkan selepas berbelanja. Jangan ulang bil atau tabung.")}</p>
        <Allocations initial={data.allocations} />
      </PlanForm>
      {data.version !== undefined && <PlanForm operation="deleteSalary" version={data.version} label={t("Padam pelan")} danger />}
    </section>
  </div>;
}
