"use client";

import { useTranslations } from "@/components/language";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { useState } from "react";
import { CategoryMark } from "./category-mark";
import type { Categories } from "./views";

type TransactionType = Categories[number]["transactionType"];

const defaults = ["food", "transport", "bills", "salary"];
function starterPriority(id: string) {
  const index = defaults.findIndex(key => id.endsWith(`:default:${key}`));
  return index < 0 ? defaults.length : index;
}

export function TypeCategoryFields({ categories, initialType, initialCategory = "", filter = false, segmented = false, shortcuts = false, onCategoryChange }: {
  categories: Categories;
  initialType: TransactionType | "";
  initialCategory?: string;
  filter?: boolean;
  segmented?: boolean;
  shortcuts?: boolean;
  onCategoryChange?: (name: string) => void;
}) {
  const t = useTranslations();
  const [type, setType] = useState(initialType);
  const [categoryId, setCategoryId] = useState(initialCategory);
  const choices = categories.filter((category) => !type || category.transactionType === type);
  const selectedId = choices.some((category) => category.id === categoryId) ? categoryId : "";
  const favorites = shortcuts ? choices.toSorted((a, b) =>
    (b.frequency ?? 0) - (a.frequency ?? 0) || starterPriority(a.id) - starterPriority(b.id)
  ).slice(0, 3) : [];

  function choose(id: string) {
    setCategoryId(id);
    onCategoryChange?.(choices.find(item => item.id === id)?.name ?? "");
  }

  function changeType(next: string) {
    if (next !== "" && next !== "INCOME" && next !== "EXPENSE") return;
    setType(next);
    if (next && !categories.some((category) => category.id === selectedId && category.transactionType === next)) {
      choose("");
    }
  }

  const other = segmented && !favorites.some(item => item.id === selectedId)
    ? choices.find(item => item.id === selectedId) : undefined;
  const categorySelect = <label className={segmented ? "all-categories" : undefined} data-selected={!!other}>
    <span>{t("Kategori")}</span>
    {segmented && <span className="category-picker-label mobile-only" aria-hidden="true">
      {other ? <CategoryMark style={other} name={other.name} income={type === "INCOME"} /> : <Icon name="overview" size={22} />}
      <span>{other ? t.category(other.name, other.id) : t("Semua kategori")}</span>
      <Icon name="chevron" size={15} />
    </span>}
    <select name="categoryId" value={selectedId} required={!filter} aria-label={t("Kategori")} onChange={(event) => choose(event.target.value)}>
      <option value="" disabled={!filter}>{filter ? t("Semua kategori") : t("Pilih kategori")}</option>
      {choices.map((category) => <option key={category.id} value={category.id}>
        {type ? t.category(category.name, category.id) : `${t.category(category.name, category.id)} (${category.transactionType === "INCOME" ? t("Pendapatan") : t("Perbelanjaan")})`}
      </option>)}
    </select>
  </label>;

  return <>
    {segmented ? <div className="quick-direction" role="radiogroup" aria-label={t("Jenis")}>
      {(["EXPENSE", "INCOME"] as const).map((direction) => <label key={direction}>
        <input className="sr-only" name="type" type="radio" checked={type === direction}
          value={direction} onChange={() => changeType(direction)} />
        <Icon name={direction === "INCOME" ? "income" : "expense"} />
        {direction === "INCOME" ? t("Pendapatan") : t("Perbelanjaan")}
      </label>)}
    </div> : <label>{t("Jenis")}<select name="type" value={type} onChange={(event) => changeType(event.target.value)}>
      {filter && <option value="">{t("Semua jenis")}</option>}
      <option value="EXPENSE">{t("Perbelanjaan")}</option><option value="INCOME">{t("Pendapatan")}</option>
    </select></label>}
    {(favorites.length > 0 || segmented) && <div className="category-shortcuts" role="group" aria-label={t("Kategori pantas")}>
      {favorites.map(item => <button key={item.id} type="button" onClick={() => choose(item.id)} aria-pressed={selectedId === item.id}>
        <CategoryMark style={item} name={item.name} income={type === "INCOME"} /><span>{t.category(item.name, item.id)}</span>
      </button>)}
      {segmented && categorySelect}
    </div>}
    {!segmented && categorySelect}
    {!filter && choices.length === 0 && <p className="category-help">{t("Belum ada kategori untuk jenis ini.")} <Link className="text-link" href="/categories">{t("Tambah kategori")}</Link></p>}
  </>;
}
