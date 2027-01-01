"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "@/components/language";
import { Icon } from "@/components/icon";
import { CategoryMark } from "./category-mark";
import { PrivateAmount, PrivacyToggle } from "./privacy";
import { MutationForm } from "./mutation-form";
import { useWallets } from "./wallet-select";
import { useFormReady } from "./use-form-ready";

type RecordDetails = {
  icon?: string | null; colour?: string | null;
  id: string; categoryName: string; categoryId: string; type: "INCOME" | "EXPENSE";
  description: string; source: "WEB" | "TELEGRAM"; updatedAt: string;
  money: string; date: string; created: string;
  financialAccountId: string | null; tags: string[];
};

export function RecordAssociations({ financialAccountId, tags }: Pick<RecordDetails, "financialAccountId" | "tags">) {
  const t = useTranslations();
  const { enabled, choices } = useWallets();
  const wallet = choices.find(item => item.id === financialAccountId);
  return <>
    {enabled && <div><dt>{t("Dompet")}</dt><dd>{wallet?.name ?? t("Tanpa dompet")}</dd></div>}
    {!!tags.length && <div><dt>{t("Projek & tag")}</dt><dd>{tags.map(tag => "#" + tag).join(" ")}</dd></div>}
  </>;
}

export function RecordLink({ row, query, children }: { row: RecordDetails; query?: string; children: ReactNode }) {
  const t = useTranslations();
  const ready = useFormReady();
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDialogElement>(null);
  const href = `/transactions/${row.id}${query ? "?" + query : ""}`;
  const income = row.type === "INCOME";
  useEffect(() => { if (open) panel.current?.showModal(); }, [open]);
  return <>
    <Link href={href} prefetch={false} className="ledger-row" data-flow={row.type} aria-haspopup={ready ? "dialog" : undefined}
      aria-labelledby={`record-name-${row.id}`} aria-describedby={`record-category-${row.id} record-date-${row.id} record-amount-${row.id}`}
      onNavigate={event => { event.preventDefault(); setOpen(true); }}>
      {children}
    </Link>
    {open && <dialog className="quick-entry record-panel" ref={panel} aria-labelledby="record-title"
      onClose={() => setOpen(false)} onCancel={event => {
        if (panel.current?.querySelector('form[aria-busy="true"]')) event.preventDefault();
      }}>
      <header>
        <h2 id="record-title">{t("Butiran transaksi")}</h2>
        <PrivacyToggle />
        <button type="button" aria-label={t("Tutup")} onClick={() => panel.current?.close()}><Icon name="close" /></button>
      </header>
      <div className="record-summary">
        <CategoryMark style={row} name={row.categoryName} income={income} />
        <h3>{row.description}</h3>
        <strong data-flow={row.type}><PrivateAmount>{row.money}</PrivateAmount></strong>
        <dl>
          <div><dt>{t("Tarikh")}</dt><dd>{row.date}</dd></div>
          <div><dt>{t("Kategori")}</dt><dd>{t.category(row.categoryName, row.categoryId)}</dd></div>
          <RecordAssociations financialAccountId={row.financialAccountId} tags={row.tags} />
          <div><dt>{t("Sumber")}</dt><dd>{row.source === "WEB" ? "Web" : "Telegram"}</dd></div>
          <div><dt>{t("Dicipta")}</dt><dd>{row.created}</dd></div>
        </dl>
      </div>
      <footer>
        <Link className="button" href={href}><Icon name="edit" />{t("Ubah transaksi")}</Link>
        <MutationForm operation="deleteTransaction" id={row.id} version={row.updatedAt} label={t("Padam transaksi")} destructive ledgerQuery={query} />
      </footer>
    </dialog>}
  </>;
}
