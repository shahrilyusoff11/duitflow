"use client";
import { calendarPeriod, inPeriod } from "@/lib/finance/budget-period";

import { useAmountsHidden } from "@/components/finance/privacy";
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useTranslations } from "@/components/language";
import { amountValue, isSaving, type MonthlyDraft, type PlanGroup } from "@/lib/finance/monthly-draft";
import type { MonthlyView } from "@/lib/finance/monthly-plan";
import { projectMonth, spendingType, linkKey, suggestLink, type Target } from "@/lib/finance/monthly-projection";
import { Dialog, Money } from "./dialogs";

type Props = {
  data: MonthlyView; draft: MonthlyDraft; index: number;
  targets: Map<string, Target>; targetName: (target: Target) => string;
  apply: (group: PlanGroup) => void; close: () => void;
};

// Stage only the open group. Cancel, Escape and closing the dialog leave
// the editor (including its existing unsaved changes) untouched.
export function ConnectionsDialog({ data, draft, index, targets, targetName, apply, close }: Props) {
  const t = useTranslations();
  const [keep,setKeep] = useState(new Set<string>());
  const hidden=useAmountsHidden();
  const original = draft.groups[index];
  const [group, setGroup] = useState(original);
  const changed = group.categoryId !== original.categoryId || group.items.some((item, i) => {
    const before = original.items[i].link;
    return original.items[i].amount !== item.amount || original.items[i].spendingType !== item.spendingType || original.items[i].paid !== item.paid || before?.kind !== item.link?.kind || before?.id !== item.link?.id;
  });
  const groupCategories = new Set<string>();
  const used = new Set<string>();
  draft.groups.forEach((saved, i) => {
    const current = i === index ? group : saved;
    if (current.categoryId) groupCategories.add(current.categoryId);
    for (const item of current.items) if (item.link && item.link.kind !== "category") used.add(linkKey(item.link));
  });
  const receipts = new Set(data.receipts.map(r => r.itemId));
  const rows = group.items.filter(item => !item.create && (item.name.trim() || item.link || receipts.has(item.id)));
  const options = Array.from(targets.values());
  const manual = t("Manual (tanpa pautan)");
  function choose(id: string, target?: Target) {
    const link = target && { kind: target.kind, id: target.id };
    setGroup({ ...group, items: group.items.map(item => item.id === id ? { ...item, link, paid: link ? false : original.items.find(row => row.id === item.id)?.paid ?? item.paid } : item) });
  }
  const preview=projectMonth({...draft,groups:draft.groups.map((g,i)=>i===index?group:g)},data.activity).groups[index];
  return <Dialog title={t("Kategori dikongsi")} connect={group.name.trim() || t("Kumpulan {0}", index + 1)} close={close}>
    <div className="monthly-connect-body">
      {!group.saving && <section>
        <label>
          <strong>{t("Kategori dikongsi")}</strong>
          <select aria-label={t("Jejak belanja kumpulan")} value={group.categoryId ?? ""}
            onChange={e => setGroup({ ...group, categoryId: e.target.value || null })}>
            <option value="">{manual}</option>
            {data.categories.map(c => <option key={c.id} value={c.id}
              disabled={group.categoryId !== c.id && groupCategories.has(c.id)}>{t.category(c.name, c.id)}</option>)}
          </select>
        </label>
        <p>{draft.integrated ? hidden ? t("Belanja kategori diagih mengikut turutan item.") : t("Kategori digunakan mengikut turutan. Contohnya, RM125 mengisi item pertama RM100 dan item kedua RM25.")
          : t("Bandingkan jumlah belanja satu kategori dengan bajet kumpulan ini.")}</p>
      </section>}
      {draft.integrated && <section>
        {group.categoryId && <div><strong>{t("Pratonton agihan")}</strong>
          {preview.items.filter(row=>row.shared).map(row=><p key={row.id}>{row.name} · <Money value={row.actual}/> / <Money value={row.planned}/></p>)}</div>}
        <strong>{t("Jejak item ini")}</strong>
        <p>{!rows.length ? t("Taip nama item dahulu untuk menyambungkannya.")
          : !group.saving ? t("Beberapa item boleh berkongsi kategori. Belanja kategori diagih mengikut turutan item.")
          : options.length ? t("Pilih tabung untuk menjejak caruman setiap item.")
          : t("Tambah tabung di Perancangan untuk mula menjejak simpanan.")}</p>
        {rows.map((item, i) => {
          const saving = isSaving(group, item);
          const name = item.name.trim() || String(i + 1);
          const selected = item.link && linkKey(item.link);
          const receipt = receipts.has(item.id);
          const target = selected ? targets.get(selected) : null;
          const bill = target?.kind === "bill" ? target : null;
          const mismatch = bill?.expected && !amountValue(item.amount)?.eq(bill.expected);
          const patch = (fields: Partial<typeof item>) => setGroup({ ...group, items: group.items.map(row => row.id === item.id ? { ...row, ...fields } : row) });
          const choices = options.filter(o => (o.kind === "goal") === saving && (linkKey(o) === selected ||
            (o.kind === "category" ? o.id !== group.categoryId : !used.has(linkKey(o)))));
          const suggestion = !selected && !group.categoryId && !receipt
            ? suggestLink(item, saving, choices.filter(o => o.available !== "0.00" &&
              (o.kind !== "bill" || !!o.scheduled))) : undefined;
          return <div className="monthly-connect-row" key={item.id}>
            <div><b>{name}</b><Money value={amountValue(item.amount)?.toFixed(2) ?? null} /></div>
            {receipt ? <p><Icon name="receipt" size={15} /> {t("Transaksi sudah dipautkan.")}</p> :
              <select aria-label={t("Sambungkan item {0}", name)} value={selected ?? ""}
                disabled={!selected && !choices.length} onChange={e => choose(item.id, targets.get(e.target.value))}>
                <option value="">{group.categoryId && !saving ? t("Ikut kategori kumpulan") : manual}</option>
                {selected && !targets.has(selected) && <option value={selected}>{t("Pautan tidak tersedia")}</option>}
                {choices.map(o => <option key={linkKey(o)} value={linkKey(o)}>{targetName(o)}</option>)}
              </select>}
            {bill && !inPeriod(draft.cycle ?? calendarPeriod(data.month), bill.due) && <p>{bill.completed ? t("Ansuran tamat") : !bill.active ? t("Bil dijeda") : t("Semak jadual bil")}</p>}
            {bill && mismatch && !keep.has(item.id + bill.id) && <div className="budget-difference">
              <span>{t("Amaun bil")} <Money value={bill.expected!} /> · {t("Beza")} <Money value={amountValue(item.amount)?.minus(bill.expected!).abs().toFixed(2) ?? null} /></span>
              <button type="button" onClick={() => patch({ amount: bill.expected! })}>{t("Ikut amaun bil")}</button>
              <button type="button" onClick={() => setKeep(new Set([...keep,item.id + bill.id]))}>{t("Kekalkan bajet")}</button>
            </div>}
            {!saving && <details className="allocation-type">
              <summary>{t("Jenis")} · {spendingType(item, !!group.categoryId) === "fixed" ? t("Tetap") : t("Fleksibel")}</summary>
              {bill || target?.kind === "debt" ? <p>{t("Bil dan hutang mengikut rekod bayaran.")}</p> :
                <select aria-label={t("Jenis peruntukan {0}",name)} value={item.spendingType ?? ""}
                  onChange={e => patch({ spendingType: e.target.value === "fixed" ? "fixed" : e.target.value === "flexible" ? "flexible" : undefined })}>
                  <option value="">{t("Automatik")}</option><option value="fixed">{t("Tetap")}</option><option value="flexible">{t("Fleksibel")}</option>
                </select>}
              <p>{t("Baki fleksibel kekal hingga akhir bulan. Lebihan bil dilepaskan apabila selesai.")}</p>
            </details>}
            {suggestion && <button type="button" onClick={() => choose(item.id, suggestion)}>
              <Icon name="sparkle" size={15} />{t("Cadangan")} · {targetName(suggestion)}
            </button>}
          </div>;
        })}
      </section>}
    </div>
    <div className="monthly-connect-actions">
      <button type="button" className="quiet-button" onClick={close}>{t("Batal")}</button>
      <button type="button" className="button" disabled={!changed} onClick={() => apply(group)}>
        {t("Guna dalam draf")}<Icon name="check" size={16} />
      </button>
    </div>
  </Dialog>;
}
