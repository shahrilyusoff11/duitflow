import Link from "next/link";
import { Icon } from "@/components/icon";
import { getTranslations } from "@/lib/i18n/server";
import { getWalletOptions } from "@/lib/finance/wallets";
import { annualReport, projectReport } from "@/lib/finance/reports";
import { listCategories } from "@/lib/finance/dal";
import { ledgerHref, monthDates } from "@/lib/finance/ledger-links";
import { monthRange } from "@/lib/finance/dates";
import { header } from "@/lib/finance/csv";
import { Figures, Money } from "./common";
import { ImportForm, PlanForm } from "./forms";

export async function Annual({ userId, year }: { userId: string; year: string }) {
  const t = await getTranslations();
  const data = await annualReport(userId, year);
  const month = (period: string) => t.shortMonth.format(monthRange(period).start);
  return <div className="plan-stack">
    <header className="plan-row"><h2>{t("Laporan tahunan")} · {year}</h2>
      <form className="filter-form plan-year" action="/planning">
        <input type="hidden" name="tab" value="annual" />
        <input aria-label={t("Tahun")} type="number" name="year" min={2000} max={2100} defaultValue={year} key={year} required />
        <button className="button">{t("Lihat")}</button>
      </form>
    </header>
    <Figures items={[[t("Pendapatan"), data.income], [t("Perbelanjaan"), data.expense], [t("Bersih"), data.net]]} />
    {data.plans.length > 0 && <nav className="plan-buttons" aria-label={t("Laporan bulanan")}>
      <strong>{t("Laporan bulanan")}</strong>
      {data.plans.map(period => <Link key={period} className="quiet-button" prefetch={false}
        href={"/dashboard?month=" + period + "&report=monthly#monthly-report"}>{month(period)} <Icon name="arrow" size={14} /></Link>)}
    </nav>}
    <div className="plan-columns">
      <section className="account-card">
        <div className="legend"><span>{t("Pendapatan")}</span><span>{t("Perbelanjaan")}</span></div>
        <div className="annual-bars" aria-hidden="true">{data.months.map(m => <div key={m.period}>
          <div><i style={{ height: m.incomeHeight + "%" }} /><i style={{ height: m.expenseHeight + "%" }} /></div>
          <span>{month(m.period)}</span>
        </div>)}</div>
        <div className="plan-table" tabIndex={0}>
          <table>
            <thead><tr><th>{t("Bulan")}</th><th>{t("Pendapatan")}</th><th>{t("Perbelanjaan")}</th><th>{t("Bersih")}</th></tr></thead>
            <tbody>{data.months.map(m => <tr key={m.period}>
              <th>{m.count ? <Link className="text-link" href={ledgerHref(monthDates(m.period))}>{month(m.period)}</Link> : month(m.period)}</th>
              <td><Money value={m.income} /></td><td><Money value={m.expense} /></td><td><Money value={m.net} /></td>
            </tr>)}</tbody>
          </table>
        </div>
      </section>
      <aside className="plan-stack">
        <div className="account-card plan-note"><h2>{t("Kadar simpanan")}</h2>
          <strong className="plan-balance">{data.rate === null ? "—" : data.rate + "%"}</strong>
          <p>{t("Pendapatan tolak belanja, dibahagi pendapatan. Anggaran ini berdasarkan rekod setahun penuh.")}</p>
          <a className="inline-link" href={`/planning/export?year=${year}`}><Icon name="down" />{t("Eksport transaksi")} · {year}</a>
        </div>
        <section className="account-card">
          <h2>{t("Belanja mengikut kategori")}</h2>
          {!data.categories.length && <p>{t("Belum ada belanja tahun ini.")}</p>}
          <dl className="plan-list">{data.categories.map(c => <div key={c.id}>
            <dt><Link className="text-link" href={ledgerHref({ from: year + "-01-01", to: year + "-12-31", type: "EXPENSE", categoryId: c.id })}>{t.category(c.name, c.id)}</Link> · {c.share}%</dt>
            <dd><Money value={c.amount} /></dd>
          </div>)}</dl>
        </section>
        {!!data.wallets.length && <section className="account-card">
          <h2>{t("Mengikut dompet")}</h2>
          <dl className="plan-list">{data.wallets.map(w => <div key={w.id ?? "none"}>
            <dt>{w.id ? <Link className="text-link" href={ledgerHref({ walletId: w.id, from: year + "-01-01", to: year + "-12-31" })}>{w.name}</Link> : t("Tanpa dompet")}</dt>
            <dd>+ <Money value={w.income} /> · − <Money value={w.expense} /></dd>
          </div>)}</dl>
        </section>}
      </aside>
    </div>
  </div>;
}

