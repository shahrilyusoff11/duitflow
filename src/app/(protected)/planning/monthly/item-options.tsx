"use client";

import { useState } from "react";
import { useTranslations } from "@/components/language";
import { AmountInput } from "@/components/finance/privacy";
import { monthDates } from "@/lib/finance/ledger-links";
import { periodDates, validCycle } from "@/lib/finance/budget-period";
import { amountValue, isSaving, maxGroups, type MonthlyDraft, type NewSource, type PlanItem } from "@/lib/finance/monthly-draft";
import { linkKey, type Target } from "@/lib/finance/monthly-projection";
import type { MonthlyView } from "@/lib/finance/monthly-plan";
import { Dialog, Money } from "./dialogs";

export function ItemOptions({ draft, index, item, data, choices, targetName, close, apply, remove, preset }: {
  draft: MonthlyDraft; index: number; item: PlanItem; data: MonthlyView; choices: Target[];
  preset?: "bill" | "goal";
  targetName: (target: Target) => string; close: () => void; remove: () => void;
  apply: (next: PlanItem, destination: number, heading: string) => void;
}) {
  const t = useTranslations();
  const group = draft.groups[index];
  const receipt = data.receipts.some(r => r.itemId === item.id);
  const old = item.create;
  const original = old ? "new:" + old.kind : item.link ? linkKey(item.link) : "";
  const [selection, select] = useState(preset ? "new:" + preset : original);
  const [kind, setKind] = useState(isSaving(group, item) ? "saving" : item.spendingType ?? "");
  const [destination, setDestination] = useState(group.ungrouped ? -1 : index);
  const [heading, setHeading] = useState("");
  const [name, setName] = useState(item.name);
  const [amount, setAmount] = useState(item.amount);
  const [due, setDue] = useState(old?.kind === "bill" ? old.nextDueOn : "");
  const [cadence, setCadence] = useState<"MONTHLY" | "YEARLY">(old?.kind === "bill" ? old.cadence : "MONTHLY");
  const [goal, setGoal] = useState(old?.kind === "goal" ? old.target : "");
  const [category, setCategory] = useState(old?.kind === "bill" ? old.categoryId ?? "" :
    data.categories.find(c => c.name === "Bil & Utiliti")?.id ?? "");
  const [categoryName, setCategoryName] = useState(old?.kind === "category" ? old.name :
    old?.kind === "bill" ? old.categoryName ?? "" : item.name);
  const target = choices.find(o => linkKey(o) === selection);
  const newBill = selection === "new:bill";
  const newCategory = selection === "new:category" || (newBill && !category);
  const newGoal = selection === "new:goal";
  const saving = newGoal || target?.kind === "goal";
  const fixed = newBill || target?.kind === "bill" || target?.kind === "debt";
  const range = draft.integrated && draft.cycle && validCycle(data.month, draft.cycle) ? periodDates(draft.cycle) : monthDates(data.month);
  const destinationGroup = draft.groups[destination];
  const exists = newCategory && data.categories.some(c => c.name.toLowerCase() === categoryName.trim().toLowerCase()) ||
    (newBill || newGoal) && data.targets.some(o => (newBill ? o.kind === "bill" && o.active : o.kind === "goal" && !o.telegram)
      && o.name.toLowerCase() === name.trim().toLowerCase());
  const valid = name.trim() && amountValue(amount) && !exists &&
    (!newBill || (due >= range.from && due <= range.to && name.trim().length <= 80)) &&
    (!newGoal || (amountValue(goal) && name.trim().length <= 60)) &&
    (!newCategory || (categoryName.trim() && categoryName.trim().length <= 80)) &&
    (destination !== -2 || heading.trim());
  function choose(value: string) {
    select(value);
    const source = choices.find(o => linkKey(o) === value);
    if (!name.trim() && source) setName(source.name);
    if (!amount && source?.expected) setAmount(source.expected);
    if (value === "new:category" && !categoryName) setCategoryName(name);
    if (value === "new:goal" || source?.kind === "goal") setKind("saving");
    else if (value && (kind === "saving" || source?.kind === "bill" || source?.kind === "debt" || value === "new:bill")) setKind("");
  }
  function submit() {
    if (!valid) return;
    const create: NewSource | undefined = newBill
      ? { kind: "bill", nextDueOn: due, cadence, ...(category ? { categoryId: category } : { categoryName: categoryName.trim() }) }
      : newGoal ? { kind: "goal", target: amountValue(goal)!.toFixed(2) }
      : newCategory ? { kind: "category", name: categoryName.trim() } : undefined;
    const link = target ? { kind: target.kind, id: target.id } : selection === original ? item.link : undefined;
    apply({ ...item, name: name.trim(), amount, create, link, saving: saving || kind === "saving",
      spendingType: !fixed && (kind === "fixed" || kind === "flexible") ? kind : undefined,
      paid: !receipt && (create || selection !== original || (kind === "saving") !== isSaving(group, item)) ? false : item.paid,
    }, destination, heading.trim());
  }
  return <Dialog title={t("Pilihan item")} connect={item.name.trim() || t("Tambah item")} close={close}>
    <div className="monthly-connect-body item-options">
      <section>
        {draft.integrated && !receipt && <label>{t("Sambungkan item")}
          <select value={selection} onChange={e => choose(e.target.value)}>
            <option value="">{destinationGroup?.categoryId && kind !== "saving" ? t("Ikut kategori kumpulan") : t("Manual (tanpa pautan)")}</option>
            <optgroup label={t("Cipta baharu")}>
              <option value="new:bill">{t("Jadikan bil berulang")}</option>
              <option value="new:category">{t("Kategori baharu")}</option>
              <option value="new:goal">{t("Tabung baharu")}</option>
            </optgroup>
            <optgroup label={t("Guna rekod sedia ada")}>
              {item.link && !choices.some(o => linkKey(o) === original) &&
                <option value={original}>{t("Pautan tidak tersedia")}</option>}
              {choices.map(o => <option key={linkKey(o)} value={linkKey(o)}>{targetName(o)}</option>)}
            </optgroup>
          </select>
        </label>}
        {target?.kind === "category" && <p>{t("Beberapa item boleh berkongsi kategori. Belanja kategori diagih mengikut turutan item.")}</p>}
        {receipt && <p>{t("Transaksi sudah dipautkan.")}</p>}
        {!draft.integrated && <p>{t("Pilih Bersepadu untuk menyambungkan item.")}</p>}
        <div className="item-fields">
          <label>{t("Nama item")}<input autoComplete="off" maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
          <label>{t("Amaun (MYR)")}<AmountInput value={amount} maxLength={80} inputMode="decimal" onChange={e => setAmount(e.target.value)} /></label>
        </div>
        {target?.kind === "bill" && target.expected && !amountValue(amount)?.eq(target.expected) &&
          <button className="quiet-button" onClick={() => setAmount(target.expected!)}>{t("Ikut amaun bil")} <Money value={target.expected} /></button>}
        {newBill && <>
          <label>{t("Tarikh bil seterusnya")}<input type="date" value={due} min={range.from} max={range.to} onChange={e => setDue(e.target.value)} /></label>
          <label>{t("Kekerapan")}<select value={cadence} onChange={e => setCadence(e.target.value === "YEARLY" ? "YEARLY" : "MONTHLY")}>
            <option value="MONTHLY">{t("Setiap bulan")}</option><option value="YEARLY">{t("Setiap tahun")}</option>
          </select></label>
          <label>{t("Kategori")}<select value={category} onChange={e => setCategory(e.target.value)}>
            {data.categories.map(c => <option key={c.id} value={c.id}>{t.category(c.name, c.id)}</option>)}
            <option value="">{t("Kategori baharu")}</option>
          </select></label>
        </>}
        {newCategory && <label>{t("Nama kategori")}<input autoComplete="off" value={categoryName} maxLength={80} onChange={e => setCategoryName(e.target.value)} /></label>}
        {newGoal && <label>{t("Sasaran (MYR)")}<AmountInput value={goal} maxLength={80} inputMode="decimal" onChange={e => setGoal(e.target.value)} /></label>}
        {exists && <p role="alert">{t("Nama ini sudah digunakan. Pilih rekod sedia ada dalam pilihan item.")}</p>}
        {((newGoal && name.trim().length > 60) || (newBill && name.trim().length > 80) || (newCategory && categoryName.trim().length > 80)) &&
          <p role="alert">{t("Pendekkan nama kepada {0} aksara.", newGoal ? 60 : 80)}</p>}
        {(newBill || newCategory || newGoal) && <p>{t("Rekod baharu hanya dibuat apabila bajet disimpan.")}</p>}
        {!fixed && !saving && !(!draft.integrated && item.link) && <label>{t("Jenis")}
          <select value={kind} onChange={e => setKind(e.target.value)}>
            <option value="">{t("Automatik")}</option><option value="fixed">{t("Tetap")}</option>
            <option value="flexible">{t("Fleksibel")}</option>
            {!receipt && !selection && <option value="saving">{t("Simpanan")}</option>}
          </select>
        </label>}
        <label>{t("Kumpulan")}
          <select value={destination} onChange={e => setDestination(Number(e.target.value))}>
            <option value={-1}>{t("Tanpa kumpulan")}</option>
            {draft.groups.map((g, i) => !g.ungrouped && <option key={i} value={i}>{g.name || t("Kumpulan {0}", i+1)}</option>)}
            {draft.groups.filter(g => !g.ungrouped).length < maxGroups && <option value={-2}>{t("Tambah kumpulan")}</option>}
          </select>
        </label>
        {destination === -2 && <label>{t("Nama kumpulan")}<input autoComplete="off" value={heading} maxLength={100} onChange={e => setHeading(e.target.value)} /></label>}
        {group.categoryId && index !== destination && !selection && !receipt && <p>{t("Item ini tidak lagi mengikut kategori kumpulan asal.")}</p>}
      </section>
    </div>
    <div className="monthly-connect-actions">
      {!receipt && <button className="monthly-discard" onClick={remove}>{t("Buang item")}</button>}
      <button className="quiet-button" onClick={close}>{t("Batal")}</button>
      <button className="button" disabled={!valid} onClick={submit}>{t("Guna dalam draf")}</button>
    </div>
  </Dialog>;
}
