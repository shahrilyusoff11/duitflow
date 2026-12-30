"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useTranslations } from "@/components/language";
import { AmountInput } from "@/components/finance/privacy";
import { QuickTransaction } from "@/components/finance/quick-transaction";
import { planningHref } from "@/components/finance/planning-links";
import type { Categories } from "@/components/finance/views";
import { ledgerHref } from "@/lib/finance/ledger-links";
import { calendarPeriod, inPeriod, periodDates, type BudgetCycle } from "@/lib/finance/budget-period";
import { displayDate } from "@/lib/finance/dates";
import { monthlyAction } from "../planning/monthly/actions";
import { Dialog, Money, PaymentDialog, type Payment } from "../planning/monthly/dialogs";
import type { Line } from "./budget-items";
import "../planning/monthly/monthly.css";

type Props = {
  cycle?: BudgetCycle;
  item: Line; categories: Categories; transactions: string[];
  today: string; month: string; revision: string; closed: boolean; close: () => void; saved: (message: string) => void;
};

export function BudgetItemActions({ item, categories, transactions, today, month, cycle, revision, closed, close, saved }: Props) {
  const t = useTranslations();
  const [editing, setEditing] = useState(false);
  const [payment, setPayment] = useState<Payment>();
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const category = categories.find(c => c.id === item.categoryId);
  const kind = item.link?.kind;
  const source = kind === "bill" || kind === "debt" || kind === "goal";
  const range = cycle ?? calendarPeriod(month);
  const canRecord = !closed && (kind === "bill" || range.start <= today);
  const editor = "/budgets?month=" + month + "#monthly-item-" + item.id;

  function send(operation: "source" | "matches" | "edit" | "pay", fields?: object) {
    setError("");
    start(async () => {
      try {
        const result = await monthlyAction(operation, { month, revision, itemId: item.id, ...fields });
        if (result.error) {
          setError(result.error);
          if (result.match) setPayment(current => current && { ...current, match: result.match });
        } else if (result.saved) {
          saved(t("Perubahan disimpan."));
        } else if (result.matches || result.source) {
          const target = result.source;
          if (target?.kind === "bill" && !inPeriod(range, target.due)) return setError(t("Semak jadual bil"));
          if (target?.available === "0.00") return setError(t("Selesai, tidak aktif atau tiada jadual bulan ini."));
          setPayment({
            item: { id: item.id, name: item.name, amount: item.planned, paid: item.checked },
            categoryId: null, matches: result.matches ?? [], source: target, left: item.left,
          });
        }
      } catch {
        setError(t("Sambungan terganggu. Sila cuba lagi."));
      }
    });
  }

  if (payment) return <PaymentDialog payment={payment} today={today} close={close} cycle={cycle}
    data={{ month, categories: categories.filter(c => c.transactionType === "EXPENSE"), receipts: [] }}
    busy={busy} error={error} submit={fields => send("pay", fields)} />;

  if (editing) return <Dialog title={t("Ubah item")} close={close} busy={busy}>
    <form className="finance-form" method="post" onSubmit={event => {
      event.preventDefault();
      send("edit", Object.fromEntries(new FormData(event.currentTarget)));
    }}>
      <fieldset disabled={busy}>
        <label>{t("Nama item")}<input name="name" required maxLength={120} defaultValue={item.name} data-initial-focus /></label>
        <label>{t("Amaun (MYR)")}<AmountInput name="amount" inputMode="decimal" required maxLength={80} defaultValue={item.planned} /></label>
        {item.tracked && <p>{t("Perubahan ini hanya melibatkan bajet. Rekod asal kekal.")}</p>}
        <button className="button" type="submit">{t("Simpan perubahan")}</button>
      </fieldset>
    </form>
    {error && <p role="alert">{error}</p>}
  </Dialog>;

  return <Dialog title={item.name} close={close} busy={busy}>
    <p>{item.saving ? t("Simpanan") : item.flexible ? t("Fleksibel") : t("Tetap")}
      {category && " · " + t.category(category.name, category.id)}
      {closed && " · " + t("Bulan ditutup")}</p>
    <p>{t("Dirancang")} <b><Money value={item.planned} /></b> · {t("Sebenar")} <b><Money value={item.actual} /></b></p>
    {item.sharedCategory && <p>{t("Belanja kategori ini diagih mengikut turutan item. Untuk rekod bayaran berasingan, pautkan setiap item kepada bil atau hutang sendiri.")}</p>}
    {item.released !== "0.00" && <p>{t("Penjimatan bil")} <Money value={item.released} /></p>}
    {item.saving && !source && <p>{t("Pautkan item kepada tabung dalam Bajet Bulanan untuk menambah simpanan.")}</p>}
    <div className="allocation-actions">
      {canRecord && (source ? !item.checked : !item.tracked && !item.saving) &&
        <button className="button" disabled={busy} onClick={() => send(source ? "source" : "matches")}>
          {item.saving ? t("Tambah simpanan") : t("Rekod bayaran")}
        </button>}
      {canRecord && category && <QuickTransaction period={inPeriod(range, today) ? null : month} initialDate={cycle ? periodDates(cycle).to : undefined} categories={categories} today={today}
        preset={{ categoryId: category.id, description: item.name,
          onSaved: date => saved(t("Transaksi disimpan untuk") + " " + displayDate(date, t.locale) + ".") }} />}
      {category && <Link className="quiet-button" href={ledgerHref({ ...periodDates(range), type: "EXPENSE", categoryId: category.id })}>{t("Lihat transaksi")}</Link>}
      {transactions.map((id, i) => <Link className="quiet-button" key={id} href={"/transactions/" + encodeURIComponent(id)}>
        {t("Lihat transaksi")}{transactions.length > 1 && " " + (i + 1)}
      </Link>)}
      {!item.tracked && !item.saving && <Link className="quiet-button" href={ledgerHref({ ...periodDates(range), type: "EXPENSE" })}>
        {t("Lihat belanja bulan ini")}
      </Link>}
      {kind === "bill" && <Link className="quiet-button" href="/bills">{t("Semak jadual bil")}</Link>}
      {kind === "debt" && <Link className="quiet-button" href={planningHref("debts")}>{t("Lihat hutang")}</Link>}
      {kind === "goal" && <Link className="quiet-button" href={planningHref("goals")}>{t("Lihat tabung")}</Link>}
      {!closed && <button className="quiet-button" disabled={busy} onClick={() => { setError(""); setEditing(true); }}>{t("Ubah item")}</button>}
      <Link className="inline-link" href={editor}>{t("Ubah dalam Bajet Bulanan")}</Link>
    </div>
    {error && <p role="alert">{error}</p>}
  </Dialog>;
}
