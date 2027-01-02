"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { planningHref } from "@/components/finance/planning-links";
import { useTranslations } from "@/components/language";
import { Icon } from "@/components/icon";
import type { Categories } from "@/components/finance/views";
import type { DashboardBudgetActions, IntegratedReport } from "@/lib/finance/monthly-read";
import { Decimal } from "@/lib/finance/money";
import { Money } from "../planning/monthly/dialogs";
import { monthlyAction } from "../planning/monthly/actions";
import { SurplusDialog, type SurplusDecision } from "../planning/monthly/surplus";
import { BudgetItemActions } from "./budget-item-actions";
import "./budget-items.css";

type Group = IntegratedReport["groups"][number];
export type Line = Group["items"][number];
type SurplusProps = Pick<IntegratedReport, "month" | "closable" | "surplusSaved" | "closeAmount"> &
  Omit<DashboardBudgetActions, "transactions" | "closed" | "warningByCategory">;
type Props = Pick<IntegratedReport, "groups" | "cycle"> & DashboardBudgetActions & SurplusProps & {
  today: string; categories: Categories;
};

function DashboardSurplus({ month, revision, canSave, goals, closable, closeChoice, closeAmount, surplusSaved }: SurplusProps) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  if (!canSave && !closeChoice && surplusSaved === "0.00") return null;
  function save(decision: SurplusDecision) {
    setError("");
    start(async () => {
      try {
        const result = await monthlyAction("close", { month, revision, amount: closable, ...decision });
        if (result.error) setError(result.error);
        else if (result.saved) setOpen(false);
      } catch {
        setError(t("Sambungan terganggu. Sila cuba lagi."));
      }
    });
  }
  return <div className="dashboard-surplus">
    <div role="status">
      {canSave && <span>{t("Boleh diperuntukkan")} <b><Money value={closable} /></b></span>}
      {closeChoice && <span>{t("Bulan ditutup")}{closeAmount !== "0.00" && <> · {closeChoice === "carry"
        ? t("Bawa ke bulan hadapan") : closeChoice === "save" ? t("Tambah sasaran simpanan bulan hadapan") : t("Baki bebas")}
        {" "}<b><Money value={closeAmount} /></b></>}</span>}
      {surplusSaved !== "0.00" && <Link className="inline-link" href={planningHref("goals") + "#surplus-history"}>
        {t("Simpanan daripada lebihan")} <Money value={surplusSaved} /><Icon name="arrow" size={15} /></Link>}
      {closeChoice && closeAmount !== closable && <b data-low="true">{t("Rekod berubah. Semak semula baki penutup.")}</b>}
    </div>
    {canSave && <button type="button" className="button" aria-haspopup="dialog"
      onClick={() => { setError(""); setOpen(true); }}>{t("Simpan lebihan")}</button>}
    {open && canSave && <SurplusDialog month={month} total={closable} goals={goals} busy={busy} error={error}
      close={() => setOpen(false)} submit={save} />}
  </div>;
}

function ItemStatus({ item, warningAt = 80 }: { item: Line; warningAt?: number }) {
  const t = useTranslations();
  const amount = new Decimal(item.actual);
  const limit = new Decimal(item.planned);
  if (!item.tracked && item.checked) return <small>{t("Ditanda sahaja")}</small>;
  if (item.saving) return <small data-tone={item.checked ? "good" : undefined}>
    {item.checked ? t("Sasaran tercapai") : amount.isZero() ? t("Belum mula") : t("Sedang menyimpan")}
  </small>;
  if (item.flexible) {
    const near = amount.mul(100).gte(limit.mul(warningAt));
    return <small data-tone={amount.gt(limit) ? "over" : near ? "near" : undefined}>
      {amount.gt(limit) ? t("Lebih bajet") : amount.eq(limit) ? t("Habis") : near ? t("Hampir habis") : t("Masih ada baki")}
      {item.sharedCategory && " · " + t("Agihan kategori")}
    </small>;
  }
  if (item.categoryId) return <small>
    {t("Agihan kategori")} · {item.checked ? t("Selesai") : amount.isZero() ? t("Belum mula") : t("Sebahagian")}
  </small>;
  return <small data-tone={item.checked ? "good" : amount.gt(0) ? "near" : undefined}>
    {item.checked ? t("Sudah dibayar") : amount.isZero() ? t("Belum dibayar") : t("Dibayar sebahagian")}
  </small>;
}

