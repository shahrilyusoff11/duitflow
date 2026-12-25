"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { useTranslations } from "@/components/language";
import { useWallets } from "@/components/finance/wallet-select";
import { PrivateAmount } from "@/components/finance/privacy";
import { Icon } from "@/components/icon";
import { walletAction } from "./actions";

// Server-rendered controls must wait for React to attach their handlers.
const subscribe = () => () => {};
function useWalletControlsReady() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

export function WalletSwitch() {
  const ready = useWalletControlsReady();
  const t = useTranslations();
  const { enabled, version, choices } = useWallets();
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  function toggle() {
    const form = new FormData();
    form.set("version", String(version));
    form.set("operation", "toggle");
    form.set("enabled", enabled ? "off" : "on");
    setError("");
    start(async () => {
      try { setError((await walletAction(form)).error ?? ""); }
      catch { setError(t("Sambungan terganggu. Sila cuba lagi.")); }
    });
  }
  return <section id="multi-wallet" className="account-card wallet-setting" aria-label="Multi-Wallet">
    <header className="settings-heading">
      <h2><Icon name="wallet" size={22} />Multi-Wallet</h2>
      <button type="button" role="switch" className="wallet-switch" aria-checked={enabled}
        aria-label="Multi-Wallet" disabled={!ready || busy} onClick={toggle}>
        {busy ? t("Sila tunggu…") : enabled ? "ON" : "OFF"}<span aria-hidden="true" />
      </button>
    </header>
    <p>{t("Jejak baki bank, e-dompet dan tunai secara manual. Tiada sambungan bank atau pemindahan wang sebenar.")}</p>
    <p>{t("Apabila OFF, rekod terdahulu kekal. Transaksi baharu tidak dikaitkan dengan dompet.")}</p>
    {enabled && choices.length > 0 && <p>{t("Dalam Telegram, taip /wallet untuk semak baki. Contoh catatan, Makan RM12 guna TNG.")}</p>}
    {enabled && <Link className="inline-link" href="/wallets">{choices.length ? t("Urus dompet") : t("Tambah dompet pertama")} <Icon name="arrow" /></Link>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}

type Result = Awaited<ReturnType<typeof walletAction>>;
export function WalletForm({ operation, id, label, children, danger = false }: {
  operation: "create" | "edit" | "default" | "remove" | "transfer" | "adjust" | "reverse";
  id?: string; label: string; children?: ReactNode; danger?: boolean;
}) {
  const t = useTranslations();
  const ready = useWalletControlsReady();
  const { version } = useWallets();
  const [busy, start] = useTransition();
  const [state, setState] = useState<Result>();
  const [confirm, setConfirm] = useState(false);
  return <form className="finance-form wallet-form" onChange={() => setState(undefined)} onSubmit={event => {
    event.preventDefault();
    if (busy) return;
    if (danger && !confirm) { setConfirm(true); return; }
    const form = event.currentTarget;
    const data = new FormData(form);
    data.set("operation", state?.review ? "confirm" : operation);
    if (state?.review) data.set("review", state.review);
    data.set("version", String(version));
    if (id) data.set("id", id);
    start(async () => {
      try {
        const next = await walletAction(data);
        if (next.message) {
          if (operation !== "edit") form.reset();
          setConfirm(false);
        }
        setState(next);
      } catch { setState({ error: t("Semak sambungan dan muat semula untuk mengesahkan perubahan.") }); }
    });
  }}>
    <fieldset disabled={!ready || busy}>
      {children}
      {state?.review && <div className="wallet-review" role="status">
        <strong>{state.to ? t("Pindahan") : t("Pelarasan")} · <PrivateAmount>{state.to ? "" : state.credit ? "+" : "−"}{state.amount}</PrivateAmount></strong>
        <p>{state.from} · <PrivateAmount>{state.before} → {state.after}</PrivateAmount></p>
        {state.to && <p>{state.to} · <PrivateAmount>{state.otherBefore} → {state.otherAfter}</PrivateAmount></p>}
      </div>}
      {confirm && <p>{t("Padam rekod ini secara kekal?")}</p>}
      <div className="wallet-buttons">
        <button type="submit" className={danger ? "danger" : "button"}>
          {busy ? t("Sila tunggu…") : confirm ? t("Sahkan padam") : state?.review ? t("Sahkan rekod") : label}
        </button>
        {(confirm || state?.review) && <button type="button" onClick={() => { setConfirm(false); setState(undefined); }}>{t("Batal")}</button>}
      </div>
    </fieldset>
    {state?.message && <p role="status" className="form-success">{state.message}</p>}
    {state?.error && <p role="alert" className="form-error">{state.error}</p>}
  </form>;
}
