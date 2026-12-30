import { PrivateAmount } from "@/components/finance/privacy";
import { WalletMascot } from "@/components/finance/wallet-mascot";
import { Icon } from "@/components/icon";
import { Decimal, formatMyr } from "@/lib/finance/money";
import type { IntegratedReport } from "@/lib/finance/monthly-read";
import { dailyAmount } from "@/lib/finance/payday-balance";
import { getTranslations } from "@/lib/i18n/server";

function Money({ value }: { value: string }) {
  return <PrivateAmount>{formatMyr(value)}</PrivateAmount>;
}

function Calculation({ rows, label, total }: {
  rows: [string, string, ("+" | "−")?][]; label: string; total: string;
}) {
  return <dl>
    {rows.map(([name, value, sign]) => sign && value === "0.00" ? null :
      <div key={name}><dt>{name}</dt><dd><PrivateAmount>{sign} {formatMyr(value)}</PrivateAmount></dd></div>)}
    <div><dt>{label}</dt><dd><Money value={total} /></dd></div>
  </dl>;
}

export async function DashboardBalance({ plan, showDaily }: { plan: IntegratedReport; showDaily: boolean }) {
  const t = await getTranslations();
  const closed = plan.closeAmount !== null;
  const daily = showDaily && plan.days > 0 && !closed ? dailyAmount(new Decimal(plan.safe), plan.days) : null;
  const cashLimited = new Decimal(plan.liquid).lt(plan.projected);
  // A saving earmarked at the previous close increases the target, without
  // using this month's salary or cash a second time.
  const fromSalary = new Decimal(plan.allocated).minus(plan.reserve).toFixed(2);
  const toSave = new Decimal(plan.savingsLeft).minus(plan.reserve).toFixed(2);
  const carried = new Decimal(plan.carry).minus(plan.paydaySurplus).toFixed(2);
  return <section className="safe-panel" aria-labelledby="balance-title">
    <div className="balance-head">
      <div className="balance-main">
        <div>
          <h2 id="balance-title">{closed ? t("Baki akhir bulan") : t("Baki selamat dibelanjakan")}</h2>
          <strong><Money value={plan.closeAmount ?? plan.safe} /></strong>
        </div>
        <WalletMascot mood="planning" />
      </div>
      <div className="balance-estimates">
        {daily && <div><b><Money value={daily} /></b> {plan.cycle ? t("sehari hingga akhir kitaran") : t("sehari hingga akhir bulan")}</div>}
        <div>{t("Baki bebas dijangka")} <b data-low={plan.projected.startsWith("-")}><Money value={plan.projected} /></b></div>
      </div>
    </div>
    <details className="balance-explanation">
      <summary><Icon name="chevron" size={16} />{closed ? t("Bagaimana bulan ini ditutup?") : t("Kenapa baki saya macam ni?")}</summary>
      {closed ? <>
        <p>{t("Baki ini direkod semasa bulan ditutup. Baki fleksibel yang belum digunakan dilepaskan pada waktu itu.")}</p>
        {plan.surplusSaved !== "0.00" && <p>{t("Simpanan daripada lebihan")} <b><Money value={plan.surplusSaved} /></b></p>}
        {plan.closeAmount !== plan.closable && <p>{t("Rekod berubah. Semak semula baki penutup.")}</p>}
      </> : <>
        <p>{t("DuitFlow pilih baki yang lebih rendah antara bajet dan wang yang direkod. Jika negatif, baki selamat ialah sifar.")}</p>
        <div className="balance-math">
          <Calculation label={t("Baki bebas dijangka")} total={plan.projected} rows={[
            [t("Gaji dirancang"), plan.salary],
            [t("Baki dibawa"), carried, "+"],
            [t("Lebihan sebelum gaji"), plan.paydaySurplus, "+"],
            [t("Peruntukan bulan ini"), fromSalary, "−"],
            [t("Penjimatan bil"), plan.released, "+"],
            [t("Lebihan belanja"), plan.over, "−"],
            [t("Luar bajet"), plan.outside, "−"],
            [t("Bil melebihi peruntukan"), plan.upcomingExcess, "−"],
            [t("Simpanan daripada lebihan"), plan.surplusSaved, "−"],
          ]} />
          <Calculation label={t("Baki selepas komitmen")} total={plan.liquid} rows={[
            [t("Pendapatan direkod"), plan.income],
            [t("Baki dibawa"), carried, "+"],
            [t("Lebihan sebelum gaji"), plan.paydaySurplus, "+"],
            [t("Pendapatan yang sudah dikira dalam lebihan"), plan.paydayIncome, "−"],
            [t("Perbelanjaan"), plan.ledger, "−"],
            [t("Bayaran hutang"), plan.repayments, "−"],
            [t("Caruman tabung"), plan.deposits, "−"],
            [t("Komitmen belum dibayar"), plan.unpaid, "−"],
            [t("Baki fleksibel"), plan.flexibleLeft, "−"],
            [t("Peruntukan bil ditahan"), plan.held, "−"],
            [t("Ditanda sahaja"), plan.marked, "−"],
            [t("Simpanan belum dibuat"), toSave, "−"],
          ]} />
        </div>
        <p>{cashLimited && plan.income === "0.00" && new Decimal(plan.salary).gt(0)
          ? t("Gaji sudah dirancang tetapi pendapatan bulan ini belum direkod.")
          : cashLimited ? t("Baki selepas komitmen mengehadkan belanja anda.") : t("Bajet bulan ini mengehadkan belanja anda.")}</p>
        {daily && <p>{t("Anggaran harian membahagikan baki selamat kepada {0} hari termasuk hari ini, dibundarkan ke bawah.", plan.days)}</p>}
      </>}
    </details>
  </section>;
}
