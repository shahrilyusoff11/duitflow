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

export function TypeCategoryFields({ categories, initialType, initialCategory = "", filter = false, segmented = false, shortcuts = false }: {
  categories: Categories;
  initialType: TransactionType | "";
  initialCategory?: string;
  filter?: boolean;
  segmented?: boolean;
  shortcuts?: boolean;
}) {
  const t = useTranslations();
  const [type, setType] = useState(initialType);
  const [categoryId, setCategoryId] = useState(initialCategory);
  const choices = categories.filter((category) => !type || category.transactionType === type);
  const selectedId = choices.some((category) => category.id === categoryId) ? categoryId : "";
  const favorites = shortcuts ? choices.toSorted((a, b) =>
    (b.frequency ?? 0) - (a.frequency ?? 0) || starterPriority(a.id) - starterPriority(b.id)
  ).slice(0, 3) : [];

  function changeType(next: string) {
    if (next !== "" && next !== "INCOME" && next !== "EXPENSE") return;
    setType(next);
    if (next && !categories.some((category) => category.id === selectedId && category.transactionType === next)) {
      setCategoryId("");
    }
  }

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
    {favorites.length > 0 && <div className="category-shortcuts" role="group" aria-label={t("Kategori pantas")}>
      {favorites.map(item => <button key={item.id} type="button" onClick={() => setCategoryId(item.id)} aria-pressed={selectedId === item.id}>
        <CategoryMark name={item.name} income={type === "INCOME"} /><span>{t.category(item.name, item.id)}</span>
      </button>)}
    </div>}
    <label>{t("Kategori")}<select name="categoryId" value={selectedId} required={!filter} onChange={(event) => setCategoryId(event.target.value)}>
      <option value="" disabled={!filter}>{filter ? t("Semua kategori") : t("Pilih kategori")}</option>
      {choices.map((category) => <option key={category.id} value={category.id}>
        {type ? t.category(category.name, category.id) : `${t.category(category.name, category.id)} (${category.transactionType === "INCOME" ? t("Pendapatan") : t("Perbelanjaan")})`}
      </option>)}
    </select></label>
    {!filter && choices.length === 0 && <p className="category-help">{t("Belum ada kategori untuk jenis ini.")} <Link className="text-link" href="/categories">{t("Tambah kategori")}</Link></p>}
  </>;
}
