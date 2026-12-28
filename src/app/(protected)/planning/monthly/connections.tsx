"use client";

import { useState } from "react";
import { Icon } from "@/components/icon";
import { useTranslations } from "@/components/language";
import { amountValue, type MonthlyDraft, type PlanGroup } from "@/lib/finance/monthly-draft";
import type { MonthlyView } from "@/lib/finance/monthly-plan";
import { linkKey, suggestLink, type Target } from "@/lib/finance/monthly-projection";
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
  const original = draft.groups[index];
  const [group, setGroup] = useState(original);
  const changed = group.categoryId !== original.categoryId || group.items.some((item, i) => {
    const before = original.items[i].link;
    return before?.kind !== item.link?.kind || before?.id !== item.link?.id;
  });
  const used = new Set<string>();
  draft.groups.forEach((saved, i) => {
    const current = i === index ? group : saved;
    if (current.categoryId) used.add("category:" + current.categoryId);
    for (const item of current.items) if (item.link) used.add(linkKey(item.link));
  });
  const receipts = new Set(data.receipts.map(r => r.itemId));
  const rows = group.items.filter(item => item.name.trim() || item.link || receipts.has(item.id));
  const options = Array.from(targets.values()).filter(o => (o.kind === "goal") === group.saving);
  const manual = t("Manual (tanpa pautan)");
  function choose(id: string, target?: Target) {
    const link = target && { kind: target.kind, id: target.id };
    setGroup({ ...group, items: group.items.map(item => item.id === id ? { ...item, link } : item) });
  }
  return <Dialog title={t("Sambungkan")} connect={group.name.trim() || t("Kumpulan {0}", index + 1)} close={close}>
    <div className="monthly-connect-body">
      {!group.saving && <section>
        <label>
          <strong>{t("Jejak belanja kumpulan")}</strong>
          <select aria-label={t("Jejak belanja kumpulan")} value={group.categoryId ?? ""}
            onChange={e => setGroup({ ...group, categoryId: e.target.value || null })}>
            <option value="">{manual}</option>
            {data.categories.map(c => <option key={c.id} value={c.id}
              disabled={group.categoryId !== c.id && used.has("category:" + c.id)}>{t.category(c.name, c.id)}</option>)}
          </select>
        </label>
        <p>{draft.integrated ? t("Belanja kategori ini mengisi item tanpa pautan sendiri mengikut turutan.")
          : t("Bandingkan jumlah belanja satu kategori dengan bajet kumpulan ini.")}</p>
      </section>}
      {draft.integrated && <section>
        <strong>{t("Sambungkan item")}</strong>
        <p>{!rows.length ? t("Taip nama item dahulu untuk menyambungkannya.")
          : !group.saving ? t("Pilih kategori, bil atau hutang. Setiap pautan hanya boleh digunakan sekali sebulan.")
          : options.length ? t("Pilih tabung untuk menjejak caruman setiap item.")
          : t("Tambah tabung di Perancangan untuk mula menjejak simpanan.")}</p>
        {rows.map((item, i) => {
          const name = item.name.trim() || String(i + 1);
          const selected = item.link && linkKey(item.link);
          const receipt = receipts.has(item.id);
          const choices = options.filter(o => linkKey(o) === selected || !used.has(linkKey(o)));
          const suggestion = !selected && !group.categoryId && !receipt
            ? suggestLink(item, group.saving, choices.filter(o => o.available !== "0.00" &&
              (o.kind !== "bill" || o.due?.startsWith(data.month)))) : undefined;
          return <div className="monthly-connect-row" key={item.id}>
            <div><b>{name}</b><Money value={amountValue(item.amount)?.toFixed(2) ?? null} /></div>
            {receipt ? <p><Icon name="receipt" size={15} /> {t("Transaksi sudah dipautkan.")}</p> :
              <select aria-label={t("Sambungkan item {0}", name)} value={selected ?? ""}
                disabled={!selected && !choices.length} onChange={e => choose(item.id, targets.get(e.target.value))}>
                <option value="">{group.categoryId ? t("Ikut kategori kumpulan") : manual}</option>
                {selected && !targets.has(selected) && <option value={selected}>{t("Pautan tidak tersedia")}</option>}
                {choices.map(o => <option key={linkKey(o)} value={linkKey(o)}>{targetName(o)}</option>)}
              </select>}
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
