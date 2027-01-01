"use client";

import { PaymentReview, Settlement, type Review } from "@/components/finance/bill-review";
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "@/components/language";
import { Icon } from "@/components/icon";
import { AmountInput, PrivateAmount, useAmountsHidden } from "@/components/finance/privacy";
import { SavingFields } from "@/components/finance/saving-fields";
import { WalletSelect } from "@/components/finance/wallet-select";
import { displayDate, monthRange } from "@/lib/finance/dates";
import { monthDates } from "@/lib/finance/ledger-links";
import { periodDates, type BudgetCycle } from "@/lib/finance/budget-period";
import { Decimal, formatMyr } from "@/lib/finance/money";
import type { Target } from "@/lib/finance/monthly-projection";
import { maxPaste, parseBudgetNote, summarizePlan, type MonthlyDraft, type PlanItem } from "@/lib/finance/monthly-draft";
import type { MonthlyView, monthlyMatches } from "@/lib/finance/monthly-plan";

export function Money({ value }: { value: string | null }) {
  return <PrivateAmount>{value === null ? "—" : formatMyr(value)}</PrivateAmount>;
}

export function Dialog({ title, close, children, busy = false, confirm, connect, icon = "link" }: {
  title: string; close: () => void; children: ReactNode; busy?: boolean;
  connect?: string; icon?: "link" | "sparkle";
  confirm?: { description: string; icon: "alert" | "calendar" | "book" };
}) {
  const t = useTranslations();
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-initial-focus]")?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} aria-label={title} aria-describedby={confirm?.description}
    className={confirm ? "monthly-dialog monthly-confirm" : connect ? "monthly-dialog monthly-connect" : "monthly-dialog"}
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    <header>
      {confirm && <span className="monthly-confirm-icon" data-icon={confirm.icon}><Icon name={confirm.icon} size={21} /></span>}
      {connect ? <div className="monthly-connect-title">
        <span><Icon name={icon} size={23} /></span><div><h2>{title}</h2><p>{connect}</p></div>
      </div> : <h2>{title}</h2>}
      <button type="button" disabled={busy} aria-label={t("Tutup")} onClick={close}><Icon name="close" /></button>
    </header>
    {children}
  </dialog>;
}

export type Confirmation = {
  kind: "leave" | "remove" | "duplicate";
  title: string; description: string; action: string; accept: () => void;
  saveFirst?: () => void;
};

export function ConfirmDialog({ prompt, close }: { prompt: Confirmation; close: () => void }) {
  const t = useTranslations();
  const id = useId();
  const leave = prompt.kind === "leave";
  const icon = leave ? "calendar" : prompt.kind === "duplicate" ? "book" : "alert";
  return <Dialog title={prompt.title} close={close} confirm={{ description: id, icon }}>
    <p id={id}>{prompt.description}</p>
    <div className="monthly-confirm-actions">
      {prompt.saveFirst && <button type="button" className="button" onClick={() => {
        close(); prompt.saveFirst?.();
      }}>{t("Simpan dan teruskan")}<Icon name="arrow" size={17} /></button>}
      <button type="button" data-initial-focus className="quiet-button" onClick={close}>
        {leave ? t("Teruskan menyunting") : t("Batal")}
      </button>
      <button type="button" className={prompt.kind === "duplicate" ? "button" : "monthly-discard"}
        onClick={() => { close(); prompt.accept(); }}>{prompt.action}</button>
    </div>
  </Dialog>;
}

