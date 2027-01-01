"use client";

import { WalletSelect } from "@/components/finance/wallet-select";
import { useFormReady } from "@/components/finance/use-form-ready";
import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "@/components/language";
import { AmountInput, PrivateAmount } from "@/components/finance/privacy";
import { Icon } from "@/components/icon";
import { csvAction, planAction } from "./actions";

type PlanResult = Awaited<ReturnType<typeof planAction>>;
export function PlanForm({ operation, id, version, label, danger, children }: {
  operation: string; id?: string; version?: number; label: string; danger?: boolean; children?: ReactNode;
}) {
  const t = useTranslations();
  const [busy, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const [state, setState] = useState<PlanResult>();
  const ready = useFormReady();
  const [telegramGoal, setTelegramGoal] = useState(false);
  const splitting = operation === "split";
  const preview = splitting && !state?.shares;
  return <form method="post" className="finance-form plan-form" aria-busy={busy} onReset={() => setTelegramGoal(false)}
    onChange={event => {
      setState(undefined);
      setConfirm(false);
      if (event.target instanceof HTMLSelectElement && event.target.name === "source") setTelegramGoal(event.target.value === "telegram");
    }}
    onSubmit={event => {
      event.preventDefault();
      if (!ready || busy) return;
      if (danger && !confirm) { setConfirm(true); return; }
      const form = event.currentTarget;
      const data = new FormData(form);
      data.set("operation", preview ? "previewSplit" : operation);
      if (state?.splitId) data.set("splitId", state.splitId);
      if (id) data.set("id", id);
      if (version !== undefined) data.set("version", String(version));
      start(async () => {
        try {
          const next = await planAction(data);
          if (next.message) {
            if (["newSaving","addGoal", "addDebt", "pay", "deposit", "split"].includes(operation)) form.reset();
            setConfirm(false);
          }
          setState(next);
        } catch { setState({ error: t("Semak sambungan dan muat semula untuk mengesahkan perubahan.") }); }
      });
    }}>
    <fieldset disabled={!ready || busy}>
      {children}
      {operation === "addGoal" && !telegramGoal && <WalletSelect optional label={t("Dompet untuk tabung web (rujukan sahaja)")} />}
      {state?.shares && <div className="share-preview" role="status">
        <h3>{t("Bahagian setiap orang")}</h3>
        <div><b>{t("Bahagian saya")}</b><PrivateAmount>{state.shares.own}</PrivateAmount></div>
        {state.shares.others.map(item => <div key={item.person}><span>{item.person}</span><PrivateAmount>{item.amount}</PrivateAmount></div>)}
      </div>}
      {confirm && <p>{t("Padam rekod ini secara kekal?")} <button type="button" onClick={() => setConfirm(false)}>{t("Batal")}</button></p>}
      <button className={danger ? "danger" : "button"}>{busy ? t("Sila tunggu…") : confirm ? t("Sahkan padam") : preview ? t("Semak pecahan") : label}</button>
    </fieldset>
    {state?.error && <p role="alert" className="form-error">{state.error}</p>}
    {state?.message && <p role="status" className="form-success">{state.message}
      {splitting && <> <Link className="text-link" href="/planning?tab=debts">{t("Lihat hutang")}</Link></>}
    </p>}
  </form>;
}

export function Allocations({ initial }: { initial: { name: string; amount: string; walletId: string | null }[] }) {
  const t = useTranslations();
  const [rows, setRows] = useState(initial.length ? initial.map((_, i) => i) : [0]);
  const [next, setNext] = useState(initial.length + 1);
  return <div className="allocations">
    {rows.map(i => <div className="allocation-row" key={i}>
      <input type="hidden" name="originalLabel" value={initial[i]?.name ?? ""} />
      <label className="allocation-name">{t("Peruntukan")}<input defaultValue={initial[i]?.name} name="label" placeholder={t("Contoh, minyak")} maxLength={60} /></label>
      <label className="allocation-amount">{t("Amaun (MYR)")}<AmountInput defaultValue={initial[i]?.amount} name="reserve" inputMode="decimal" maxLength={80} /></label>
      <WalletSelect field="allocationWallet" optional initial={initial[i]?.walletId} />
      <button type="button" aria-label={t("Buang peruntukan")} onClick={() => setRows(rows.filter(v => v !== i))}><Icon name="close" /></button>
    </div>)}
    {rows.length < 20 && <button type="button" onClick={() => { setRows([...rows, next]); setNext(next + 1); }}>+ {t("Tambah peruntukan")}</button>}
  </div>;
}

export function ImportForm() {
  const t = useTranslations();
  const ready = useFormReady();
  const [busy, start] = useTransition();
  const [state, setState] = useState<Awaited<ReturnType<typeof csvAction>>>();
  const review = state?.result;
  return <form method="post" className="finance-form" aria-busy={busy} onChange={() => setState(undefined)} onSubmit={event => {
    event.preventDefault();
    if (!ready || busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    if (review) data.set("digest", review.digest);
    start(async () => {
      try {
        const response = await csvAction(data);
        if (response.message) form.reset();
        setState(response);
      } catch { setState({ error: t("Semak sambungan dan muat semula untuk mengesahkan perubahan.") }); }
    });
  }}>
    <fieldset disabled={!ready || busy}>
      <label>{t("Fail CSV")}<input required type="file" name="file" accept=".csv,text/csv" onChange={event => {
        setState(undefined);
        event.target.setCustomValidity((event.target.files?.[0]?.size ?? 0) > 400_000 ? t("Fail melebihi 400 KB.") : "");
      }} /></label>
      <WalletSelect optional label={t("Dompet jika tiada nama dalam CSV")} />
      {review && <>
        <strong role="status">{t("{0} baharu · {1} pendua dilangkau", review.count, review.preview.length - review.count)}</strong>
        <div className="import-preview" tabIndex={0}>{review.preview.map((row, i) => <div key={i} data-skipped={row.duplicate}>
          <b>{i + 2}. {row.description}</b> <PrivateAmount>{row.amount}</PrivateAmount>
          <p>{row.duplicate && t("Pendua")} {row.occurredOn} · {row.type === "EXPENSE" ? t("Perbelanjaan") : t("Pendapatan")} · {row.category} {row.wallet && " · " + row.wallet} {row.tags?.map(tag => " #" + tag)}</p>
        </div>)}</div>
      </>}
      <div className="plan-buttons">
        {(!review || review.count > 0) && <button className="button">{busy ? t("Sila tunggu…") : review ? t("Sahkan import") : t("Semak fail")}</button>}
        {review && <button type="reset" onClick={() => setState(undefined)}>{t("Batal")}</button>}
      </div>
    </fieldset>
    {state?.error && <p role="alert" className="form-error">{state.error}</p>}
    {state?.message && <p role="status" className="form-success">{state.message} <Link href="/transactions" className="text-link">{t("Transaksi")}</Link></p>}
  </form>;
}
