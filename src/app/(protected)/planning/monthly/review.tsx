"use client";

import { useState } from "react";
import { useTranslations } from "@/components/language";
import { amountValue, type MonthlyDraft } from "@/lib/finance/monthly-draft";
import { linkKey, type Projection, type Target } from "@/lib/finance/monthly-projection";
import { Dialog, Money } from "./dialogs";

export function CopyReview({ draft, targets, close, onCopy }: {
  draft: MonthlyDraft; targets: Map<string,Target>; close: () => void; onCopy: (draft: MonthlyDraft) => void;
}) {
  const t = useTranslations();
  const choices = draft.groups.flatMap(group => group.items.map(item => {
    const source = item.link && targets.get(linkKey(item.link));
    const missing = !!item.link && !source;
    const ended = source?.completed || source?.active === false || source?.available === "0.00";
    const revised = source?.kind === "bill" && source.expected && !amountValue(item.amount)?.eq(source.expected) ? source.expected : null;
    return { item, missing, ended, revised };
  }));
  const [skip,setSkip] = useState(() => new Set(choices.filter(c => c.ended || c.missing).map(c => c.item.id)));
  const [prices,setPrices] = useState<Record<string,string>>({});
  const groups = draft.groups.map(g => ({ ...g, items: g.items.filter(i => !skip.has(i.id)).map(i =>
    ({ ...i, amount: prices[i.id] || i.amount, link: i.link && targets.has(linkKey(i.link)) ? i.link : undefined })) })).filter(g => g.items.length);
  return <Dialog title={t("Semak salinan")} connect={t("Pilih item untuk bulan ini")} close={close}>
    <div className="monthly-connect-body copy-list">
      {choices.map(({item,missing,ended,revised}) => <section key={item.id}>
        <label><input type="checkbox" checked={!skip.has(item.id)} onChange={e => {
          const next = new Set(skip);
          if (e.target.checked) next.delete(item.id); else next.add(item.id);
          setSkip(next);
        }} /><span>{item.name}</span><Money value={prices[item.id] || item.amount} /></label>
        {missing ? <p>{t("Pautan tiada. Salin sebagai item manual sahaja.")}</p>
          : ended ? <p>{t("Selesai atau tidak aktif")}</p> : revised && <label>
            <input type="checkbox" checked={!!prices[item.id]} disabled={skip.has(item.id)}
              onChange={e => setPrices({ ...prices,[item.id]: e.target.checked ? revised : "" })} />
            {t("Ikut amaun bil")} <Money value={revised} /></label>}
      </section>)}
    </div>
    <div className="monthly-connect-actions"><button type="button" className="quiet-button" onClick={close}>{t("Batal")}</button>
      <button type="button" className="button" disabled={!groups.length} onClick={() => onCopy({ ...draft,groups })}>{t("Guna dalam draf")}</button></div>
  </Dialog>;
}

export function EndMonth({ report, choice, month, close, submit, busy, error }: {
  report: Projection; choice?: string | null; month: string; close: () => void; submit: (choice: string) => void; busy: boolean; error: string;
}) {
  const t = useTranslations();
  const [next,setNext] = useState("free");
  const figures = [[t("Komitmen"),report.committed],[t("Sudah dibayar"),report.paid],
    [t("Belum dibayar"),report.unpaid],[t("Penjimatan bil"),report.released],
    [t("Baki fleksibel"),report.flexibleLeft],[t("Luar bajet"),report.outside],
    [t("Baki sebenar"),report.recordedBalance],[t("Boleh diperuntukkan"),report.closable]];
  return <Dialog title={choice ? t("Buka semula bulan") : t("Tutup bulan")} connect={month} close={close} busy={busy}>
    <div className="monthly-connect-body"><section>
      <dl className="plan-list">{figures.map(([k,v]) => <div key={k}><dt>{k}</dt><dd><Money value={v} /></dd></div>)}</dl>
      <p>{t("Baki fleksibel dilepaskan. Komitmen tetap dan simpanan yang belum selesai kekal diperuntukkan.")}</p>
      {choice ? <p>{t("Buka semula akan membatalkan peruntukan penutup ini.")}</p> :
        <label>{t("Gunakan lebihan")}
          <select value={next} onChange={e => setNext(e.target.value)}>
            <option value="free">{t("Kekalkan sebagai baki bebas")}</option>
            <option disabled={report.closable === "0.00"} value="carry">{t("Bawa ke bulan hadapan")}</option>
            <option disabled={report.closable === "0.00"} value="save">{t("Tambah sasaran simpanan bulan hadapan")}</option>
          </select>
        </label>}
      <p>{t("Pilihan ini hanya mengubah pelan. Tiada wang dipindahkan.")}</p>
      {error && <p role="alert">{error}</p>}
    </section></div>
    <div className="monthly-connect-actions"><button disabled={busy} className="quiet-button" onClick={close}>{t("Batal")}</button>
      <button disabled={busy} className="button" onClick={() => submit(choice ? "reopen" : next)}>{t("Sahkan")}</button></div>
  </Dialog>;
}
