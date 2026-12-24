"use client";

import { Fragment, useActionState, useId, useState } from "react";
import { mutateFinance } from "@/app/(protected)/actions";
import { WalletMascot } from "./wallet-mascot";

export function MutationForm({ operation, id, version, label = "Simpan", destructive = false, ledgerQuery, children }: {
  operation: string; id?: string; version?: number | string; label?: string; destructive?: boolean; ledgerQuery?: string; children?: React.ReactNode;
}) {
  const [state, action, pending] = useActionState(mutateFinance, { message: "", ok: false });
  const [confirmed, setConfirmed] = useState(false);
  const feedbackId = useId();
  const [fieldsVersion, setFieldsVersion] = useState(0);
  const transactionEntry = operation === "createTransaction" || operation === "updateTransaction";
  return <form action={action} className={children ? "finance-form entry-form" : "finance-form"}
    aria-busy={pending} aria-describedby={state.message && !pending ? feedbackId : undefined}
    onReset={(event) => {
      // A rejected submission should keep the draft, including the dependent category.
      if (!state.ok) event.preventDefault();
      else if (transactionEntry) setFieldsVersion((version) => version + 1);
    }}>
    <input type="hidden" name="operation" value={operation} />
    {id && <input type="hidden" name="id" value={id} />}
    {ledgerQuery && <input type="hidden" name="ledgerQuery" value={ledgerQuery} />}
    {version !== undefined && <input type="hidden" name="version" value={version} />}
    <fieldset disabled={pending}>
      <Fragment key={fieldsVersion}>{children}</Fragment>
      {destructive && !confirmed ? <button type="button" className="danger" onClick={() => setConfirmed(true)}>{label}</button> : <>
        {destructive && <p>Padam rekod ini secara kekal? <button type="button" onClick={() => setConfirmed(false)}>Batal</button></p>}
        <button className={destructive ? "danger" : "button"} type="submit">{pending ? destructive ? "Memadam…" : "Menyimpan…" : destructive ? "Sahkan padam" : label}</button>
      </>}
    </fieldset>
    {state.message && !pending && <p id={feedbackId} role={state.ok ? "status" : "alert"} className={state.ok ? "form-success" : "form-error"}>
      {state.ok && transactionEntry && <WalletMascot key={fieldsVersion} mood="saved" />}
      {state.message}
    </p>}
  </form>;
}
