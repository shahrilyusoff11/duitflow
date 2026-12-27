"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "@/components/language";
import { AmountInput, useAmountsHidden } from "@/components/finance/privacy";
import { useFormReady } from "@/components/finance/use-form-ready";
import { Icon } from "@/components/icon";
import { monthRange, shiftMonth } from "@/lib/finance/dates";
import { ledgerHref, monthDates } from "@/lib/finance/ledger-links";
import { Decimal } from "@/lib/finance/money";
import { maxGroups, maxItems, summarizePlan, amountValue, type MonthlyDraft, type PlanGroup, type PlanItem } from "@/lib/finance/monthly-draft";
import type { MonthlyView } from "@/lib/finance/monthly-plan";
import { linkKey, projectMonth, suggestLink, type Target } from "@/lib/finance/monthly-projection";
import { monthlyAction } from "./actions";
import { Money, PasteDialog, PaymentDialog, type Payment } from "./dialogs";
import "./monthly.css";

function blank(id: string = crypto.randomUUID()): PlanItem {
  return { id, name: "", amount: "", paid: false };
}
function group(name: string, item: PlanItem): PlanGroup {
  return { name, saving: false, categoryId: null, items: [item] };
}
const filled = (i: PlanItem) => !!(i.name.trim() || i.amount.trim() || i.paid);

