"use client";

import { useTranslations } from "@/components/language";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { useState } from "react";
import type { Categories } from "./views";

type TransactionType = Categories[number]["transactionType"];

export function TypeCategoryFields({ categories, initialType, initialCategory = "", filter = false, segmented = false }: {
  categories: Categories;
  initialType: TransactionType | "";
  initialCategory?: string;
  filter?: boolean;
  segmented?: boolean;
}) {
  const t = useTranslations();
  const [type, setType] = useState(initialType);
  const [categoryId, setCategoryId] = useState(initialCategory);
  const choices = categories.filter((category) => !type || category.transactionType === type);
  const selectedId = choices.some((category) => category.id === categoryId) ? categoryId : "";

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
    <label>{t("Kategori")}<select name="categoryId" value={selectedId} required={!filter} onChange={(event) => setCategoryId(event.target.value)}>
      <option value="" disabled={!filter}>{filter ? t("Semua kategori") : t("Pilih kategori")}</option>
      {choices.map((category) => <option key={category.id} value={category.id}>
        {type ? t.category(category.name, category.id) : `${t.category(category.name, category.id)} (${category.transactionType === "INCOME" ? t("Pendapatan") : t("Perbelanjaan")})`}
      </option>)}
    </select></label>
    {!filter && choices.length === 0 && <p className="category-help">{t("Belum ada kategori untuk jenis ini.")} <Link className="text-link" href="/categories">{t("Tambah kategori")}</Link></p>}
  </>;
}
