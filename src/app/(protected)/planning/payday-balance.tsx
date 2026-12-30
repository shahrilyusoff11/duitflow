import Link from "next/link";
import { Icon } from "@/components/icon";
import { WalletMascot } from "@/components/finance/wallet-mascot";
import { displayDate, parseDate } from "@/lib/finance/dates";
import type { getSalary } from "@/lib/finance/planning";
import { getTranslations } from "@/lib/i18n/server";
import { Amount, Money } from "./common";
import { PlanForm } from "./forms";

export async function PaydayBalance({ data }: { data: Awaited<ReturnType<typeof getSalary>> }) {
  const t = await getTranslations();
  const plan = data.paydayBalance;
  const after = data.afterPayday;
  if (data.pendingSurplus) return <section className="account-card">
    <h2>{t("Lebihan sebelum gaji")}</h2>
    <p>{t("Urus lebihan di Dashboard sebelum memulakan kiraan baharu.")}</p>
    <Link href="/dashboard#payday-surplus" className="inline-link">{t("Urus lebihan")} <Icon name="arrow" /></Link>
  </section>;
  const tomorrow = parseDate(data.today);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const date = (value: string) => displayDate(value, t.locale);
  const short = plan?.remaining.startsWith("-");
  const form = <PlanForm operation="paydayBalance" id={plan?.revision ?? after?.revision}
    label={plan || after ? t("Gantikan baki dan kira semula") : t("Simpan dan kira")}>
    <input type="hidden" name="today" value={data.today} />
    <Amount name="opening" label={t("Baki sekarang (MYR)")} />
    <label>{t("Tarikh gaji seterusnya")}
      <input name="nextPayday" type="date" required min={tomorrow.toISOString().slice(0, 10)} max="2100-12-31"
        defaultValue={plan?.end ?? (data.version !== undefined ? data.end : undefined)} />
    </label>
    <Amount name="reserved" label={t("Wang untuk diasingkan (MYR, pilihan)")} optional initial={plan?.reserved} />
    <p>{t("Masukkan simpanan atau komitmen yang masih perlu diasingkan. Bil dalam DuitFlow ditolak secara automatik.")}</p>
  </PlanForm>;

  if (!plan) return <div className="plan-columns">
    <section className="account-card">
      {after ? <>
        <h2>{t("Baki semasa")} · <Money value={after.balance} /></h2>
        <p>{t("Mula pada {0}", date(after.start))}</p>
        <p>{t("Anggaran hingga gaji sudah tamat. Dashboard mengutamakan baki semasa hingga hujung bulan.")}</p>
        <details>
          <summary>{t("Mula dengan baki hari ini")}</summary>
          <p>{t("Masukkan baki terkini. Kiraan baharu bermula sekarang dan semua rekod lama kekal.")}</p>
          {form}
        </details>
        <PlanForm operation="deletePaydayBalance" id={after.revision} label={t("Padam baki permulaan")} danger>
          <input type="hidden" name="today" value={data.today} />
        </PlanForm>
      </> : <>
        <h2>{t("Mula dengan baki hari ini")}</h2>
        <p>{t("Masukkan wang yang ada sekarang. Tak perlu isi transaksi lama atau gaji penuh.")}</p>
        {form}
      </>}
    </section>
    <aside className="account-card payday-guide">
      <WalletMascot mood="planning" />
      <h3>{t("Bagaimana anggaran harian dikira?")}</h3>
      <p>{t("DuitFlow menolak bil tertunggak, bil yang perlu dibayar sebelum gaji dan wang yang anda asingkan. Baki dibahagi mengikut hari yang tinggal termasuk hari ini.")}</p>
      <p>{t("Anggaran harian tamat pada hari gaji. Jika anda mula selepas 1 haribulan, baki semasa kekal di atas dashboard hingga hujung bulan.")}</p>
    </aside>
  </div>;

  return <div className="plan-columns" key={plan.revision}>
    <div className="plan-stack">
      <section className="account-card salary-hero" role="status">
        <h2>{t("Anggaran belanja bebas sehari")}</h2>
        <strong><Money value={plan.daily} /></strong>
        <p>{t("{0} hari hingga gaji seterusnya pada {1}", plan.days, date(plan.end))}</p>
        <b className={short ? "plan-late" : undefined}>{short ? t("Kekurangan") : t("Baki hingga gaji")} · <Money value={short ? plan.remaining.slice(1) : plan.remaining} /></b>
      </section>
      <section className="account-card">
        <h2>{t("Kiraan sejak {0}", date(plan.start))}</h2>
        <dl className="plan-list">
          <div><dt>{t("Baki permulaan")}</dt><dd><Money value={plan.opening} /></dd></div>
          <div><dt>{t("Wang masuk")}</dt><dd>+ <Money value={plan.incoming} /></dd></div>
          <div><dt>{t("Wang keluar")}</dt><dd>− <Money value={plan.outgoing} /></dd></div>
          <div><dt>{t("Baki semasa")}</dt><dd><Money value={plan.balance} /></dd></div>
          <div><dt><Link href="/bills" className="inline-link">{t("Bil belum dibayar")} <Icon name="outward" size={14} /></Link></dt><dd>− <Money value={plan.due} /></dd></div>
          <div><dt>{t("Wang diasingkan")}</dt><dd>− <Money value={plan.reserved} /></dd></div>
          <div><dt>{t("Baki bebas")}</dt><dd className={short ? "plan-late" : undefined}><Money value={plan.remaining} /></dd></div>
        </dl>
        <p>{t("Catatan baharu termasuk pinjaman dan bayaran balik mengemas kini anggaran. Gunakan Rekod bayaran untuk bil berjadual.")}</p>
      </section>
    </div>
    <section className="account-card plan-item">
      <h2>{t("Baki hingga gaji")}</h2>
      <p>{t("Anggaran harian tamat pada hari gaji. Jika anda mula selepas 1 haribulan, baki semasa kekal di atas dashboard hingga hujung bulan.")}</p>
      <Link className="inline-link" href="/dashboard">{t("Lihat dashboard")} <Icon name="arrow" /></Link>
      <details>
        <summary>{t("Kemas kini baki atau tarikh gaji")}</summary>
        <p>{t("Masukkan baki terkini. Kiraan baharu bermula sekarang dan semua rekod lama kekal.")}</p>
        {form}
      </details>
      <PlanForm operation="deletePaydayBalance" id={plan.revision} label={t("Padam anggaran ini")} danger>
        <input type="hidden" name="today" value={data.today} />
      </PlanForm>
    </section>
  </div>;
}
