"use client";

import { useTranslations } from "@/components/language";
import { Fragment, useActionState, useId, useState } from "react";
import { mutateFinance } from "@/app/(protected)/actions";
import { PaymentReview } from "./bill-review";
import { WalletMascot } from "./wallet-mascot";

export function MutationForm({ operation, id, version, label, destructive = false, ledgerQuery, children }: {
  operation: string; id?: string; version?: number | string; label?: string; destructive?: boolean; ledgerQuery?: string; children?: React.ReactNode;
}) {
  const t = useTranslations();
  const [state, action, pending] = useActionState(mutateFinance, { message: "", ok: false });
  const [confirmed, setConfirmed] = useState(false);
  const feedbackId = useId();
  const [fieldsVersion, setFieldsVersion] = useState(0);
  const transactionEntry = operation === "createTransaction" || operation === "updateTransaction";
  return <form action={action} className={children ? "finance-form entry-form" : "finance-form"}
    aria-busy={pending} aria-describedby={state.message && !pending ? feedbackId : undefined}
    onSubmit={event => {
      if (event.currentTarget.querySelector('.phrase-entry[data-open="true"]')) event.preventDefault();
    }}
    onReset={(event) => {
      // A rejected submission should keep the draft, including the dependent category.
      if (!state.ok) event.preventDefault();
      else if (transactionEntry||operation==="createCategory") setFieldsVersion((version) => version + 1);
    }}>
    <input type="hidden" name="operation" value={operation} />
    {id && <input type="hidden" name="id" value={id} />}
    {ledgerQuery && <input type="hidden" name="ledgerQuery" value={ledgerQuery} />}
    {version !== undefined && <input type="hidden" name="version" value={version} />}
    <fieldset disabled={pending}>
      <Fragment key={fieldsVersion}>{children}</Fragment>
      <PaymentReview match={state.match} billId={state.billId} />
      {destructive && !confirmed ? <button type="button" className="danger" onClick={() => setConfirmed(true)}>{label ?? t("Simpan")}</button> : <>
        {destructive && <p>{operation==="statement"?t("Sahkan perubahan jadual ini?"):operation === "deleteTransaction" ? t("Padam transaksi ini? Anda boleh pulihkan pemadaman terakhir dalam 60 saat.") : t("Padam rekod ini secara kekal?")} <button type="button" onClick={() => setConfirmed(false)}>{t("Batal")}</button></p>}
        <button className={destructive ? "danger" : "button"} type="submit">{pending ? destructive ? t("Memadam…") : t("Menyimpan…") : destructive ? operation==="statement"?t("Sahkan"):t("Sahkan padam") : label ?? t("Simpan")}</button>
      </>}
    </fieldset>
    {state.message && !pending && <p id={feedbackId} role={state.ok ? "status" : "alert"} className={state.ok ? "form-success" : "form-error"}>
      {state.ok && transactionEntry && <WalletMascot key={fieldsVersion} mood="saved" />}
      {state.message}
    </p>}
  </form>;
}
