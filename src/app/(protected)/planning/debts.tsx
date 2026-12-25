import { WalletSelect, WalletName } from "@/components/finance/wallet-select";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { WalletMascot } from "@/components/finance/wallet-mascot";
import { getTranslations } from "@/lib/i18n/server";
import { getDebts, reminderConnection } from "@/lib/finance/planning";
import { displayDate, todayInMalaysia } from "@/lib/finance/dates";
import { listCategories } from "@/lib/finance/dal";
import { PlanForm } from "./forms";
import { Amount, Figures, Money } from "./common";

type Book = Awaited<ReturnType<typeof getDebts>>;
type Debt = Book["debts"][number];

async function DebtFields({ row, connection, split = false }: { row?: Debt; connection?: string; split?: boolean }) {
  const t = await getTranslations();
  const today = todayInMalaysia();
  return <>
    {!split && <>
      <label>{t("Jenis hutang")}
        <select name="direction" defaultValue={row && !row.receivable ? "out" : "in"}>
          <option value="in">{t("Orang berhutang dengan saya")}</option>
          <option value="out">{t("Saya berhutang")}</option>
        </select>
      </label>
      <label>{t("Nama")}<input name="person" defaultValue={row?.person} maxLength={60} required /></label>
    </>}
    <WalletSelect initial={row?.walletId} optional={!!row} />
    <Amount label={split ? t("Jumlah bil (MYR)") : t("Amaun asal (MYR)")} initial={row?.amount} />
    <label>{split ? t("Nama bil") : t("Catatan (pilihan)")}
      <input name="note" defaultValue={row?.note} maxLength={120} required={split} />
    </label>
    {split && <label>{t("Nama rakan, pisahkan dengan koma")}<input name="guests" required maxLength={1300} placeholder="Ali, Mei, Ravi" /></label>}
    <div className="plan-pair">
      <label>{t("Tarikh")}<input type="date" name="openedOn" defaultValue={row?.openedOn ?? today} required max={today} min="2000-01-01" /></label>
      <label>{t("Tarikh akhir")}<input type="date" name="dueOn" defaultValue={row?.dueOn} max="2100-12-31" min="2000-01-01" /></label>
    </div>
    {connection ? <>
      <input type="hidden" name="connection" value={connection} />
      <label className="consent-label"><input type="checkbox" name="reminder" defaultChecked={row?.reminder} />
        {t("Ingatkan saya di Telegram pada tarikh akhir.")}</label>
    </> : <Link className="text-link" href="/settings">{t("Sambung Telegram untuk peringatan")}</Link>}
  </>;
}

async function DebtCard({ row, connection }: { row: Debt; connection?: string }) {
  const t = await getTranslations();
  const today = todayInMalaysia();
  const settled = row.remaining === "0.00";
  const expired = !settled && row.dueOn && row.dueOn < today;
  const revision = { id: row.id, version: row.version };
  return <article className="account-card plan-item">
    <div className="plan-row">
      <div>
        <small>{row.receivable ? t("Akan diterima") : t("Perlu dibayar")} · {displayDate(row.openedOn, t.locale)}</small>
        <h3>{row.person}</h3>
      </div>
      <strong className="plan-balance">{settled ? t("Selesai") : <Money value={row.remaining} />}</strong>
    </div>
    {row.note && <p>{row.note}</p>}
    <p>{t("Amaun asal")} <Money value={row.amount} /><WalletName id={row.walletId} />{row.dueOn && <> · <b className={expired ? "plan-late" : ""}>
      {expired ? t("Tertunggak") : t("Tarikh akhir")} {displayDate(row.dueOn, t.locale)}</b></>}{row.reminder && !settled && " · Telegram"}</p>
    {!settled && <details><summary>{t("Rekod bayaran")}</summary>
      <PlanForm {...revision} operation="pay" label={t("Simpan bayaran")}>
        <div className="plan-pair">
          <WalletSelect initial={row.walletId} />
          <Amount label={t("Amaun (MYR)")} initial={row.remaining} />
          <label>{t("Tarikh bayaran")}<input type="date" name="paidOn" defaultValue={today} min={row.openedOn} max={today} required /></label>
        </div>
      </PlanForm>
    </details>}
    {row.payments.length > 0 && <details><summary>{t("Sejarah bayaran")} ({row.payments.length})</summary>
      {row.payments.map(p => <div className="plan-row" key={p.id}>
        <span>{displayDate(p.date, t.locale)} · <Money value={p.amount} /><WalletName id={p.walletId} /></span>
        <PlanForm {...revision} operation="removePayment" label={t("Padam bayaran")} danger><input type="hidden" name="paymentId" value={p.id} /></PlanForm>
      </div>)}
    </details>}
    <details><summary>{t("Ubah hutang")}</summary>
      <PlanForm {...revision} operation="editDebt" label={t("Simpan")}><DebtFields row={row} connection={connection} /></PlanForm>
      <PlanForm {...revision} operation="deleteDebt" label={t("Padam hutang dan sejarah")} danger />
    </details>
  </article>;
}