function Figures({ planned, actual, difference }: { planned: string; actual: string; difference: string }) {
  const t = useTranslations();
  return <>
    <td data-label={t("Dirancang")}><Money value={planned} /></td>
    <td data-label={t("Sebenar")}><Money value={actual} /></td>
    <td data-label={t("Baki")} data-low={difference.startsWith("-")}><Money value={difference} /></td>
  </>;
}

export function BudgetItems({ groups, transactions, categories, warningByCategory, today, revision, month, cycle, closed, ...surplus }: Props) {
  const t = useTranslations();
  const count = groups.reduce((total, group) => total + group.items.length, 0);
  const [showList, setShowList] = useState(() => groups.reduce((total, group) => total + (group.name ? 1 : group.items.length), 0) <= 5);
  const [open, setOpen] = useState<string[]>([]);
  const [selected, select] = useState<{ item: Line; revision: string }>();
  const [notice, setNotice] = useState<{ id: string; text: string }>();
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(undefined), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  return <>
    <DashboardSurplus key={revision} month={month} revision={revision} {...surplus} />
    {count > 0 && <button type="button" className="allocation-toggle" aria-expanded={showList}
      aria-controls="budget-list" onClick={() => setShowList(!showList)}>
      <span>{t("Item bajet")} · {count}</span>
      <span>{showList ? t("Tutup senarai") : t("Buka senarai")}<Icon name="chevron" size={16} /></span>
    </button>}
    <div id="budget-list" hidden={!showList || !count}>
    <table className="allocation-list" aria-label={t("Item bajet")}>
      <thead><tr><th>{t("Item atau kumpulan")}</th><th>{t("Dirancang")}</th><th>{t("Sebenar")}</th><th>{t("Baki peruntukan")}</th></tr></thead>
      {groups.map(group => {
        const key = group.items[0].id;
        const expanded = open.includes(key);
        return <tbody key={key}>
          {group.name && <tr className="allocation-group">
            <th scope="row"><button type="button" aria-expanded={expanded}
              onClick={() => setOpen(expanded ? open.filter(id => id !== key) : [...open, key])}>
              <Icon name="chevron" size={17} /><span>{group.name}</span>
              <small>{group.items.length} {t("item", group.items.length)}</small>
            </button></th>
            <Figures {...group} />
          </tr>}
          {(!group.name || expanded) && group.items.map(item =>
            <tr key={item.id} data-nested={!!group.name}>
              <th scope="row">
                <button type="button" aria-haspopup="dialog" aria-label={t("Pilihan item {0}", item.name)}
                  onClick={() => { setNotice(undefined); select({ item, revision }); }}>
                  {item.name}<span aria-hidden="true">⋯</span>
                </button>
                <ItemStatus item={item} warningAt={item.categoryId ? warningByCategory[item.categoryId] : undefined} />
                {notice?.id === item.id && <small data-tone="good" role="status">{notice.text}</small>}
              </th>
              <Figures {...item} />
            </tr>)}
        </tbody>;
      })}
    </table>
    </div>
    {selected && <BudgetItemActions {...selected} today={today} month={month} cycle={cycle} closed={closed}
      categories={categories} transactions={transactions[selected.item.id] ?? []}
      close={() => select(undefined)} saved={text => { setNotice({ id: selected.item.id, text }); select(undefined); }} />}
  </>;
}