export async function Projects({ userId }: { userId: string }) {
  const t = await getTranslations();
  const rows = await projectReport(userId);
  return <div className="plan-stack">
    <div className="account-card plan-note">
      <div className="plan-row"><h2>{t("Projek & tag")}</h2>
        <Link className="inline-link desktop-only" href="/transactions#tambah">{t("Tambah transaksi")} <Icon name="arrow" /></Link></div>
      <p>{t("Tambah hingga lapan tag pada transaksi baharu atau sedia ada. Pisahkan dengan koma. Setiap projek merangkumi semua tarikh dan satu transaksi boleh muncul dalam beberapa projek.")}</p>
      <Link className="text-link" href="/transactions">{t("Pilih transaksi sedia ada")}</Link>
    </div>
    <div className="project-grid">{rows.map(row => {
      const fields = <><input type="hidden" name="tag" value={row.tag} /><input type="hidden" name="count" value={row.count} /></>;
      return <section key={row.tag} className="account-card plan-item">
        <div className="plan-row"><h2>#{row.tag}</h2>
          <Link className="inline-link" href={ledgerHref({ tag: row.tag })}>{t("{0} transaksi", row.count)}<Icon name="arrow" /></Link></div>
        <dl className="plan-list">
          <div><dt>{t("Pendapatan")}</dt><dd><Money value={row.income} /></dd></div>
          <div><dt>{t("Perbelanjaan")}</dt><dd><Money value={row.expense} /></dd></div>
          <div><dt>{t("Bersih")}</dt><dd><Money value={row.net} /></dd></div>
        </dl>
        <details><summary>{t("Urus tag")}</summary>
          <p>{t("Perubahan melibatkan semua transaksi bertag ini. Memadam tag mengekalkan transaksi.")}</p>
          <PlanForm operation="renameTag" label={t("Tukar nama")}>{fields}
            <label>{t("Nama baharu")}<input name="name" required maxLength={40} /></label>
          </PlanForm>
          <PlanForm operation="removeTag" label={t("Padam tag")} danger>{fields}</PlanForm>
        </details>
      </section>;
    })}</div>
    {!rows.length && <p>{t("Belum ada tag. Cuba letak nama projek seperti Percutian Langkawi pada transaksi pertama anda.")}</p>}
  </div>;
}

export async function Files({ userId, year }: { userId: string; year: string }) {
  const t = await getTranslations();
  const [categories, wallets] = await Promise.all([listCategories(userId), getWalletOptions(userId)]);
  return <div className="plan-columns">
    <section className="account-card plan-item">
      <h2>{t("Import transaksi")}</h2>
      <p>{t("CSV UTF-8, maksimum 500 transaksi dan 400 KB. Gunakan tarikh YYYY-MM-DD, jenis INCOME atau EXPENSE, amaun positif dan nama kategori asal. Lajur tags ialah pilihan.")}</p>
      <code>{header}{wallets.enabled && ",wallet"}</code>
      {wallets.enabled && <p>{t("Lajur wallet mesti sepadan dengan nama dompet anda. Biarkan kosong untuk memilih dompet semasa import.")}</p>}
      <a className="inline-link" href="/planning/export?template=1"><Icon name="down" />{t("Muat turun templat")}</a>
      <details><summary>{t("Nama kategori asal")}</summary>
        {(["INCOME", "EXPENSE"] as const).map(type => <p key={type}><b>{type}</b> · {categories.filter(c => c.transactionType === type).map(c => c.name).join(", ")}</p>)}
      </details>
      <p>{wallets.enabled
        ? t("Tarikh, jenis, amaun, keterangan dan dompet yang sama dianggap pendua. Semak sebelum sahkan.")
        : t("Tarikh, jenis, amaun dan keterangan yang sama dianggap pendua, termasuk dalam fail ini. Semak sebelum sahkan.")}</p>
      <ImportForm />
    </section>
    <aside className="account-card plan-note">
      <Icon name="book" size={36} /><h2>{t("Eksport transaksi")}</h2>
      <p>{t("Fail mengandungi amaun penuh walaupun disembunyikan pada skrin. Simpan di tempat selamat.")}</p>
      <a className="button" href="/planning/export">{t("Semua transaksi")} · CSV <Icon name="down" /></a>
      <form className="filter-form plan-year" action="/planning/export">
        <input key={year} type="number" min={2000} max={2100} required name="year" defaultValue={year} aria-label={t("Tahun")} />
        <button className="button">{t("Eksport")} <Icon name="down" /></button>
      </form>
      <p>{t("CSV meliputi transaksi, tag dan nama dompet jika diaktifkan. Import tidak memulihkan jadual bil, baki permulaan, pindahan atau tetapan.")}</p>
    </aside>
  </div>;
}