export function PasteDialog({ month, close, apply, hasEntries, initial, busy, error }: {
  month: string; close: () => void; hasEntries: boolean; initial: string;
  busy: boolean; error: string;
  apply: (draft: MonthlyDraft, target: string, raw: string) => void;
}) {
  const t = useTranslations();
  const hidden = useAmountsHidden();
  const [text, setText] = useState(initial);
  const [note, setNote] = useState(() => initial ? parseBudgetNote(initial) : null);
  const valid = note && !note.tooLarge && !note.errors.length && note.draft.groups.length > 0;
  const target = note?.month ?? month;
  const label = (period: string) => t.month.format(monthRange(period).start);
  return <Dialog title={t("Tampal dari Notes")} close={close} busy={busy}>
    {hidden ? <p>{t("Tunjukkan amaun untuk menyemak nota.")}</p> : <fieldset disabled={busy}>
      <p>{t("Satu item setiap baris. Tajuk kumpulan dan emoji dikekalkan. Jumlah dikira semula.")}</p>
      <textarea rows={7} aria-label={t("Nota bajet")} value={text} autoFocus spellCheck={false}
        placeholder={t("Gaji bersih RM 3,000\n\n🏠 Rumah\nSewa RM 850\nAir RM 30\n\n💰 Simpanan\nTabung RM 250")}
        onChange={e => { setText(e.target.value); setNote(null); }} />
      {note && !valid && <p role="alert">{note.tooLarge ? t("Had nota ialah 24,000 aksara, 40 kumpulan dan 200 item.")
        : note.errors.length ? t("Semak nama dan amaun pada baris {0}.", note.errors.slice(0, 12).join(", "))
          : t("Masukkan sekurang-kurangnya satu item bersama amaun.")}</p>}
      {valid && note && <div className="monthly-preview">
        <h3>{label(target)}</h3>
        {note.draft.salary && <div><b>{t("Gaji bersih")}</b><Money value={note.draft.salary} /></div>}
        {note.draft.groups.map((g, i) => <section key={i}>{!g.ungrouped && <b>{g.name}</b>}
          {g.items.map(item => <div key={item.id}><span>{item.paid && "✓ "}{item.name}</span><Money value={item.amount} /></div>)}
        </section>)}
        <div><b>{t("Jumlah diperuntukkan")}</b><Money value={summarizePlan(note.draft).total} /></div>
      </div>}
      {valid && note && target === month && hasEntries && <p>{t("Item ditambah ke draf. Gaji dalam nota akan menggantikan gaji draf.")}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="plan-buttons">
        {!valid || !note ? <button className="button" type="button" disabled={!text.trim() || text.length > maxPaste && !!note}
          onClick={() => setNote(parseBudgetNote(text))}>{t("Semak nota")}</button> : <>
          <button type="button" className="button" onClick={() => apply(note.draft, target, text)}>
            {target !== month ? t("Buka {0} untuk semakan", label(target)) : t("Guna dalam draf")}</button>
          {target !== month && <button className="quiet-button" onClick={() => apply(note.draft, month, text)}>
            {t("Guna untuk {0}", label(month))}</button>}
        </>}
        <button type="button" className="quiet-button" onClick={close}>{t("Batal")}</button>
      </div>
    </fieldset>}
  </Dialog>;
}

export type Payment = { item: PlanItem; categoryId: string | null; matches: Awaited<ReturnType<typeof monthlyMatches>>;
  source?: Target; left?: string; match?: Review["match"] };
export function PaymentDialog({ data, today, payment, close, submit, busy, error, cycle }: {
  cycle?: BudgetCycle;
  data: { month: string; categories: { id: string; name: string }[]; receipts: MonthlyView["receipts"] };
  today: string; payment: Payment; close: () => void;
  submit: (fields: object) => void; busy: boolean; error: string;
}) {
  const t = useTranslations();
  const { item, matches, categoryId } = payment;
  const [choice, setChoice] = useState(matches.length ? "" : "new");
  const receipt = data.receipts.find(r => r.itemId === item.id);
  const { from, to } = cycle ? periodDates(cycle) : monthDates(data.month);
  const latest = today < to ? today : to;
  const source = payment.source;
  if (source) {
    const left = payment.left ?? item.amount;
    const amount = source.kind === "bill" && source.expected ? source.outstanding ?? source.expected : Decimal.min(left, source.available ?? left).toFixed(2);
    const title = source.kind === "goal" ? t("Tambah simpanan") : source.kind === "debt" ? t("Bayar hutang") : t("Bayar bil");
    return <Dialog title={title} close={close} busy={busy}>
      <p><strong>{source.name} · <Money value={source.kind === "bill" ? item.amount : left} /></strong></p>
      {source.kind === "bill" && <p>{t("Bulan komitmen")} · {data.month} · {t("Baki bil")} <Money value={amount} /></p>}
      <form method="post" className="finance-form" onSubmit={e => {
        e.preventDefault();
        submit({ operation: "source", sourceVersion: source.version, ...Object.fromEntries(new FormData(e.currentTarget)) });
      }}>
        <fieldset disabled={busy}>
          <label>{t("Amaun (MYR)")}<AmountInput inputMode="decimal" name="amount" required maxLength={80} defaultValue={amount} /></label>
          {source.kind === "bill" && <Settlement variable={source.variable} expected={source.expected!} outstanding={amount} />}
          <label>{t("Tarikh")}<input type="date" name="occurredOn" required min={source.kind === "bill" ? "2000-01-01" : from}
            max={source.kind === "bill" ? today : latest} defaultValue={source.kind === "bill" ? today : latest} /></label>
          <PaymentReview match={payment.match} />
          {source.kind === "goal" ? <SavingFields initial={source.wallet}/> : <WalletSelect initial={source.wallet} />}
          <p>{source.kind === "goal" ? t("Caruman ini menambah baki tabung tanpa transaksi belanja.")
            : source.kind === "debt" ? t("Bayaran ini mengurangkan hutang dan direkod sekali dalam dompet yang dipilih.")
            : t("Semak amaun dan tarikh bayaran sebenar. Pengesahan ini menambah satu perbelanjaan dan mengemas kini jadual bil.")}</p>
          <button type="submit" className="button">{t("Sahkan")}</button>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
    </Dialog>;
  }
  return <Dialog title={t("Rekod bayaran")} close={close} busy={busy}>
    <p><strong>{item.name} · <Money value={item.amount} /></strong></p>
    {receipt ? <>
      <p>{t("Putuskan pautan untuk mengosongkan tanda bayaran. Transaksi asal kekal dalam rekod.")}</p>
      <button type="button" className="quiet-button" disabled={busy} onClick={() => submit({ operation: "unlink" })}>{t("Putuskan pautan")}</button>
    </> : <form method="post" className="finance-form" onSubmit={e => {
      e.preventDefault();
      const fields = new FormData(e.currentTarget);
      const existing = matches.find(row => row.id === choice);
      if (existing) submit({ operation: "link", transactionId: existing.id, updatedAt: existing.updatedAt });
      else if (choice === "new") submit({ operation: "create", ...Object.fromEntries(fields) });
    }}>
      <fieldset disabled={busy}>
        {matches.length > 0 && <label>{t("Transaksi dengan amaun sama")}
          <select value={choice} required onChange={e => setChoice(e.target.value)}>
            <option value="" disabled>{t("Pilih transaksi atau rekod baharu")}</option>
            {matches.map(row => <option value={row.id} key={row.id}>{displayDate(row.date, t.locale)} · {row.description}</option>)}
            <option value="new">{t("Rekod perbelanjaan baharu")}</option>
          </select>
        </label>}
        {choice === "new" && <>
          <label>{t("Kategori")}<select name="categoryId" required defaultValue={categoryId ?? ""}>
            <option value="" disabled>{t("Pilih kategori")}</option>
            {data.categories.map(c => <option key={c.id} value={c.id}>{t.category(c.name, c.id)}</option>)}
          </select></label>
          <label>{t("Tarikh bayaran")}<input type="date" name="occurredOn" required min={from} max={latest} defaultValue={latest} /></label>
          <WalletSelect />
          <p>{t("Pengesahan ini menambah satu perbelanjaan. Jika bil sudah direkod, pautkan transaksi sedia ada.")}</p>
        </>}
        <button type="submit" disabled={!choice} className="button">{choice === "new" ? t("Rekod perbelanjaan baharu") : t("Pautkan transaksi")}</button>
      </fieldset>
    </form>}
    {error && <p role="alert">{error}</p>}
  </Dialog>;
}