function useDraftGuard(dirty: boolean, warning: string) {
  useEffect(() => {
    if (!dirty) return;
    function leave(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = true; }
    function navigate(e: MouseEvent) {
      if (!(e.target instanceof Element) || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const link = e.target.closest("a");
      if (link && !link.target && !link.hash.startsWith("#monthly-") && !window.confirm(warning)) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    window.addEventListener("beforeunload", leave);
    document.addEventListener("click", navigate, true);
    return () => {
      window.removeEventListener("beforeunload", leave);
      document.removeEventListener("click", navigate, true);
    };
  }, [dirty, warning]);
}

type Props = { data: MonthlyView; today: string };
export function MonthlyPlanner(props: Props) {
  // A pasted heading can suggest a different month. Carry the note in memory
  // only until that month's review opens. Never put financial text in a URL.
  const [incoming, setIncoming] = useState<{ month: string; text: string }>();
  const [saved, setSaved] = useState("");
  const { month, revision } = props.data;
  return <Editor key={month + revision} {...props} initial={incoming?.month === month ? incoming.text : ""}
    carry={setIncoming} clear={() => { setIncoming(undefined); setSaved(""); }}
    saved={saved === month} onSave={() => { setIncoming(undefined); setSaved(month); }} />;
}

function Editor({ data, today, initial, carry, clear, onSave, saved }: Props & {
  initial: string; carry: (value: { month: string; text: string }) => void;
  clear: () => void; onSave: () => void; saved: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const ready = useFormReady();
  const hidden = useAmountsHidden();
  const { month, revision, previous, categories, receipts } = data;
  const original = data.draft ?? { salary: "", groups: [group(t("Komitmen"), blank("first"))] };
  const [draft, setDraft] = useState<MonthlyDraft>(original);
  const [dirty, setDirty] = useState(false);
  const [copiedRevision, setCopied] = useState<string>();
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const [paste, setPaste] = useState(!!initial);
  const [payment, setPayment] = useState<Payment>();
  const summary = !dirty && data.summary ? data.summary : summarizePlan(draft, data);
  const report = draft.integrated ? (!dirty && data.projection ? data.projection : projectMonth(draft, data.activity)) : null;
  const free = report && !summary.invalid ? report.projected : summary.remaining;
  const targets: Target[] = [...data.targets, ...categories.map(c => ({ ...c, kind: "category" as const, version: 0 }))];
  const used = new Set(draft.groups.flatMap(g => [
    ...(g.categoryId ? ["category:" + g.categoryId] : []),
    ...g.items.flatMap(i => i.link ? [linkKey(i.link)] : []),
  ]));
  const targetName = (target: Target) => {
    const label = target.kind === "category" ? t("Kategori") : target.kind === "debt" ? t("Hutang")
      : target.kind === "bill" ? t("Bil") : t("Tabung") + (target.telegram ? " Telegram" : " Web");
    return label + " · " + (target.kind === "category" ? t.category(target.name, target.id) : target.name);
  };
  const warning = t("Tinggalkan draf tanpa menyimpan perubahan?");
  useDraftGuard(dirty, warning);
  useEffect(() => {
    if (error && !payment) document.querySelector(".monthly-save")?.scrollIntoView({ block: "center" });
  }, [error, payment]);
  const label = (value: string) => t.month.format(monthRange(value).start);
  const count = draft.groups.reduce((n, g) => n + g.items.length, 0);
  const hasEntries = !!draft.salary || draft.groups.some(g => g.items.some(filled));
  function go(target: string, text?: string) {
    if (target === month || !/^(?:20\d\d|2100)-(0[1-9]|1[0-2])$/.test(target) || (dirty && !window.confirm(warning))) return;
    clear();
    if (text) carry({ month: target, text });
    start(() => router.push("/planning?tab=monthly&month=" + target));
  }
  function change(next: MonthlyDraft) {
    clear();
    setDirty(true);
    setError("");
    setDraft(next);
  }
  function update(index: number, patch: Partial<PlanGroup>) {
    change({ ...draft, groups: draft.groups.map((g, i) => i === index ? { ...g, ...patch } : g) });
  }
  function move(index: number, step: number) {
    const groups = [...draft.groups];
    groups.splice(index + step, 0, ...groups.splice(index, 1));
    change({ ...draft, groups });
  }
  function add(index?: number) {
    if (count >= maxItems) return;
    const item = blank();
    if (index === undefined) change({ ...draft, groups: [...draft.groups, group("", item)] });
    else update(index, { items: [...draft.groups[index].items, item] });
    requestAnimationFrame(() => document.getElementById(index === undefined ? "monthly-group-" + draft.groups.length : "monthly-item-" + item.id)?.focus());
  }
  function apply(note: MonthlyDraft, target: string, text: string) {
    if (month !== target) return go(target, text);
    const same = note.groups.some(g => draft.groups.some(existing => existing.saving === g.saving &&
      existing.name.trim().toLowerCase() === g.name.trim().toLowerCase() &&
      g.items.some(item => existing.items.some(line => line.name.trim().toLowerCase() === item.name.trim().toLowerCase()
        && amountValue(line.amount)?.eq(item.amount)))));
    if (same && !window.confirm(t("Nama dan amaun yang sama sudah ada dalam kumpulan ini. Tambah juga sebagai item berasingan?"))) return;
    const groups = [...draft.groups.filter(g => g.items.some(filled)), ...note.groups];
    setPaste(false);
    clear();
    if (groups.length > maxGroups || groups.flatMap(g => g.items).length > maxItems) {
      setError(t("Had nota ialah 24,000 aksara, 40 kumpulan dan 200 item."));
      return;
    }
    change({ ...draft, salary: note.salary || draft.salary, groups });
  }
  function send(action: "save" | "matches" | "pay" | "remove", fields: object, selected?: Omit<Payment, "matches">) {
    if (busy) return;
    setError("");
    clear();
    start(async () => {
      try {
        const result = await monthlyAction(action, { month, revision, ...fields });
        if (result.error) setError(result.error);
        else if (selected && result.matches) setPayment({ ...selected, matches: result.matches });
        else if (result.saved) onSave();
      } catch { setError(t("Sambungan terganggu. Sila cuba lagi.")); }
    });
  }
  function save() {
    const groups = draft.groups.map(g => ({ ...g, items: g.items.filter(filled)
      .map(i => i.id === "first" ? { ...i, id: crypto.randomUUID() } : i) })).filter(g => g.items.length);
    if (!groups.length && revision) {
      if (window.confirm(t("Padam bajet {0}? Semua transaksi kekal dalam rekod.", label(month)))) send("remove", {});
      return;
    }
    if (!groups.length || summary.invalid || groups.some(g => !g.name.trim() || g.items.some(i => !i.name.trim()))) {
      return setError(t("Namakan setiap kumpulan dan masukkan sekurang-kurangnya satu item dengan nama dan amaun yang sah."));
    }
    send("save", { draft: { ...draft, salary: draft.salary.trim(), groups }, copiedRevision });
  }
  return <div className="monthly">
    <fieldset disabled={!ready || busy}>
      <div className="monthly-toolbar">
        <div className="monthly-month">
          <button aria-label={t("Bulan sebelumnya")} disabled={month === "2000-01"} onClick={() => go(shiftMonth(month, -1))}><Icon name="arrow" /></button>
          <label><span>{label(month)}</span><Icon name="calendar" size={17} />
            <input type="month" aria-label={t("Bulan bajet")} min="2000-01" max="2100-12" value={month}
              onClick={e => e.currentTarget.showPicker?.()} onChange={e => go(e.target.value)} /></label>
          <button aria-label={t("Bulan seterusnya")} disabled={month === "2100-12"} onClick={() => go(shiftMonth(month, 1))}><Icon name="arrow" /></button>
        </div>
        <div className="plan-buttons">
          {previous && !dirty && <button className="quiet-button" onClick={() => { setCopied(previous.revision); change(previous.draft); }}>
            <Icon name="undo" size={16} />{t("Salin daripada {0}", label(shiftMonth(month, -1)))}</button>}
          <button className="quiet-button" onClick={() => setPaste(true)}><Icon name="book" size={17} />{t("Tampal dari Notes")}</button>
        </div>
      </div>
      <div className="monthly-mode">
        <div role="group" aria-label={t("Mod bajet")}>
          <button aria-pressed={!draft.integrated} onClick={() => { if (draft.integrated) change({ ...draft, integrated: false }); }}>
            <Icon name="book" size={16} />{t("Manual")}</button>
          <button aria-pressed={!!draft.integrated} onClick={() => { if (!draft.integrated) change({ ...draft, integrated: true }); }}>
            <Icon name="net" size={16} />{t("Bersepadu")}</button>
        </div>
        <p>{report ? t("Pilih pautan untuk setiap item. Selepas disimpan, Dashboard dan Telegram menggunakan pelan ini untuk bulan ini.")
          : t("Catatan peribadi. Pelan ini tidak mengubah anggaran Dashboard atau Telegram.")}</p>
      </div>
      <div className="monthly-compact" data-negative={free?.startsWith("-")}>
        <a href="#monthly-summary"><span>{report ? t("Baki bebas dijangka") : t("Baki gaji")}{dirty && " *"}</span>
          <b><Money value={free} /></b><Icon name="down" size={14} /></a>
        <button className="button" disabled={!dirty} onClick={save}>{t("Simpan")}</button>
      </div>
      <div className="plan-columns">
        <div className="plan-stack">
          <div className="monthly-intro">
            <label>{t("Gaji bersih")} <span>RM <AmountInput aria-label={t("Gaji bersih (MYR)")} inputMode="decimal" maxLength={80} value={draft.salary}
              aria-invalid={!!draft.salary.trim() && !amountValue(draft.salary)} placeholder="0.00" onChange={e => change({ ...draft, salary: e.target.value })} /></span></label>
            <p>{t("Taip terus dalam senarai. Tekan Enter selepas amaun untuk baris baharu.")}</p>
            {report && !draft.salary && <p>{t("Tanpa gaji di sini, anggaran menggunakan Pelan gaji atau pendapatan direkod.")} <Money value={report.salary} /></p>}
          </div>
          {draft.groups.map((g, index) => {
            const lines = g.items.map(item => receipts.find(r => r.itemId === item.id));
            const linked = lines.some(Boolean);
            const category = categories.find(c => c.id === g.categoryId);
            const progress = report?.groups[index];
            const actual = progress?.actual ?? summary.comparisons[index].actual;
            const remaining = progress?.difference ?? summary.comparisons[index].remaining;
            function edit(id: string, patch: Partial<PlanItem>) {
              update(index, { items: g.items.map(i => i.id === id ? { ...i, ...patch } : i) });
            }
            return <section key={index} className="monthly-sheet account-card" data-saving={g.saving}>
              <header>
                <input id={"monthly-group-" + index} aria-label={t("Nama kumpulan {0}", index + 1)} value={g.name}
                  placeholder={t("Nama kumpulan")} maxLength={100} onChange={e => update(index, { name: e.target.value })} />
                <button className="monthly-icon up" aria-label={t("Naikkan kumpulan {0}", index + 1)} disabled={!index} onClick={() => move(index, -1)}><Icon name="down" size={16} /></button>
                <button className="monthly-icon" aria-label={t("Turunkan kumpulan {0}", index + 1)} disabled={index === draft.groups.length - 1} onClick={() => move(index, 1)}><Icon name="down" size={16} /></button>
                <button className="monthly-icon" aria-label={t("Buang kumpulan {0}", index + 1)} disabled={linked} onClick={() => {
                  if (!g.items.some(filled) || window.confirm(t("Buang kumpulan ini bersama semua itemnya?")))
                    change({ ...draft, groups: draft.groups.filter((_, k) => k !== index) });
                }}><Icon name="close" /></button>
              </header>
              <div className="monthly-options">
                <select aria-label={t("Jenis kumpulan {0}", index + 1)} value={g.saving ? "saving" : "expense"} disabled={linked}
                  onChange={e => update(index, { saving: e.target.value === "saving", categoryId: null,
                    items: g.items.map(i => ({ ...i, link: undefined })) })}>
                  <option value="expense">{t("Komitmen")}</option><option value="saving">{t("Simpanan")}</option>
                </select>
                {!g.saving && <select aria-label={t("Banding dengan kategori {0}", index + 1)} value={g.categoryId ?? ""}
                  onChange={e => update(index, { categoryId: e.target.value || null })}>
                  <option value="">{t("Banding dengan kategori…")}</option>
                  {categories.map(c => <option key={c.id} value={c.id} disabled={g.categoryId !== c.id && used.has("category:" + c.id)}>{t.category(c.name, c.id)}</option>)}
                </select>}
              </div>
              {g.items.map((item, j) => {
                const receipt = lines[j];
                const name = item.name || String(j + 1);
                const recordLabel = receipt ? t("Urus pautan {0}", name) : t("Rekod bayaran {0}", name);
                const line = progress?.items[j];
                const checked = line?.checked ?? item.paid;
                const selected = item.link && linkKey(item.link);
                const target = targets.find(o => linkKey(o) === selected);
                const native = item.link && item.link.kind !== "category";
                const choices = targets.filter(o => (o.kind === "goal") === g.saving &&
                  (linkKey(o) === selected || !used.has(linkKey(o))));
                const suggested = report && !item.link && !g.categoryId && !receipt && filled(item)
                  ? suggestLink(item, g.saving, choices.filter(o => (o.kind !== "bill" || o.due?.startsWith(month)) && o.available !== "0.00"))
                  : undefined;
                const choose = (option?: Target) => edit(item.id, { link: option ? { kind: option.kind, id: option.id } : undefined });
                return <div key={item.id} className="monthly-line" data-paid={checked}>
                  <input type="checkbox" checked={checked} disabled={!!receipt || line?.tracked}
                    aria-label={g.saving ? t("Sudah disimpan {0}", name) : t("Sudah dibayar {0}", name)}
                    onChange={e => edit(item.id, { paid: e.target.checked })} />
                  <input id={"monthly-item-" + item.id} value={item.name} maxLength={120} placeholder={t("Nama item")}
                    aria-label={t("Nama item {0}", j + 1)} onChange={e => edit(item.id, { name: e.target.value })}
                    onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) document.getElementById("monthly-amount-" + item.id)?.focus(); }} />
                  <span className="monthly-amount"><span>RM</span><AmountInput id={"monthly-amount-" + item.id} aria-label={t("Amaun {0}", name)}
                    aria-invalid={!!item.amount && !amountValue(item.amount)} inputMode="decimal" placeholder="0.00" maxLength={80}
                    onChange={e => edit(item.id, { amount: e.target.value })} value={item.amount}
                    onKeyDown={e => {
                      if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                      if (g.items[j + 1]) document.getElementById("monthly-item-" + g.items[j + 1].id)?.focus();
                      else if (filled(item)) add(index);
                    }} /></span>
                  <button className="monthly-icon" aria-label={t("Buang item {0}", name)} disabled={!!receipt}
                    onClick={() => update(index, { items: g.items.filter(i => i.id !== item.id) })}><Icon name="close" size={16} /></button>
                  {!report && native && <div className="monthly-source"><span>{t("Pautan dijeda dalam mod Manual.")}</span></div>}
                  {report && !receipt && <div className="monthly-source">
                    <select aria-label={t("Pautan {0}", name)} value={selected ?? ""}
                      onChange={e => choose(choices.find(o => linkKey(o) === e.target.value))}>
                      <option value="">{g.categoryId ? t("Ikut kategori kumpulan") : t("Pilih pautan…")}</option>
                      {selected && !target && <option value={selected}>{t("Pautan tidak tersedia")}</option>}
                      {choices.map(o => <option key={linkKey(o)} value={linkKey(o)}>{targetName(o)}</option>)}
                    </select>
                    {suggested && <button type="button" onClick={() => choose(suggested)}>
                      <Icon name="sparkle" size={14} />{t("Cadangan")} · {targetName(suggested)}</button>}
                    {line?.tracked && !line.shared && <span>{t("Sebenar")} <b><Money value={line.actual} /></b></span>}
                    {native && target && !checked && month <= today.slice(0, 7) && (target.kind === "bill" && !target.due?.startsWith(month)
                      ? <Link className="text-link" href="/bills">{t("Semak jadual bil")}</Link>
                      : target.available !== "0.00" && <button type="button" disabled={dirty} onClick={() =>
                        setPayment({ item, categoryId: null, matches: [], source: target, left: line?.left })}>
                        <Icon name="plus" size={14} />{g.saving ? t("Tambah simpanan") : t("Rekod bayaran")}</button>)}
                  </div>}
                  {revision && !g.saving && !native && (receipt || (!line?.tracked && month <= today.slice(0, 7))) && <div className="monthly-record">
                    {receipt && (receipt.amount ? <Link href={"/transactions/" + receipt.id} className="text-link">
                      <Money value={receipt.amount} /></Link> : <span>{t("Tiada dalam belanja bulan ini.")}</span>)}
                    <button aria-label={recordLabel} disabled={dirty} onClick={() => receipt ? setPayment({ item, categoryId: g.categoryId, matches: [] })
                      : send("matches", { itemId: item.id }, { item, categoryId: g.categoryId })}>
                      <Icon name="receipt" size={14} />{receipt ? t("Urus pautan") : t("Rekod bayaran")}</button>
                  </div>}
                </div>;
              })}
              <footer>
                <button disabled={count >= maxItems} onClick={() => add(index)}><Icon name="plus" size={16} />{t("Tambah item")}</button>
                <strong>{t("Subtotal")} <Money value={summary.subtotals[index]} /></strong>
              </footer>
              {(category || linked || report) && <div className="monthly-actual">
                <span>{report ? t("Sebenar") : t("Belanja direkod")} <b><Money value={actual} /></b></span>
                <span data-negative={remaining.startsWith("-")}>{t("Baki bajet")} <b><Money value={remaining} /></b></span>
              </div>}
            </section>;
          })}
          <button className="quiet-button monthly-add" disabled={draft.groups.length >= maxGroups || count >= maxItems}
            onClick={() => add()}><Icon name="plus" />{t("Tambah kumpulan")}</button>
          <small>{report ? t("Tanda item berpaut ikut rekod sebenar. Belanja kategori kumpulan mengisi item tanpa pautan mengikut turutan.")
            : t("Tanda semak hanya mengemas kini senarai. Simpan bajet untuk merekod atau memautkan bayaran.")}</small>
        </div>
        <aside className="monthly-aside">
          <section className="account-card monthly-summary" id="monthly-summary">
            <div className="monthly-balance" data-negative={free?.startsWith("-")}>
              <h2>{report ? t("Baki bebas dijangka") : t("Baki gaji")}</h2>
              <strong aria-live="polite"><Money value={free} /></strong>
              {report && <div>{t("Baki dirancang")} · <Money value={report.free} /></div>}
              {summary.percent && !hidden && <>
                <div className="monthly-meter"><div style={{ width: new Decimal(summary.percent).clamp(0, 100).toFixed(2) + "%" }} /></div>
                <div>{t("{0}% diperuntukkan", summary.percent)} · {free?.startsWith("-") ? t("Bajet defisit")
                  : free === "0.00" ? t("Bajet seimbang") : t("Bajet positif")}</div>
              </>}
              {!summary.percent && (!report || summary.invalid) && <div>{summary.invalid ? t("Semak amaun yang ditanda.") : t("Isi gaji untuk melihat baki.")}</div>}
            </div>
            <dl className="plan-list">
              <div><dt>{t("Komitmen")}</dt><dd><Money value={summary.commitments} /></dd></div>
              <div><dt>{t("Simpanan")}</dt><dd><Money value={summary.savings} /></dd></div>
              <div><dt>{t("Jumlah diperuntukkan")}</dt><dd><Money value={summary.total} /></dd></div>
            </dl>
            <h3>{t("Senarai semak")}</h3>
            <dl className="plan-list">
              <div><dt>{t("Sudah dibayar")}</dt><dd><Money value={report?.paid ?? summary.paid} /></dd></div>
              <div><dt>{t("Belum dibayar")}</dt><dd><Money value={report?.unpaid ?? summary.outstanding} /></dd></div>
              {report && <>
                <div><dt>{t("Lebihan belanja")}</dt><dd><Money value={report.over} /></dd></div>
                <div><dt>{t("Luar bajet")}</dt><dd><Money value={report.outside} /></dd></div>
              </>}
            </dl>
            {report && !dirty && <Link className="monthly-ledger" href={"/dashboard?month=" + month + "&report=monthly#monthly-report"}>{t("Laporan bulanan")}<Icon name="arrow" size={16} /></Link>}
            <Link className="monthly-ledger" prefetch={false} href={ledgerHref({ ...monthDates(month), type: "EXPENSE" })}>
              {t("Belanja direkod")} <b><Money value={data.totalSpent} /></b><Icon name="arrow" size={16} /></Link>
          </section>
          <div className="monthly-save">
            {error && !payment && <div role="alert" className="form-error">{error}</div>}
            <div role="status">{busy ? t("Sila tunggu…") : dirty ? t("Simulasi · Belum disimpan") : saved ? t("Perubahan disimpan.") : ""}</div>
            <div className="plan-buttons">
              {dirty && <button className="quiet-button" onClick={() => {
                setDraft(original); setCopied(undefined); setDirty(false); setError(""); clear();
              }}>{t("Batal")}</button>}
              <button className="button" disabled={!dirty} onClick={save}>{t("Simpan bajet")}</button>
            </div>
          </div>
        </aside>
      </div>
    </fieldset>
    {paste && <PasteDialog initial={initial} month={month} hasEntries={hasEntries} close={() => { setPaste(false); clear(); }} apply={apply} />}
    {payment && <PaymentDialog data={data} today={today} payment={payment} busy={busy} error={error}
      close={() => { setPayment(undefined); setError(""); }} submit={fields => send("pay", { itemId: payment.item.id, ...fields })} />}
  </div>;
}
