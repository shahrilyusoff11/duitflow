import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "@/lib/i18n/server";
import { requirePageUser } from "@/lib/auth/session";
import { getWalletPage } from "@/lib/finance/wallets";
import { ledgerHref } from "@/lib/finance/ledger-links";
import { displayDate } from "@/lib/finance/dates";
import type { SearchParams } from "@/lib/finance/page-params";
import { AmountInput, PrivateAmount } from "@/components/finance/privacy";
import { formatMyr } from "@/lib/finance/money";
import { Icon } from "@/components/icon";
import { WalletMascot } from "@/components/finance/wallet-mascot";
import { WalletForm } from "./controls";
import "./wallets.css";

export async function generateMetadata() {
  return { title: (await getTranslations())("Dompet") + " — DuitFlow" };
}

export default async function WalletsPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePageUser();
  const t = await getTranslations();
  const { page: raw } = await searchParams;
  const page = typeof raw === "string" && /^[1-9]\d{0,3}$/.test(raw) ? Number(raw) : 1;
  const book = await getWalletPage(user.id, page);
  if (!book.enabled) redirect("/settings#multi-wallet");
  const kinds = { BANK: t("Bank"), EWALLET: t("E-dompet"), CASH: t("Tunai"), OTHER: t("Lain-lain") };
  const fields = (row?: typeof book.rows[number]) => <>
    <label>{t("Nama dompet")}<input name="name" maxLength={40} required defaultValue={row?.name} placeholder="Maybank, TNG…" /></label>
    <label>{t("Jenis dompet")}<select name="kind" defaultValue={row?.kind}>
      {Object.entries(kinds).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
    </select></label>
    <label>{t("Kegunaan")}<select name="purpose" defaultValue={row?.savingsOnly ? "savings":"daily"}>
      <option value="daily">{t("Belanja harian")}</option><option value="savings">{t("Simpanan sahaja")}</option>
    </select></label>
  </>;
  const note = <label>{t("Catatan (pilihan)")}<input name="note" maxLength={120} /></label>;
  const options = book.rows.map(row => <option key={row.id} value={row.id}>{row.name}</option>);
  return <div className="wallet-page">
    <header className="workspace-heading">
      <h1 className="account-title">{t("Dompet")}</h1>
      <div className="wallet-buttons">
        <Link className="inline-link" href="/settings#multi-wallet"><Icon name="settings" />{t("Tetapan")}</Link>
        <a className="button" href="#new-wallet"><Icon name="plus" />{t("Tambah dompet")}</a>
      </div>
    </header>
    <section className="wallet-total">
      <div>
        <h2>{t("Jumlah baki direkod")}</h2>
        <strong><PrivateAmount>{formatMyr(book.total)}</PrivateAmount></strong>
        <p>{t("Setakat {0} · Hanya rekod yang dikaitkan dengan dompet.", displayDate(book.today, t.locale))}</p>
      </div>
      <WalletMascot mood="planning" />
    </section>
    <div className="wallet-columns">
      <div className="wallet-stack">
        {!book.rows.length && <section className="account-card">
          <h2>{t("Mulakan dengan baki hari ini")}</h2>
          <p>{t("Cipta dompet untuk bank, e-dompet atau tunai. Dompet pertama menjadi pilihan utama. Rekod lama kekal tanpa dompet.")}</p>
        </section>}
        {book.rows.map(row => <article key={row.id + ":" + book.version} className="account-card wallet-card" aria-label={row.name}>
          <header>
            <div><small>{kinds[row.kind as keyof typeof kinds]}{row.isDefault && <> · {t("Dompet utama")}</>}</small><h2>{row.name}</h2></div>
            <strong data-negative={row.balance.startsWith("-")}><PrivateAmount>{formatMyr(row.balance)}</PrivateAmount></strong>
          </header>
          <p>{row.snapshotOn ? t("Baki semasa")+" · "+displayDate(row.snapshotOn,t.locale) : t("Baki permulaan")} · <PrivateAmount>{formatMyr(row.opening)}</PrivateAmount></p>
          <Link className="inline-link" href={ledgerHref({ walletId: row.id })}>{t("Lihat transaksi")} <Icon name="outward" size={16} /></Link>
          <details>
            <summary>{t("Semak dan laraskan baki")}</summary>
            <p>{t("Semak transaksi tertinggal dahulu. Pelarasan hanya mengubah baki dompet.")}</p>
            <WalletForm operation="adjust" id={row.id} label={t("Semak perbezaan")}>
              <label>{t("Baki sebenar (MYR)")}<AmountInput name="amount" inputMode="decimal" required maxLength={80} /></label>
              {note}
            </WalletForm>
          </details>
          <details><summary>{t("Urus dompet")}</summary>
            {!row.isDefault && <WalletForm operation="default" id={row.id} label={t("Jadikan dompet utama")} />}
            <WalletForm operation="edit" id={row.id} label={t("Simpan")}>{fields(row)}</WalletForm>
            <WalletForm operation="remove" id={row.id} label={t("Padam dompet")} danger />
          </details>
        </article>)}
        {(!!book.history.length || page > 1) && <section id="history" className="account-card wallet-history">
          <h2>{t("Pindahan dan pelarasan")}</h2>
          <p>{t("Memadam rekod membalikkan kesannya pada baki.")}</p>
          {book.history.map(m => <details key={m.id}>
            <summary>{m.from && m.to ? m.from + " → " + m.to : (m.from ?? m.to) + " · " + (m.saving?t("Simpanan"):t("Pelarasan"))} · <PrivateAmount>{!m.to ? "−" : !m.from ? "+" : ""}{formatMyr(m.amount)}</PrivateAmount></summary>
            <p>{displayDate(m.date, t.locale)} {m.note}</p>
            {m.saving ? <Link href="/planning?tab=goals#contributions">{t("Sejarah caruman")}</Link> : <WalletForm operation="reverse" id={m.id} label={t("Padam rekod")} danger />}
          </details>)}
          <div className="wallet-buttons">
            {page > 1 && <Link href={`/wallets?page=${page - 1}#history`}>{t("Sebelumnya")}</Link>}
            {book.more && <Link href={`/wallets?page=${page + 1}#history`}>{t("Seterusnya")}</Link>}
          </div>
        </section>}
      </div>
      <div className="wallet-stack">
        {book.rows.length > 1 && <section key={book.version} className="account-card wallet-transfer">
          <h2><Icon name="net" />{t("Rekod pindahan")}</h2>
          <p>{t("Catatan sahaja. Jumlah baki, pendapatan dan belanja tidak berubah.")}</p>
          <WalletForm operation="transfer" label={t("Semak pindahan")}>
            <label>{t("Dari dompet")}<select name="id" defaultValue={book.rows[0].id}>{options}</select></label>
            <label>{t("Ke dompet")}<select name="destination" defaultValue={book.rows[1].id}>{options}</select></label>
            <label>{t("Amaun (MYR)")}<AmountInput name="amount" inputMode="decimal" required maxLength={80} /></label>
            {note}
          </WalletForm>
        </section>}
        <section className="account-card" id="new-wallet" tabIndex={-1}>
          <h2><Icon name="plus" />{t("Dompet baharu")}</h2>
          <p>{t("Gunakan nama ringkas tanpa nombor akaun. Baki permulaan tidak dikira sebagai pendapatan.")}</p>
          <WalletForm operation="create" label={t("Simpan dompet")}>
            {fields()}
            <label>{t("Jenis baki")}<select name="basis">
              <option value="current">{t("Baki semasa")} · {displayDate(book.today,t.locale)}</option>
              <option value="opening">{t("Baki sebelum transaksi pertama")}</option>
            </select></label>
            <p>{t("Baki semasa merangkumi rekod sebelum hari ini. Jika gaji hari ini sudah masuk, tandakan semasa merekodnya.")}</p>
            <label>{t("Baki permulaan (MYR)")}<AmountInput name="opening" inputMode="decimal" maxLength={80} placeholder="0.00" /></label>
          </WalletForm>
        </section>
      </div>
    </div>
  </div>;
}
