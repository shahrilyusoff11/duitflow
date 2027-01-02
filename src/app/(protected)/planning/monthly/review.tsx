"use client";

import { useState } from "react";
import { useTranslations } from "@/components/language";
import { amountValue, combineSections, looseItems, maxItems, type MonthlyDraft, type PlanItem } from "@/lib/finance/monthly-draft";
import { monthRange, shiftMonth } from "@/lib/finance/dates";
import { linkKey, type Projection, type Target } from "@/lib/finance/monthly-projection";
import { MonthlyBreakdown } from "@/components/finance/monthly-breakdown";
import { Dialog, Money } from "./dialogs";
import { SurplusDialog, type SurplusDecision } from "./surplus";

export function CopyReview({ previous, month, integrated, salary, targets, close, onCopy }: {
  previous?: MonthlyDraft; month: string; integrated: boolean; salary: string; targets: Map<string,Target>; close: () => void; onCopy: (draft: MonthlyDraft) => void;
}) {
  const t = useTranslations();
  const [additions] = useState(() => {
    const rows = previous?.groups.flatMap(g => g.items) ?? [];
    const used = new Set(rows.flatMap(i => i.link ? [linkKey(i.link)] : []));
    const extra: PlanItem[] = [];
    for (const o of targets.values()) {
      if (used.has(linkKey(o)) || !o.expected || o.available === "0.00") continue;
      if (!(o.kind === "bill" && o.scheduled) && o.kind !== "goal") continue;
      extra.push({ id: crypto.randomUUID(), name: o.name, amount: o.expected, saving: o.kind === "goal",
        paid: false, link: { kind: o.kind, id: o.id } });
    }
    return extra;
  });
  const draft = { salary: previous?.salary || (previous?.integrated === false ? "" : salary), integrated: previous?.integrated ?? integrated,
    groups: [...(previous?.groups ?? []), looseItems(additions)] };
  const choices = draft.groups.flatMap(group => group.items.map(item => {
    const source = item.link && targets.get(linkKey(item.link));
    const missing = !!item.link && !source;
    const ended = source?.completed || source?.active === false || source?.available === "0.00" ||
      (source?.kind === "bill" && !source.scheduled);
    const revised = source?.kind === "bill" && source.expected && !amountValue(item.amount)?.eq(source.expected) ? source.expected : null;
    return { item, missing, ended, revised, source, extra: additions.includes(item) };
  }));
  const [skip,setSkip] = useState(() => new Set(choices.filter(c => c.ended || c.missing || (c.extra &&
    (!draft.integrated || choices.some(row => row !== c && row.item.name.toLowerCase() === c.item.name.toLowerCase())))).map(c => c.item.id)));
  const [prices,setPrices] = useState<Record<string,string>>({});
  const groups = combineSections(draft.groups.map(g => ({ ...g, items: g.items.filter(i => !skip.has(i.id)).map(i =>
    ({ ...i, paid: false, amount: prices[i.id] || i.amount, link: i.link && targets.has(linkKey(i.link)) ? i.link : undefined })) })).filter(g => g.items.length));
  const tooMany = choices.length - skip.size > maxItems;
  return <Dialog title={t("Sediakan bajet bulan ini")} connect={t("Pilih item untuk bulan ini")} close={close}>
    <div className="monthly-connect-body copy-list">
      {previous && <p><strong>{t("Salin daripada {0}", t.month.format(monthRange(shiftMonth(month, -1)).start))}</strong> · {draft.integrated ? t("Bersepadu") : t("Manual")}</p>}
      {choices.map(({item,missing,ended,revised,source,extra}) => <section key={item.id}>
        {extra && <p>{source?.kind === "bill" ? t("Bil") + " · " + source.scheduled : t("Tabung")}</p>}
        <label><input type="checkbox" checked={!skip.has(item.id)} onChange={e => {
          const next = new Set(skip);
          if (e.target.checked) next.delete(item.id); else next.add(item.id);
          setSkip(next);
        }} /><span>{item.name}</span><Money value={prices[item.id] || item.amount} /></label>
        {missing ? <p>{t("Pautan tiada. Salin sebagai item manual sahaja.")}</p>
          : ended ? <p>{t("Selesai, tidak aktif atau tiada jadual bulan ini.")}</p> : revised && <label>
            <input type="checkbox" checked={!!prices[item.id]} disabled={skip.has(item.id)}
              onChange={e => setPrices({ ...prices,[item.id]: e.target.checked ? revised : "" })} />
            {t("Ikut amaun bil")} <Money value={revised} /></label>}
      </section>)}
      {tooMany && <p role="alert">{t("Had nota ialah 24,000 aksara, 40 kumpulan dan 200 item.")}</p>}
    </div>
    <div className="monthly-connect-actions"><button type="button" className="quiet-button" onClick={close}>{t("Batal")}</button>
      <button type="button" className="button" disabled={!groups.length || tooMany} onClick={() => onCopy({ ...draft,groups })}>{t("Guna dalam draf")}</button></div>
  </Dialog>;
}

export function EndMonth({ report, choice, month, goals, close, submit, busy, error }: {
  report: Projection; choice?: string | null; month: string; goals: Target[]; close: () => void;
  submit: (choice: string, deposit?: SurplusDecision["deposit"]) => void; busy: boolean; error: string;
}) {
  const t = useTranslations();
  const [next,setNext] = useState("free");
  if (next === "deposit") return <SurplusDialog month={month} goals={goals} total={report.closable}
    busy={busy} error={error} close={() => setNext("free")} submit={data => submit(data.choice, data.deposit)} />;
  const figures = [[t("Penjimatan bil"),report.released],[t("Luar bajet"),report.outside],
    [t("Baki sebenar"),report.recordedBalance],[t("Boleh diperuntukkan"),report.closable]];
  return <Dialog title={choice ? t("Buka semula bulan") : t("Tutup bulan")} connect={month} close={close} busy={busy}>
    <div className="monthly-connect-body"><section>
      <MonthlyBreakdown plan={report} t={t} />
      <dl className="plan-list">{figures.map(([k,v]) => <div key={k}><dt>{k}</dt><dd><Money value={v} /></dd></div>)}</dl>
      <p>{t("Baki fleksibel dilepaskan. Komitmen tetap dan simpanan yang belum selesai kekal diperuntukkan.")}</p>
      {choice ? <p>{t("Buka semula akan membatalkan peruntukan penutup ini.")}
        {report.surplusSaved !== "0.00" && " " + t("Caruman yang disahkan kekal dalam tabung.")}</p> :
        <label>{t("Gunakan lebihan")}
          <select value={next} onChange={e => setNext(e.target.value)}>
            <option value="free">{t("Kekalkan sebagai baki bebas")}</option>
            <option disabled={report.closable === "0.00"} value="deposit">{t("Simpan lebihan")}</option>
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
