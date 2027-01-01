"use client";

import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { mutateFinance, reviewBillQueue, type MutationState } from "@/app/(protected)/actions";
import { useTranslations } from "@/components/language";
import { displayDate } from "@/lib/finance/dates";
import { AmountInput, PrivateAmount } from "./privacy";
import { WalletSelect } from "./wallet-select";
import { PaymentReview, Settlement } from "./bill-review";
import { formatMyr } from "@/lib/finance/money";

type Queue = Awaited<ReturnType<typeof reviewBillQueue>>;
export function BillQueue() {
  const t = useTranslations();
  const ref = useRef<HTMLDialogElement>(null);
  const [review, setReview] = useState<{ bill: Queue["rows"][number]; today: string }>();
  const [busy, start] = useTransition();
  const [result, setResult] = useState<MutationState>();
  const [next, setNext] = useState<string>();
  const [seen, setSeen] = useState<string[]>([]);
  function open(id: string, previous: string[] = []) {
    setResult(undefined);
    setReview(undefined);
    setSeen(previous);
    if (!ref.current?.open) ref.current?.showModal();
    start(async () => {
      try {
        const { rows, today } = await reviewBillQueue();
        const bill = rows.find((b) => b.id === id);
        if (bill) {
          setReview({ bill, today });
          setNext(rows.find((b) => b.id !== id && !previous.includes(b.id))?.id);
          return;
        }
      } catch {}
      setResult({
        ok: false,
        message: t("Bil ini sudah dikemas kini atau tidak tersedia. Muat semula sebelum mencuba lagi."),
      });
    });
  }
  const launch = useEffectEvent((id: string) => open(id));
  useEffect(() => {
    function handle(e: MouseEvent) {
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.altKey ||
        e.button !== 0 ||
        !(e.target instanceof Element)
      )
        return;
      const id = e.target.closest<HTMLElement>("[data-review-bill]")?.dataset.reviewBill;
      if (!id) return;
      e.preventDefault();
      launch(id);
    }
    document.addEventListener("click", handle, true);
    return () => document.removeEventListener("click", handle, true);
  }, []);
  const bill = review?.bill;
  return (
    <dialog
      ref={ref}
      aria-label={t("Semak bayaran")}
      className="df-review"
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) ref.current.close();
      }}
    >
      <div>
        <div className="df-row">
          <h2>{bill?.name ?? t("Semak bayaran")}</h2>
          <button className="quiet-button" type="button" disabled={busy} onClick={() => ref.current?.close()}>
            {t("Tutup")}
          </button>
        </div>
        {result?.paymentId ? (
          <>
            <p role="status">{t("Bayaran direkod.")}</p>
            <div className="df-row">
              {next && (
                <button className="button" onClick={() => open(next, [...seen, bill!.id])}>
                  {t("Semak bil seterusnya")}
                </button>
              )}
              <Link
                className="inline-link"
                href={"/transactions/" + result.paymentId}
                onClick={() => ref.current?.close()}
              >
                {t("Lihat transaksi ini")}
              </Link>
            </div>
          </>
        ) : bill && review ? (
          <form
            method="post"
            className="finance-form"
            key={bill.id}
            onSubmit={(event) => {
              event.preventDefault();
              if (busy) return;
              const form = new FormData(event.currentTarget);
              form.set("operation", "recordBillPayment");
              form.set("id", bill.id);
              form.set("version", String(bill.version));
              form.set("inline", "1");
              start(async () => {
                try {
                  setResult(await mutateFinance({ message: "", ok: false }, form));
                } catch {
                  setResult({ ok: false, message: t("Semak sambungan dan muat semula untuk mengesahkan perubahan.") });
                }
              });
            }}
          >
            <p>
              {displayDate(bill.nextDueOn, t.locale)} ·{" "}
              {bill.variable && !bill.statement ? t("Anggaran") : t("Baki bil")}{" "}
              <PrivateAmount>{formatMyr(bill.outstanding)}</PrivateAmount>
            </p>
            <fieldset disabled={busy}>
              <WalletSelect initial={bill.financialAccountId} />
              <label>
                {t("Amaun (MYR)")}
                <AmountInput name="amount" inputMode="decimal" required defaultValue={bill.outstanding} />
              </label>
              <Settlement variable={bill.variable} expected={bill.amount} outstanding={bill.outstanding} />
              <label>
                {t("Tarikh")}
                <input type="date" name="occurredOn" required max={review.today} defaultValue={review.today} />
              </label>
              <label>
                {t("Keterangan")}
                <input name="description" required maxLength={500} defaultValue={bill.name} />
              </label>
              <PaymentReview match={result?.match} />
              <button type="submit" className="button">
                {busy ? t("Menyimpan…") : t("Sahkan bayaran")}
              </button>
            </fieldset>
          </form>
        ) : busy ? (
          <p>{t("Sila tunggu…")}</p>
        ) : null}
        {result && !result.ok && <p role="alert">{result.message}</p>}
      </div>
    </dialog>
  );
}
