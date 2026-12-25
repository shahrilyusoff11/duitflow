"use client";

import { useTranslations } from "@/components/language";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { loadQuickEntry, mutateFinance } from "@/app/(protected)/actions";
import { Icon } from "@/components/icon";
import { EntryFields } from "./entry-fields";
import { useFormReady } from "./use-form-ready";
import { PrivacyToggle } from "./privacy";
import type { Categories } from "./views";
import { WalletMascot } from "./wallet-mascot";
import { displayDate } from "@/lib/finance/dates";
import "./quick-transaction.css";

export function QuickTransaction({ period, categories, initialDate }: { period?: string; categories?: Categories; initialDate?: string }) {
  const t = useTranslations();
  const pathname = usePathname();
  const ready = useFormReady();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [loading, startLoading] = useTransition();
  const [options, setOptions] = useState<Awaited<ReturnType<typeof loadQuickEntry>>>();
  const choices = categories ?? options?.categories;
  const date = initialDate ?? options?.initialDate;
  const floating = !categories;
  const [pending, startSaving] = useTransition();
  const [error, setError] = useState("");
  const [savedDate, setSavedDate] = useState("");
  const dashboardMonth = period ?? (pathname === "/dashboard" ? date?.slice(0, 7) : undefined);
  const otherMonth = savedDate && (!dashboardMonth || !savedDate.startsWith(dashboardMonth));

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  useEffect(() => {
    if (open && !loading) dialog.current?.querySelector<HTMLInputElement>('input[name="amount"]')?.focus();
  }, [open, loading]);

  useEffect(() => {
    if (!savedDate || (dashboardMonth && otherMonth)) return;
    const timeout = setTimeout(() => setSavedDate(""), otherMonth ? 9000 : 5000);
    return () => clearTimeout(timeout);
  }, [savedDate, otherMonth, dashboardMonth]);

  function openEntry() {
    setError("");
    setSavedDate("");
    setOpen(true);
    if (!floating) return;
    setOptions(undefined);
    startLoading(async () => {
      const month = ["/dashboard", "/budgets"].includes(pathname)
        ? new URLSearchParams(location.search).get("month") ?? undefined : undefined;
      try { setOptions(await loadQuickEntry(month)); }
      catch { setError(t("Sambungan terganggu. Sila cuba lagi.")); }
    });
  }

  return <>
    <button className={floating ? "button nav-add" : "button desktop-only"} type="button" aria-haspopup="dialog" disabled={!ready} onClick={openEntry}>
      <Icon name="plus" size={floating ? 26 : 18} />
      {floating ? <>
        <span className="desktop-only">{t("Catat pantas")}</span>
        <span className="mobile-only sr-only">{t("Tambah transaksi")}</span>
      </> : t("Tambah transaksi")}
    </button>
    {open && <dialog className="quick-entry" ref={dialog} aria-labelledby="quick-heading"
      onCancel={(event) => { if (pending) event.preventDefault(); }}
      onClose={() => setOpen(false)}>
      <header>
        <h2 id="quick-heading">{t("Tambah transaksi")}</h2>
        <PrivacyToggle />
        <button type="button" aria-label={t("Tutup")} disabled={pending} onClick={() => dialog.current?.close()}>
          <Icon name="close" size={21} />
        </button>
      </header>
      {loading ? <p role="status">{t("Memuatkan rekod anda…")}</p> : !choices?.length || !date ?
        error ? <p role="alert">{error}</p> : <Link className="inline-link" href="/categories" onClick={() => dialog.current?.close()}>{t("Tambah kategori dahulu")}</Link> :
      <form method="post" className="finance-form" aria-busy={pending} onSubmit={(event) => {
        event.preventDefault();
        if (pending || event.currentTarget.querySelector('.phrase-entry[data-open="true"]')) return;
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
          <EntryFields quick categories={choices} initialDate={date} />
          {error && <p className="form-error" role="alert">{error}</p>}
          <footer>
            <button type="button" className="quiet-button" onClick={() => dialog.current?.close()}>{t("Batal")}</button>
            <button className="button" type="submit">{pending ? t("Menyimpan…") : t("Simpan transaksi")}</button>
          </footer>
        </fieldset>
      </form>}
    </dialog>}
    {savedDate && <div className="entry-receipt" role="status">
      <WalletMascot mood="saved" />
      <div>{t("Transaksi disimpan untuk")} <time dateTime={savedDate}>{displayDate(savedDate, t.locale)}</time>.
        {otherMonth && <Link href={`/dashboard?month=${savedDate.slice(0, 7)}`} onClick={() => setSavedDate("")}>{t("Lihat bulan tersebut")}</Link>}
      </div>
      <button aria-label={t("Tutup pemberitahuan")} onClick={() => setSavedDate("")}><Icon name="close" /></button>
    </div>}
  </>;
}
