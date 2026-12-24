"use client";

import { useTranslations } from "@/components/language";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { mutateFinance } from "@/app/(protected)/actions";
import { Icon } from "@/components/icon";
import { WalletMascot } from "./wallet-mascot";
import { displayDate } from "@/lib/finance/dates";
import "./quick-transaction.css";

export function QuickTransaction({ period, children }: { period: string; children: ReactNode }) {
  const t = useTranslations();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [pending, startSaving] = useTransition();
  const [error, setError] = useState("");
  const [savedDate, setSavedDate] = useState("");
  const otherMonth = savedDate && !savedDate.startsWith(period);

  useEffect(() => {
    if (open) {
      dialog.current?.showModal();
      dialog.current?.querySelector<HTMLInputElement>('input[name="amount"]')?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!savedDate || otherMonth) return;
    const timeout = setTimeout(() => setSavedDate(""), 5000);
    return () => clearTimeout(timeout);
  }, [savedDate, otherMonth]);

  return <>
    <button className="button" type="button" aria-haspopup="dialog" onClick={() => {
      setError("");
      setSavedDate("");
      setOpen(true);
    }}><Icon name="plus" size={18} />{t("Tambah transaksi")}</button>
    {open && <dialog className="quick-entry" ref={dialog} aria-labelledby="quick-heading"
      onCancel={(event) => { if (pending) event.preventDefault(); }}
      onClose={() => setOpen(false)}>
      <header>
        <h2 id="quick-heading">{t("Tambah transaksi")}</h2>
        <button type="button" aria-label={t("Tutup")} disabled={pending} onClick={() => dialog.current?.close()}>
          <Icon name="close" size={21} />
        </button>
      </header>
      <form className="finance-form" aria-busy={pending} onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        const form = new FormData(event.currentTarget);
        setError("");
        startSaving(async () => {
          const result = await mutateFinance({ message: "", ok: false }, form).catch(() => ({
            ok: false,
            message: t("Simpanan belum dapat disahkan. Semak senarai transaksi sebelum mencuba lagi."),
          }));
          if (!result.ok) {
            setError(result.message);
            return;
          }
          setSavedDate(String(form.get("occurredOn")));
          dialog.current?.close();
        });
      }}>
        <input type="hidden" name="operation" value="createTransaction" />
        <fieldset disabled={pending}>
          {children}
          {error && <p className="form-error" role="alert">{error}</p>}
          <footer>
            <button type="button" className="quiet-button" onClick={() => dialog.current?.close()}>{t("Batal")}</button>
            <button className="button" type="submit">{pending ? t("Menyimpan…") : t("Simpan transaksi")}</button>
          </footer>
        </fieldset>
      </form>
    </dialog>}
    {savedDate && <div className="entry-receipt" role="status">
      <WalletMascot mood="saved" />
      <div>{t("Transaksi disimpan untuk")} <time dateTime={savedDate}>{displayDate(savedDate, t.locale)}</time>.
        {otherMonth && <Link href={`/dashboard?month=${savedDate.slice(0, 7)}`}>{t("Lihat bulan tersebut")}</Link>}
      </div>
      <button aria-label={t("Tutup pemberitahuan")} onClick={() => setSavedDate("")}><Icon name="close" /></button>
    </div>}
  </>;
}
