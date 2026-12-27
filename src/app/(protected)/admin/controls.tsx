"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useTranslations } from "@/components/language";
import type { AdminChange } from "@/lib/admin/dal";
import { applyAdminChange, inspectWebhook } from "./actions";

export function Control({ label, detail, change, selected }: { label: string; detail: string; change: AdminChange; selected?: boolean }) {
  const t = useTranslations();
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string }>();
  const toggle = "enabled" in change;
  const heading = change.operation === "AI" ? t("Tukar mod AI kepada {0}?", label)
    : toggle ? change.enabled ? t("Hidupkan {0}?", label) : t("Matikan {0}?", label) : label + "?";
  function save() {
    start(async () => {
      try { setFeedback(await applyAdminChange(change)); }
      catch { setFeedback({ ok: false, message: t("Sambungan terganggu. Sila cuba lagi.") }); }
      dialog.current?.close();
    });
  }
  const open = () => { setFeedback(undefined); dialog.current?.showModal(); };
  return <div className="admin-control">
    {toggle ? <button type="button" className="admin-switch" role="switch" aria-checked={!change.enabled}
      aria-label={label} disabled={pending} onClick={open}>
      <span>{change.enabled ? t("Dimatikan") : t("Dihidupkan")}</span><i />
    </button> : <button type="button" className="admin-button" onClick={open} disabled={pending || selected} aria-pressed={selected}
      data-danger={change.operation === "SUSPEND"} aria-haspopup="dialog">{label}</button>}
    <dialog className="admin-dialog" ref={dialog} aria-labelledby={title} onCancel={event => { if (pending) event.preventDefault(); }}>
      <h3 id={title}>{heading}</h3>
      <p>{detail}</p>
      <div className="admin-buttons">
        <button type="button" className="admin-button" onClick={() => dialog.current?.close()} disabled={pending}>{t("Batal")}</button>
        <button type="button" className="button button-dark" disabled={pending} onClick={save}>{pending ? t("Menyimpan…") : t("Sahkan")}</button>
      </div>
    </dialog>
    {feedback && <small role={feedback.ok ? "status" : "alert"} className={feedback.ok ? "admin-ok" : "admin-error"}>{feedback.message}</small>}
  </div>;
}

export function Announcement({ current, version }: { current: string; version: number }) {
  const t = useTranslations();
  const [text, setText] = useState(current);
  return <section className="account-card admin-announcement">
    <h2>{t("Pengumuman")}</h2>
    <label htmlFor="notice">{t("Dipaparkan kepada semua pengguna yang log masuk.")}</label>
    <textarea id="notice" rows={3} maxLength={400} value={text} onChange={event => setText(event.target.value)} />
    <div className="admin-buttons">
      <span>{text.length}/400</span>
      {current && <Control label={t("Tarik balik")} detail={current} change={{ operation: "ANNOUNCEMENT", version, text: "" }} />}
      {text.trim() && text.trim() !== current && <Control label={t("Siarkan")} detail={text.trim()} change={{ operation: "ANNOUNCEMENT", version, text }} />}
    </div>
  </section>;
}

export function CheckWebhook() {
  const t = useTranslations();
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  return <div className="admin-check">
    <button className="admin-button" disabled={pending} type="button" onClick={() => start(async () => {
      try { setMessage(await inspectWebhook()); }
      catch { setMessage(t("Semakan webhook gagal.")); }
    })}>{pending ? t("Menyemak…") : t("Semak webhook")}</button>
    {message && <p role="status">{message}</p>}
  </div>;
}
