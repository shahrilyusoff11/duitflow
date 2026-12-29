"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "@/components/language";
import { Icon } from "@/components/icon";
import type { Categories } from "@/components/finance/views";
import type { DashboardBudgetActions, IntegratedReport } from "@/lib/finance/monthly-read";
import { Decimal } from "@/lib/finance/money";
import { Money } from "../planning/monthly/dialogs";
import { BudgetItemActions } from "./budget-item-actions";
import "./budget-items.css";

type Group = IntegratedReport["groups"][number];
export type Line = Group["items"][number];
type Props = Pick<IntegratedReport, "month" | "groups"> & DashboardBudgetActions & {
  today: string; categories: Categories;
};

function ItemStatus({ item }: { item: Line }) {
  const t = useTranslations();
  const amount = new Decimal(item.actual);
  const limit = new Decimal(item.planned);
  if (!item.tracked && item.checked) return <small>{t("Ditanda sahaja")}</small>;
  if (item.saving) return <small data-tone={item.checked ? "good" : undefined}>
    {item.checked ? t("Sasaran tercapai") : amount.isZero() ? t("Belum mula") : t("Sedang menyimpan")}
  </small>;
  if (item.flexible) {
    const near = amount.gte(limit.mul("0.8"));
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

export function BudgetItems({ groups, transactions, categories, today, revision, month, closed }: Props) {
  const t = useTranslations();
  const [open, setOpen] = useState<string[]>([]);
  const [selected, select] = useState<{ item: Line; revision: string }>();
  const [notice, setNotice] = useState<{ id: string; text: string }>();
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(undefined), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  return <>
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
                <ItemStatus item={item} />
                {notice?.id === item.id && <small data-tone="good" role="status">{notice.text}</small>}
              </th>
              <Figures {...item} />
            </tr>)}
        </tbody>;
      })}
    </table>
    {selected && <BudgetItemActions {...selected} today={today} month={month} closed={closed}
      categories={categories} transactions={transactions[selected.item.id] ?? []}
      close={() => select(undefined)} saved={text => { setNotice({ id: selected.item.id, text }); select(undefined); }} />}
  </>;
}
