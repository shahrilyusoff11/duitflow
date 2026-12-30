"use client";

import { useTranslations } from "@/components/language";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { PaymentReview, type Review } from "./bill-review";
import { mutateFinance, refreshEntryDay } from "@/app/(protected)/actions";
import { Icon } from "@/components/icon";
import { EntryFields } from "./entry-fields";
import type { Categories } from "./views";
import { useFormReady } from "./use-form-ready";
import { PrivacyToggle } from "./privacy";
import { WalletMascot } from "./wallet-mascot";
import { displayDate, todayInMalaysia } from "@/lib/finance/dates";
import "./quick-transaction.css";

function entryDate(today: string, period: string | null) {
  if (!period || today.startsWith(period) || !/^(?:20\d{2}|2100)-(?:0[1-9]|1[0-2])$/.test(period)) return today;
  return `${period}-01`;
}

export function QuickTransaction({ categories, today, period, floating = false, preset, initialDate }: {
  initialDate?: string;
  categories: Categories; today: string; period: string | null; floating?: boolean;
  preset?: { categoryId: string; description: string; onSaved: (date: string) => void };
}) {
  const t = useTranslations();
  const pathname = usePathname();
  const ready = useFormReady();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [checkingDay, startDayCheck] = useTransition();
  const checkedDay = useRef<{ client: string; server: string } | null>(null);
  const [pending, startSaving] = useTransition();
  const [review, setReview] = useState<Review>({});
  const [error, setError] = useState("");
  const [savedDate, setSavedDate] = useState("");
  const dashboardMonth = pathname === "/dashboard" ? date?.slice(0, 7) : undefined;
  const otherMonth = savedDate && (!dashboardMonth || !savedDate.startsWith(dashboardMonth));

  useLayoutEffect(() => {
    if (!open) return;
    dialog.current?.showModal();
    dialog.current?.querySelector<HTMLInputElement>('input[name="amount"]')?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (error) dialog.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: "nearest" });
  }, [error]);

  useEffect(() => {
    if (!savedDate || (dashboardMonth && otherMonth)) return;
    const timeout = setTimeout(() => setSavedDate(""), otherMonth ? 9000 : 5000);
    return () => clearTimeout(timeout);
  }, [savedDate, otherMonth, dashboardMonth]);

  function openEntry() {
    setError("");
    setSavedDate("");
    setOpen(true);
    // The server supplies the date. Only recheck when a tab spans a
    // Malaysian day boundary, without blocking entry of the amount.
    const client = todayInMalaysia();
    if (today === client) {
      setDate(initialDate && initialDate < today ? initialDate : entryDate(today, period));
      return;
    }
    if (checkedDay.current?.client === client) {
      setDate(initialDate && initialDate < checkedDay.current.server ? initialDate : entryDate(checkedDay.current.server, period));
      return;
    }
    if (checkingDay) return;
    setDate("");
    startDayCheck(async () => {
      try {
        const server = await refreshEntryDay();
        checkedDay.current = { client, server };
        setDate(initialDate && initialDate < server ? initialDate : entryDate(server, period));
      } catch {
        setError(t("Sambungan terganggu. Sila cuba lagi."));
      }
    });
  }

  return <>
    <button className={preset ? "button" : floating ? "button nav-add" : "button desktop-only"} type="button" aria-haspopup="dialog" disabled={!ready} onClick={openEntry}>
      <Icon name="plus" size={floating ? 26 : 18} />
      {preset ? t("Catat belanja") : floating ? <>
        <span className="desktop-only">{t("Catat pantas")}</span>
        <span className="mobile-only sr-only">{t("Tambah transaksi")}</span>
      </> : t("Tambah transaksi")}
    </button>
    {open && <dialog className="quick-entry transaction-sheet" ref={dialog} aria-labelledby="quick-heading"
      onCancel={(event) => { if (pending) event.preventDefault(); }}
      onClose={() => setOpen(false)}>
      <header>
        <h2 id="quick-heading">{t("Tambah transaksi")}</h2>
        <PrivacyToggle />
        <button type="button" aria-label={t("Tutup")} disabled={pending} onClick={() => dialog.current?.close()}>
          <Icon name="close" size={21} />
        </button>
      </header>
      {!categories.length ? <Link className="inline-link" href="/categories" onClick={() => dialog.current?.close()}>{t("Tambah kategori dahulu")}</Link> :
      <form method="post" className="finance-form" aria-busy={pending} onSubmit={(event) => {
        event.preventDefault();
        if (pending || checkingDay || event.currentTarget.querySelector('.phrase-entry[data-open="true"]')) return;
        if (!navigator.onLine) {
          setError(t("Tiada internet. Sambung semula sebelum menyimpan perubahan."));
          return;
        }
        const form = new FormData(event.currentTarget);
        setError("");
        startSaving(async () => {
          const result = await mutateFinance({ message: "", ok: false }, form).catch(() => ({
            ok: false,
            message: t("Simpanan belum dapat disahkan. Semak senarai transaksi sebelum mencuba lagi."),
          }));
          if (!result.ok) {
            setReview("billId" in result ? result : {});
            setError(result.message);
            return;
          }
          setReview({});
          const saved = String(form.get("occurredOn"));
          dialog.current?.close();
          if (preset) preset.onSaved(saved);
          else setSavedDate(saved);
        });
      }}>
        <input type="hidden" name="operation" value="createTransaction" />
        <fieldset disabled={pending}>
          <EntryFields quick categories={categories} initialDate={date} preset={preset} />
          {error && <PaymentReview {...review} />}
          {error && <p className="form-error" role="alert">{error}</p>}
          <footer>
            <button type="button" className="quiet-button" onClick={() => dialog.current?.close()}>{t("Batal")}</button>
            <button className="button" type="submit" disabled={checkingDay}>{pending ? t("Menyimpan…") : t("Simpan transaksi")}</button>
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