export async function DebtBook({ userId }: { userId: string }) {
  const t = await getTranslations();
  const book = await getDebts(userId);
  const open = book.debts.filter(row => row.remaining !== "0.00");
  const settled = book.debts.filter(row => row.remaining === "0.00");
  const card = (row: Debt) => <DebtCard key={row.id + ":" + row.version} row={row} connection={book.connection} />;
  return <>
    <Figures items={[[t("Akan diterima"), book.incoming], [t("Perlu dibayar"), book.outgoing]]} />
    <div className="plan-columns">
      <div className="plan-stack">
        <div className="plan-row"><h2>{t("Hutang & piutang")}</h2><a className="inline-link" href="#new-debt"><Icon name="plus" />{t("Tambah hutang")}</a></div>
        {open.map(card)}
        {!open.length && <div className="account-card plan-empty">
          <WalletMascot mood="planning" />
          <h3>{t("Tiada hutang tertunggak")}</h3>
          <p>{t("Catat pinjaman atau pecah bil yang anda dah bayar bersama rakan.")}</p>
          <Link className="inline-link" href="/planning?tab=split">{t("Pecah bil")} <Icon name="arrow" /></Link>
        </div>}
        {!!settled.length && <details className="plan-stack"><summary>{t("Selesai")} ({settled.length})</summary>{settled.map(card)}</details>}
      </div>
      <section className="account-card" id="new-debt">
        <h2>{t("Hutang baharu")}</h2>
        <p>{t("Pinjaman dan bayaran balik tidak mengubah pendapatan atau belanja.")}</p>
        <PlanForm operation="addDebt" label={t("Simpan hutang")}><DebtFields connection={book.connection} /></PlanForm>
      </section>
    </div>
  </>;
}

export async function SplitBill({ userId }: { userId: string }) {
  const t = await getTranslations();
  const [link, categories] = await Promise.all([reminderConnection(userId), listCategories(userId)]);
  return <div className="plan-columns">
    <section className="account-card">
      <h2>{t("Pecah bil")}</h2>
      <p>{t("Anda dah bayar bil penuh. Masukkan sehingga 20 nama rakan tanpa nama sendiri.")}</p>
      <PlanForm operation="split" label={t("Sahkan pecahan")}>
        <DebtFields split connection={link?.id} />
        <label>{t("Rekod bahagian saya sebagai belanja")}
          <select name="categoryId" defaultValue="">
            <option value="">{t("Jangan tambah transaksi")}</option>
            {categories.filter(c => c.transactionType === "EXPENSE").map(c => <option key={c.id} value={c.id}>{t.category(c.name, c.id)}</option>)}
          </select>
        </label>
      </PlanForm>
    </section>
    <aside className="account-card plan-note"><Icon name="pie" size={42} /><h2>{t("Cara pengiraan")}</h2>
      <p>{t("Bil dibahagi sama rata. Lebihan sen diagih satu demi satu, bermula dengan anda dan mengikut turutan nama.")}</p>
      <p>{t("Bahagian rakan menjadi piutang berasingan. Jika bil penuh sudah direkod, ubah transaksi asal kepada bahagian anda dan jangan tambah transaksi baharu di sini.")}</p>
      <Link className="inline-link" href="/planning?tab=debts">{t("Lihat hutang")} <Icon name="arrow" /></Link>
    </aside>
  </div>;
}
