"use client";

import { MonthlyBreakdown } from "@/components/finance/monthly-breakdown";
import { FinanceRefresh } from "@/components/finance/finance-refresh";
import { CopyReview, EndMonth } from "./review";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useMemo, useState, useTransition } from "react";
import { useTranslations } from "@/components/language";
import { AmountInput, useAmountsHidden } from "@/components/finance/privacy";
import { useFormReady } from "@/components/finance/use-form-ready";
import { Icon } from "@/components/icon";
import { monthRange, shiftMonth } from "@/lib/finance/dates";
import { ledgerHref } from "@/lib/finance/ledger-links";
import { calendarPeriod, cycleChanges, inPeriod, periodDates, regularCycle, suggestCycle, validCycle } from "@/lib/finance/budget-period";
import { CycleFields, suggestedStart } from "./cycle";
import { Decimal } from "@/lib/finance/money";
import { combineSections, isSaving, looseItems, moveItem, maxGroups, maxItems, summarizePlan, amountValue, filled, monthlyEdits,
  type MonthlyDraft, type PlanGroup, type PlanItem } from "@/lib/finance/monthly-draft";
import type { MonthlyView } from "@/lib/finance/monthly-plan";
import { linkKey, projectMonth, spendingType, suggestCreation, suggestItem, type Target } from "@/lib/finance/monthly-projection";
import { monthlyAction, previewCycle } from "./actions";
import { ConnectionsDialog } from "./connections";
import { ItemOptions } from "./item-options";
import { Dialog, ConfirmDialog, Money, PasteDialog, PaymentDialog, type Confirmation, type Payment } from "./dialogs";
import "./monthly.css";

function blank(id: string = crypto.randomUUID()): PlanItem {
  return { id, name: "", amount: "", paid: false };
}
function group(name: string, item: PlanItem): PlanGroup {
  return { name, saving: false, categoryId: null, items: [item] };
}
function useDraftGuard(dirty: boolean, busy: boolean, request: (proceed: () => void) => void) {
  const router = useRouter();
  const follow = useEffectEvent((link: HTMLAnchorElement, url: URL) => {
    if (busy) return;
    request(() => {
      link.closest("dialog")?.close();
      router.push(url.href);
    });
  });
  useEffect(() => {
    if (!dirty) return;
    // Browsers own the reload/close warning. In-app navigation uses our dialog.
    function leave(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = true; }
    function navigate(e: MouseEvent) {
      if (e.defaultPrevented || !(e.target instanceof Element) || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const link = e.target.closest("a");
      if (!link?.href || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const url = new URL(link.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
      e.preventDefault();
      e.stopPropagation();
      follow(link, url);
    }
    window.addEventListener("beforeunload", leave);
    document.addEventListener("click", navigate, true);
    return () => {
      window.removeEventListener("beforeunload", leave);
      document.removeEventListener("click", navigate, true);
    };
  }, [dirty]);
}

type Props = { data: MonthlyView; today: string; arrival?: "today" | "edit"; closeCycle?: boolean };
type Incoming = { month: string; text: string; integrated: boolean };
export function MonthlyPlanner(props: Props) {
  // A pasted heading can suggest a different month. Carry the note in memory
  // only until that month's review opens. Never put financial text in a URL.
  const [incoming, setIncoming] = useState<Incoming>();
  const [saved, setSaved] = useState("");
  const { month, revision } = props.data;
  return <Editor key={month + revision} {...props} initial={incoming?.month === month ? incoming : undefined}
    carry={setIncoming} clear={() => { setIncoming(undefined); setSaved(""); }}
    saved={saved === month} onSave={() => { setIncoming(undefined); setSaved(month); }} />;
}

function Editor({ data: original, today, initial, carry, clear, onSave, saved, arrival, closeCycle }: Props & {
  initial?: Incoming; carry: (value: Incoming) => void;
  clear: () => void; onSave: () => void; saved: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const ready = useFormReady();
  const hidden = useAmountsHidden();
  const { month, revision, previous, context } = original;
  const [edited, setEdited] = useState<MonthlyDraft>();
  const useDefaults = !original.draft && !initial;
  const draft: MonthlyDraft = edited ?? original.draft ?? {
    salary: useDefaults ? original.activity.template ?? "" : "",
    cycle: useDefaults ? regularCycle(month, original.activity.payday, context) : undefined,
    integrated: initial?.integrated ?? true, groups: [looseItems([blank("first")])],
  };
  const current = original.draft?.integrated ? original.draft.cycle : undefined;
  const cycle = draft.integrated ? draft.cycle : undefined;
  const range = cycle && validCycle(month, cycle) ? cycle : calendarPeriod(month);
  const datesChanged = current?.start !== cycle?.start || current?.end !== cycle?.end;
  const changes = cycleChanges(month, current, cycle, context);
  const needsReview = draft.integrated && Object.keys(changes.review).length > 0;
  const [accepted, setAccepted] = useState("");
  const reviewKey = JSON.stringify([range, changes.review]);
  const [preview, setPreview] = useState<{ key: string; result?: Awaited<ReturnType<typeof previewCycle>> }>();
  const lookup = datesChanged && !changes.invalid ? JSON.stringify(cycle ?? null) : "";
  useEffect(() => {
    if (!lookup) return;
    let canceled = false;
    const timer = setTimeout(async () => {
      try {
        const result = await previewCycle(month, JSON.parse(lookup));
        if (!canceled) setPreview({ key: lookup, result: result.revision === revision ? result : undefined });
      } catch {
        if (!canceled) setPreview({ key: lookup });
      }
    }, 250);
    return () => { canceled = true; clearTimeout(timer); };
  }, [lookup, month, revision]);
  const data = lookup && preview?.key === lookup && preview.result ? { ...original, ...preview.result } : original;
  const { categories, receipts } = data;
  const { values, dirty: changed, deleting, canSave: readyToSave, pendingHeading } = monthlyEdits(draft, data.draft);
  const dirty = !!edited && changed;
  const canSave = readyToSave && (!draft.integrated || (!changes.invalid && !changes.conflict && (!needsReview || accepted === reviewKey)));
  const [prompt, setPrompt] = useState<Confirmation>();
  const [copiedRevision, setCopied] = useState<string>();
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const [paste, setPaste] = useState(!!initial);
  const [payment, setPayment] = useState<Payment>();
  const [copying,setCopying] = useState(false);
  const [closing,setClosing] = useState(!!closeCycle && !!revision && range.end <= today && !data.activity.closeChoice);
  const [mark,setMark] = useState<{ item: PlanItem; categoryId: string | null; done: () => void }>();
  const closed = data.activity.closeChoice;
  const [connecting, setConnecting] = useState<number>();
  const [options, setOptions] = useState<{ index: number; item: PlanItem; preset?: "bill" | "goal" }>();
  const summary = draft === data.draft && data.summary ? data.summary : summarizePlan(draft, data);
  const report = draft.integrated ? (draft === data.draft && data.projection ? data.projection : projectMonth(draft, data.activity)) : null;
  const hasIncome = !!draft.salary || !!(report && (report.salary !== "0.00" || report.carry !== "0.00"));
  const balanceLabel = !hasIncome ? t("Jumlah diperuntukkan") : report ? t("Baki bebas dijangka") : t("Baki gaji");
  const free = !hasIncome ? summary.total : report && !summary.invalid ? report.projected : summary.remaining;
  const targets = useMemo(() => {
    const options: Target[] = [...categories.map(c => ({ ...c, kind: "category" as const, version: 0 })), ...data.targets];
    return new Map(options.map(o => [linkKey(o), o]));
  }, [categories, data.targets]);
  const used = new Set(draft.groups.flatMap(g => g.items.flatMap(i =>
    i.link && i.link.kind !== "category" ? [linkKey(i.link)] : [])));
  const available = Array.from(targets.values()).filter(o => !used.has(linkKey(o)) &&
    o.available !== "0.00" && (o.kind !== "bill" || !!o.scheduled));
  const loose = draft.groups[0]?.ungrouped;
  const namedCount = draft.groups.length - (loose ? 1 : 0);
  const creating = draft.groups.some(g => g.items.some(i => i.create));
  const targetName = (target: Target) => {
    const label = target.kind === "category" ? t("Kategori") : target.kind === "debt" ? t("Hutang")
      : target.kind === "bill" ? t("Bil") : t("Tabung") + (target.telegram ? " Telegram" : " Web");
    return label + " · " + (target.kind === "category" ? t.category(target.name, target.id) : target.name);
  };
  useDraftGuard(dirty, busy, requestLeave);
  useEffect(() => {
    if (error && !payment && !paste) document.querySelector(".monthly-save")?.scrollIntoView({ block: "center" });
  }, [error, payment, paste]);
  const label = (value: string) => t.month.format(monthRange(value).start);
  const count = draft.groups.reduce((n, g) => n + g.items.length, 0);
  const hasEntries = (!!draft.salary && (!!edited || !!revision)) || draft.groups.some(g => g.items.some(filled));
  function requestLeave(proceed: () => void, target?: string) {
    if (!dirty) return proceed();
    setPrompt({
      kind: "leave", title: t("Perubahan belum disimpan"),
      description: !canSave ? t("Perubahan untuk {0} akan hilang jika anda teruskan.", label(month))
        : target ? t("Simpan perubahan untuk {0} sebelum buka {1}?", label(month), label(target))
        : t("Simpan perubahan untuk {0} sebelum meninggalkan halaman ini?", label(month)),
      action: t("Teruskan tanpa simpan"), accept: proceed,
      saveFirst: canSave ? () => save(proceed) : undefined,
    });
  }
  function go(target: string, text?: string) {
    if (busy || target === month || !/^(?:20\d\d|2100)-(0[1-9]|1[0-2])$/.test(target)) return;
    requestLeave(() => {
      clear();
      if (text) carry({ month: target, text, integrated: !!draft.integrated });
      start(() => router.push("/budgets?month=" + target));
    }, target);
  }
  function change(next: MonthlyDraft) {
    clear();
    if (!next.groups.some(g => g.items.some(filled))) setCopied(undefined);
    setError("");
    setEdited(next);
  }
  function switchMode(integrated: boolean) {
    if (!!draft.integrated === integrated) return;
    if (!integrated && !edited && useDefaults) {
      change({ ...draft, integrated, salary: "", cycle: undefined });
      return;
    }
    if (integrated && useDefaults && !changed && draft.groups.length === 1 && draft.groups[0].ungrouped) {
      setEdited(undefined);
      return;
    }
    if (!integrated && creating) {
      setPrompt({ kind: "remove", title: t("Tukar kepada Manual?"),
        description: t("Item kekal dalam bajet. Bil, kategori dan tabung baharu dalam draf tidak akan dicipta."),
        action: t("Tukar kepada Manual"),
        accept: () => change({ ...draft, integrated, groups: draft.groups.map(g => ({ ...g,
          items: g.items.map(i => ({ ...i, create: undefined })) })) }) });
      return;
    }
    change({ ...draft, integrated });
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
    if (index === -1) change({ ...draft, groups: [looseItems([item]), ...draft.groups] });
    else if (index === undefined) change({ ...draft, groups: [...draft.groups, group("", item)] });
    else update(index, { items: [...draft.groups[index].items, item] });
    requestAnimationFrame(() => document.getElementById(index === undefined ? "monthly-group-" + draft.groups.length : "monthly-item-" + item.id)?.focus());
  }
  function applyItem(item: PlanItem, destination: number, heading: string) {
    if (!options) return;
    const { index } = options;
    const current = draft.groups[index];
    if (destination === index || (destination === -1 && current.ungrouped)) {
      update(index, { items: current.items.map(row => row.id === item.id ? item : row) });
    } else {
      const groups = destination === -2 ? [...draft.groups, group(heading, blank())] : draft.groups;
      const to = destination === -2 ? groups.length - 1 : destination === -1 && loose ? 0 : destination;
      change({ ...draft, groups: moveItem(groups, index, item, to) });
    }
    setOptions(undefined);
  }
  function ungroup(index: number) {
    const current = draft.groups[index];
    const items = current.items.filter(filled).map(i => ({ ...i, saving: isSaving(current, i),
      spendingType: current.categoryId && !i.link && !i.create && !isSaving(current, i) ? spendingType(i, true) : i.spendingType }));
    change({ ...draft, groups: combineSections([...draft.groups.filter((_, i) => i !== index), looseItems(items)]) });
  }
  function apply(note: MonthlyDraft, target: string, text: string) {
    if (month !== target) return go(target, text);
    const same = note.groups.some(g => draft.groups.some(existing => existing.saving === g.saving &&
      existing.name.trim().toLowerCase() === g.name.trim().toLowerCase() &&
      g.items.some(item => existing.items.some(line => line.name.trim().toLowerCase() === item.name.trim().toLowerCase()
        && amountValue(line.amount)?.eq(item.amount)))));
    const groups = combineSections([...draft.groups.filter(g => g.items.some(filled) || g.name.trim()), ...note.groups]);
    if (groups.filter(g => !g.ungrouped).length > maxGroups || groups.flatMap(g => g.items).length > maxItems) {
      setError(t("Had nota ialah 24,000 aksara, 40 kumpulan dan 200 item."));
      return;
    }
    const accept = () => {
      setPaste(false);
      change({ ...draft, salary: note.salary || draft.salary, groups });
    };
    if (!same) return accept();
    setPrompt({ kind: "duplicate", title: t("Item yang sama ditemui"),
      description: t("Nama dan amaun yang sama sudah ada dalam bajet. Tambah juga sebagai item berasingan?"),
      action: t("Tambah juga"), accept });
  }
  function send(action: "save" | "matches" | "pay" | "remove" | "close" | "cycle", fields: object,
    options?: { selected?: Omit<Payment, "matches">; afterSave?: () => void }) {
    if (busy) return;
    setError("");
    clear();
    start(async () => {
      try {
        const result = await monthlyAction(action, { month, revision, ...fields });
        if (result.error) {
          setError(result.error);
          if (result.match) setPayment(current => current && { ...current, match: result.match });
        }
        else if (options?.selected && result.matches) setPayment({ ...options.selected, matches: result.matches });
        else if (result.saved) {
          if (options?.afterSave) options.afterSave();
          else {
            onSave();
            if (datesChanged || arrival || closeCycle) router.replace("/budgets?month=" + month, { scroll: false });
          }
        }
      } catch { setError(t("Sambungan terganggu. Sila cuba lagi.")); }
    });
  }
  function save(afterSave?: () => void) {
    if (!canSave || busy) return;
    const reviewed = needsReview ? changes.review : undefined;
    if (datesChanged && revision && draft.integrated && data.draft?.integrated &&
        !monthlyEdits({ ...draft, cycle: current }, data.draft).dirty) {
      send("cycle", { cycle: cycle ?? null, reviewed }, { afterSave });
      return;
    }
    const groups = values.groups.map(g => ({ ...g, items: g.items.map(i =>
      i.id === "first" ? { ...i, id: crypto.randomUUID() } : i) }));
    send("save", { draft: { ...values, groups }, copiedRevision, reviewed }, { afterSave });
  }
  function submitBudget() {
    if (!deleting) return save();
    setPrompt({ kind: "remove", title: t("Padam bajet {0}?", label(month)),
      description: t("Semua item bajet ini akan dipadam. Transaksi, bayaran dan simpanan yang direkod kekal."),
      action: t("Padam bajet"), accept: () => send("remove", {}) });
  }
  const hint = busy ? t("Sila tunggu…") : deleting ? t("Semua item telah dibuang. Batal untuk pulihkan bajet.")
    : pendingHeading ? t("Tambah item dalam kumpulan baharu atau buang kumpulan yang kosong.")
    : draft.integrated && (changes.invalid || changes.conflict) ? t("Semak semula tempoh bajet.")
    : needsReview && accepted !== reviewKey ? t("Sahkan perubahan tarikh berkaitan.")
    : dirty ? canSave ? t("Simulasi · Belum disimpan") : t("Semak nama dan amaun item serta tajuk kumpulan yang ditambah.")
      : saved ? t("Perubahan disimpan.") : t("Tiada perubahan");
  const saveButton = (compact: boolean) => <button type="button" className="button monthly-submit"
    disabled={!canSave && !deleting} data-remove={deleting} onClick={submitBudget}>
    {deleting ? t("Padam bajet") : compact ? t("Simpan") : t("Simpan bajet")}
  </button>;
  return <div className="monthly">
    <FinanceRefresh paused={dirty || busy || paste || !!payment || !!prompt || copying || closing || !!mark || !!options || connecting !== undefined} />
    <fieldset disabled={!ready || busy}>
      <div className="monthly-toolbar">
        <div className="monthly-month">
          <button aria-label={t("Bulan sebelumnya")} disabled={month === "2000-01"} onClick={() => go(shiftMonth(month, -1))}><Icon name="arrow" /></button>
          <label><span className="month-normal">{label(month)}</span>
            <span className="month-small">{t.shortMonth.format(monthRange(month).start)} {month.slice(0,4)}</span><Icon name="calendar" size={17} />
            <input type="month" aria-label={t("Bulan bajet")} min="2000-01" max="2100-12" value={month}
              onClick={e => e.currentTarget.showPicker?.()} onChange={e => go(e.target.value)} /></label>
          <button aria-label={t("Bulan seterusnya")} disabled={month === "2100-12"} onClick={() => go(shiftMonth(month, 1))}><Icon name="arrow" /></button>
        </div>
        <div className="plan-buttons">
          <button className="quiet-button" aria-label={t("Tampal dari Notes")} disabled={!!closed} onClick={() => { setError(""); setPaste(true); }}>
            <Icon name="book" size={17} /><span className="month-normal">{t("Tampal dari Notes")}</span>
            <span className="month-small">{t("Tampal")}</span>
          </button>
        </div>
      </div>
      {closed && <div className="month-closed">
        {t("Bulan ditutup")} · {closed === "carry" ? t("Bawa ke bulan hadapan") : closed === "save" ? t("Tambah sasaran simpanan bulan hadapan") : t("Kekalkan sebagai baki bebas")} · <Money value={data.activity.closeAmount ?? null} />
        {report?.closable !== data.activity.closeAmount && <b>{t("Rekod berubah. Semak semula baki penutup.")}</b>}
        <button className="quiet-button" onClick={() => setClosing(true)}>{t("Buka semula bulan")}</button>
      </div>}
      <fieldset disabled={!!closed} className="monthly-edit-fields">
      <div className="monthly-mode">
        <div role="group" aria-label={t("Mod bajet")}>
          <button aria-pressed={!draft.integrated} onClick={() => switchMode(false)}>
            <Icon name="book" size={16} />{t("Manual")}</button>
          <button aria-pressed={!!draft.integrated} onClick={() => switchMode(true)}>
            <Icon name="net" size={16} />{t("Bersepadu")}</button>
        </div>
        <p className="month-normal">{report ? t("Bajet yang disimpan digunakan di Dashboard dan Telegram.")
          : t("Catatan peribadi. Pelan ini tidak mengubah anggaran Dashboard atau Telegram.")}</p>
        <p className="month-small">{report ? "Dashboard & Telegram" : t("Catatan peribadi")}</p>
      </div>
      {draft.integrated && <CycleFields data={data} today={today} cycle={cycle} arrival={arrival}
        change={value => { setAccepted(""); change({ ...draft, cycle: value }); }}
        confirmed={accepted === reviewKey} confirm={checked => setAccepted(checked ? reviewKey : "")} />}
      {lookup && data === original && <p role="status">{preview?.key === lookup
        ? t("Rekod sudah berubah. Muat semula dan semak semula.") : t("Mengira semula tempoh…")}</p>}
      <div className="monthly-compact" data-negative={free?.startsWith("-")}>
        <a href="#monthly-summary"><span>{balanceLabel}{dirty && " *"}</span>
          <b><Money value={free} /></b><Icon name="down" size={14} /></a>
        {saveButton(true)}
      </div>
      <div className="plan-columns">
        <div className="plan-stack">
          <div className="monthly-intro">
            <label>{t("Gaji bersih")} <span>RM <AmountInput aria-label={t("Gaji bersih (MYR)")} inputMode="decimal" maxLength={80} value={draft.salary}
              aria-invalid={!!draft.salary.trim() && !amountValue(draft.salary)} placeholder={t("Pilihan")} onChange={e => change({ ...draft, salary: e.target.value })} /></span></label>
            <p className="month-normal">{t("Gaji pilihan. Masukkan nama item dan amaun. Tekan Enter untuk baris baharu.")}</p>
            {report && !draft.salary && report.salary !== "0.00" && <p>{data.activity.salary?t("Daripada gaji biasa"):t("Daripada pendapatan direkod")} · <Money value={report.salary} /></p>}
            {report && data.activity.template && (amountValue(draft.salary)?.eq(data.activity.template)
              ? <p>{t("Daripada gaji biasa")} · <Link className="inline-link" href={"/budgets/income?basis=salary&month=" + month}>{t("Gaji dan hari gaji")}</Link></p>
              : <button type="button" className="inline-link" onClick={() => change({ ...draft, salary: data.activity.template! })}>
                {t("Gunakan gaji biasa")} · <Money value={data.activity.template} /></button>)}
            {report && report.carry!=="0.00" && <p>{t("Baki dibawa")} · <Money value={report.carry}/></p>}
          </div>
          {draft.groups.map((g, index) => {
            const groupNumber = index + (loose ? 0 : 1);
            const lines = g.items.map(item => receipts.find(r => r.itemId === item.id));
            const linked = lines.some(Boolean);
            const category = categories.find(c => c.id === g.categoryId);
            const progress = report?.groups[index];
            const connections = (category ? 1 : 0) + (report ? g.items.filter(i => i.link).length : 0);
            const actual = progress?.actual ?? summary.comparisons[index].actual;
            const remaining = progress?.difference ?? summary.comparisons[index].remaining;
            function edit(id: string, patch: Partial<PlanItem>) {
              update(index, { items: g.items.map(i => i.id === id ? { ...i, ...patch } : i) });
            }
            return <section key={index} className="monthly-sheet account-card" data-saving={g.saving}>
              {!g.ungrouped && <><header>
                <input id={"monthly-group-" + index} aria-label={t("Nama kumpulan {0}", groupNumber)} value={g.name}
                  autoComplete="off" aria-invalid={g.items.some(filled) && !g.name.trim()}
                  placeholder={t("Nama kumpulan")} maxLength={100} onChange={e => update(index, { name: e.target.value })} />
                <button className="monthly-icon up" aria-label={t("Naikkan kumpulan {0}", groupNumber)} disabled={groupNumber === 1} onClick={() => move(index, -1)}><Icon name="down" size={16} /></button>
                <button className="monthly-icon" aria-label={t("Turunkan kumpulan {0}", groupNumber)} disabled={index === draft.groups.length - 1} onClick={() => move(index, 1)}><Icon name="down" size={16} /></button>
                <button className="monthly-icon" aria-label={t("Buang kumpulan {0}", groupNumber)} onClick={() => {
                  const accept = () => ungroup(index);
                  if (!g.items.some(filled)) return accept();
                  setPrompt({ kind: "remove", title: t("Buang kumpulan dan kekalkan item?"),
                    description: g.categoryId ? t("Semua item kekal. Penjejakan kategori kumpulan akan dihentikan.") :
                      t("Semua item dan pautan individu kekal dalam bajet."),
                    action: t("Buang kumpulan"), accept });
                }}><Icon name="close" /></button>
              </header>
              <div className="monthly-options">
                <select aria-label={t("Jenis kumpulan {0}", groupNumber)} value={g.saving ? "saving" : "expense"} disabled={linked || g.items.some(i => i.create || i.link)}
                  onChange={e => {
                    const saving = e.target.value === "saving";
                    if (saving !== g.saving) update(index, { saving, categoryId: null,
                      items: g.items.map(i => ({ ...i, saving: undefined })) });
                  }}>
                  <option value="expense">{report ? t("Perbelanjaan") : t("Komitmen")}</option><option value="saving">{t("Simpanan")}</option>
                </select>
                {(!g.saving || report) && <button className="monthly-connect-button" type="button" aria-haspopup="dialog"
                  aria-label={t("Sambungkan kumpulan {0}", groupNumber)} data-connected={connections > 0}
                  onClick={() => setConnecting(index)}>
                  <Icon name="link" size={16} />{t("Kategori dikongsi")}
                  {connections > 0 && <span>{connections}</span>}
                </button>}
              </div></>}
              {g.items.map((item, j) => {
                const receipt = lines[j];
                const name = item.name || String(j + 1);
                const recordLabel = receipt ? t("Urus pautan {0}", name) : t("Rekod bayaran {0}", name);
                const line = progress?.items[j];
                const checked = line?.checked ?? item.paid;
                const target = item.link && targets.get(linkKey(item.link));
                const saving = isSaving(g, item);
                const native = item.link && item.link.kind !== "category";
                const type = item.link?.kind ?? item.create?.kind;
                const typeName = !item.name && !type ? t("Jenis") : saving ? t("Simpanan") : type === "bill" ? t("Bil") :
                  type === "debt" ? t("Hutang") : spendingType(item, !!g.categoryId) === "flexible" ? t("Fleksibel") : t("Tetap");
                const suggest = report && !item.link && !item.create && !item.paid && !receipt && !g.categoryId &&
                  item.name.trim() && options === undefined && connecting === undefined;
                const suggestion = suggest ? suggestItem(item, saving, available) : undefined;
                const preset = suggest && !suggestion ? suggestCreation(item, saving, data.targets) : undefined;
                const openItem = () => setOptions({ index, item });
                return <div key={item.id} className="monthly-line" data-paid={checked}>
                  <input type="checkbox" checked={checked} disabled={!filled(item) || !!receipt || line?.tracked}
                    aria-label={saving ? t("Sudah disimpan {0}", name) : line?.flexible ? t("Tandakan selesai {0}", name) : t("Sudah dibayar {0}", name)}
                    onChange={e => {
                      if (report && !saving && e.target.checked)
                        setMark({ item, categoryId: g.categoryId, done: () => edit(item.id, { paid: true }) });
                      else edit(item.id, { paid: e.target.checked });
                    }} />
                  <input id={"monthly-item-" + item.id} value={item.name} maxLength={120} placeholder={t("Nama item")}
                    autoComplete="off" aria-invalid={filled(item) && !item.name.trim()}
                    aria-label={t("Nama item {0}", j + 1)} onChange={e => edit(item.id, { name: e.target.value })}
                    onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) document.getElementById("monthly-amount-" + item.id)?.focus(); }} />
                  <span className="monthly-amount"><span>RM</span><AmountInput id={"monthly-amount-" + item.id} aria-label={t("Amaun {0}", name)}
                    aria-invalid={filled(item) && !amountValue(item.amount)} inputMode="decimal" placeholder="0.00" maxLength={80}
                    onChange={e => edit(item.id, { amount: e.target.value })} value={item.amount}
                    onKeyDown={e => {
                      if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                      if (g.items[j + 1]) document.getElementById("monthly-item-" + g.items[j + 1].id)?.focus();
                      else if (filled(item)) add(index);
                    }} /></span>
                  <button className="item-menu" aria-label={t("Pilihan item {0}", name)} aria-haspopup="dialog" onClick={openItem}>
                    <span>{typeName}</span> ⋯
                  </button>
                  {preset && <div className="item-suggestion">
                    <button type="button" onClick={() => setOptions({ index, item, preset })}>
                      <Icon name="plus" size={15} />{preset === "bill" ? t("Jadikan bil berulang") : t("Tabung baharu")}
                    </button>
                  </div>}
                  {suggestion && <div className="item-suggestion">
                    <button type="button" onClick={() => edit(item.id, { link: { kind: suggestion.kind, id: suggestion.id },
                      saving: suggestion.kind === "goal", paid: false, amount: item.amount || suggestion.expected || "" })}>
                      <Icon name="sparkle" size={15} />{t("Cadangan")} · {targetName(suggestion)}
                    </button>
                  </div>}
                  {item.create && <div className="monthly-source">
                    <button onClick={openItem}><Icon name="plus" size={14} />
                      {item.create.kind === "bill" ? t("Bil berulang") + " · " + item.create.nextDueOn :
                        item.create.kind === "category" ? t("Kategori baharu") + " · " + item.create.name : t("Tabung baharu")}
                    </button>
                  </div>}
                  {!report && native && <div className="monthly-source"><span>{t("Pautan dijeda dalam mod Manual.")}</span></div>}
                  {report && !receipt && item.link && <div className="monthly-source">
                    <span className="monthly-connection"><Icon name="link" size={14} />
                      {target ? targetName(target) : t("Pautan tidak tersedia")}</span>
                    {line && <span>{t("Sebenar")} <b><Money value={line.actual} /></b></span>}
                    {line?.flexible && <span>{t("Baki fleksibel")} <b><Money value={line.left} /></b></span>}
                    {target?.kind === "bill" && !checked && (!target.active || !amountValue(item.amount)?.eq(target.expected!)) &&
                      <button type="button" onClick={openItem}>
                        {!target.active ? target.completed ? t("Ansuran tamat") : t("Bil dijeda") : t("Amaun bil berbeza")}
                      </button>}
                    {line && !line.flexible && item.link.kind === "category" && new Decimal(line.actual).gt(0)
                      && new Decimal(line.actual).lt(line.planned) && <button type="button" onClick={() => edit(item.id,{ paid:!item.paid })}>
                        {item.paid ? t("Buka semula peruntukan") : t("Selesai dan lepaskan baki")}</button>}
                    {line && line.released !== "0.00" && <span>{t("Penjimatan bil")} <Money value={line.released} /></span>}
                    {native && target && !checked && (target.kind === "bill" || range.start <= today) && (target.kind === "bill" && !inPeriod(range, target.due)
                      ? <Link className="text-link" href="/bills">{t("Semak jadual bil")}</Link>
                      : target.available !== "0.00" && <button type="button" disabled={dirty} onClick={() =>
                        setPayment({ item, categoryId: null, matches: [], source: target, left: line?.left })}>
                        <Icon name="plus" size={14} />{saving ? t("Tambah simpanan") : t("Rekod bayaran")}</button>)}
                  </div>}
                  {revision && filled(item) && !saving && !native && (receipt || (!line?.tracked && range.start <= today)) && <div className="monthly-record">
                    {receipt && (receipt.amount ? <Link href={"/transactions/" + receipt.id} className="text-link">
                      <Money value={receipt.amount} /></Link> : <span>{t("Tiada dalam belanja bulan ini.")}</span>)}
                    <button aria-label={recordLabel} disabled={dirty} onClick={() => receipt ? setPayment({ item, categoryId: g.categoryId, matches: [] })
                      : send("matches", { itemId: item.id }, { selected: { item, categoryId: g.categoryId } })}>
                      <Icon name="receipt" size={14} />{receipt ? t("Urus pautan") : t("Rekod bayaran")}</button>
                  </div>}
                </div>;
              })}
              <footer>
                <button disabled={count >= maxItems} onClick={() => add(index)}><Icon name="plus" size={16} />{t("Tambah item")}</button>
                {(!g.ungrouped || namedCount > 0) && <strong>{t("Subtotal")} <Money value={summary.subtotals[index]} /></strong>}
              </footer>
              {(category || linked || (report && !g.ungrouped)) && <div className="monthly-actual">
                {category && <span className="monthly-connection"><Icon name="link" size={14} />{t.category(category.name, category.id)}</span>}
                <span>{report ? t("Sebenar") : t("Belanja direkod")} <b><Money value={actual} /></b></span>
                <span data-negative={remaining.startsWith("-")}>{t("Baki bajet")} <b><Money value={remaining} /></b></span>
              </div>}
            </section>;
          })}
          {!revision && !dirty && (previous || data.targets.some(o => o.scheduled || (o.kind === "goal" && o.expected && o.available !== "0.00"))) &&
            <button className="quiet-button monthly-prepare" onClick={() => setCopying(true)}>
              <Icon name="undo" size={16} />{t("Sediakan bajet bulan ini")}</button>}
          {!loose && <button className="quiet-button monthly-add" disabled={count >= maxItems}
            onClick={() => add(-1)}><Icon name="plus" />{t("Tambah item tanpa kumpulan")}</button>}
          <button className="quiet-button monthly-add" disabled={namedCount >= maxGroups || count >= maxItems}
            onClick={() => add()}><Icon name="plus" />{t("Tambah kumpulan")}</button>
          <small>{report ? t("Tekan ⋯ untuk pilih jenis, kumpulan, bil, kategori atau tabung.")
            : t("Tanda semak hanya mengemas kini senarai. Simpan bajet untuk merekod atau memautkan bayaran.")}</small>
        </div>
        <aside className="monthly-aside">
          <section className="account-card monthly-summary" id="monthly-summary">
            <div className="monthly-balance" data-negative={free?.startsWith("-")}>
              <h2>{balanceLabel}</h2>
              <strong aria-live="polite"><Money value={free} /></strong>
              {report && hasIncome && <div>{t("Baki dirancang")} · <Money value={report.free} /></div>}
              {summary.percent && !hidden && <>
                <div className="monthly-meter"><div style={{ width: new Decimal(summary.percent).clamp(0, 100).toFixed(2) + "%" }} /></div>
                <div>{t("{0}% diperuntukkan", summary.percent)} · {free?.startsWith("-") ? t("Bajet defisit")
                  : free === "0.00" ? t("Bajet seimbang") : t("Bajet positif")}</div>
              </>}
              {!summary.percent && (!hasIncome || summary.invalid) && <div>{summary.invalid ? t("Semak amaun yang ditanda.") : t("Isi gaji untuk melihat baki.")}</div>}
            </div>
            {(hasEntries || revision) && (report ? <>
              <MonthlyBreakdown plan={report} t={t} />
              <dl className="plan-list">
                <div><dt>{t("Jumlah diperuntukkan")}</dt><dd><Money value={report.allocated} /></dd></div>
                <div><dt>{t("Lebihan belanja")}</dt><dd><Money value={report.over} /></dd></div>
                {report.released !== "0.00" && <div><dt>{t("Penjimatan bil")}</dt><dd><Money value={report.released} /></dd></div>}
                {report.upcomingExcess !== "0.00" && <div><dt>{t("Baki bil melebihi bajet")}</dt><dd><Money value={report.upcomingExcess} /></dd></div>}
                {report.carry !== "0.00" && <div><dt>{t("Baki dibawa")}</dt><dd><Money value={report.carry} /></dd></div>}
                {report.reserve !== "0.00" && <div><dt>{t("Sasaran tambahan")}</dt><dd><Money value={report.reserve} /></dd></div>}
                <div><dt>{t("Luar bajet")}</dt><dd><Money value={report.outside} /></dd></div>
              </dl>
            </> : <>
              <dl className="plan-list">
                <div><dt>{t("Komitmen")}</dt><dd><Money value={summary.commitments} /></dd></div>
                <div><dt>{t("Simpanan")}</dt><dd><Money value={summary.savings} /></dd></div>
                <div><dt>{t("Jumlah diperuntukkan")}</dt><dd><Money value={summary.total} /></dd></div>
              </dl>
              <h3>{t("Senarai semak")}</h3>
              <dl className="plan-list">
                <div><dt>{t("Sudah dibayar")}</dt><dd><Money value={summary.paid} /></dd></div>
                <div><dt>{t("Belum dibayar")}</dt><dd><Money value={summary.outstanding} /></dd></div>
              </dl>
            </>)}
            {report && !dirty && revision && range.end <= today && !closed &&
              <button className="monthly-ledger" onClick={() => setClosing(true)}>{t("Tutup bulan")}<Icon name="arrow" size={16} /></button>}
            {report && revision && !dirty && <Link className="monthly-ledger" href={"/dashboard?month=" + month + "&report=monthly#monthly-report"}>{t("Laporan bulanan")}<Icon name="arrow" size={16} /></Link>}
            <Link className="monthly-ledger" prefetch={false} href={ledgerHref({ ...periodDates(range), type: "EXPENSE" })}>
              {t("Belanja direkod")} <b><Money value={data.totalSpent} /></b><Icon name="arrow" size={16} /></Link>
          </section>
          <div className="monthly-save">
            {error && !payment && !paste && <div role="alert" className="form-error">{error}</div>}
            <div role="status" data-clean={!dirty && !busy}>{hint}</div>
            <div className="plan-buttons">
              {dirty && <button className="quiet-button" onClick={() => {
                setEdited(undefined); setCopied(undefined); setError(""); setAccepted(""); clear();
              }}>{t("Batal")}</button>}
              {saveButton(false)}
            </div>
          </div>
        </aside>
      </div>
      </fieldset>
    </fieldset>
    {closing && report && <EndMonth month={month} report={report} choice={closed} goals={data.targets} busy={busy} error={error}
      close={() => { setClosing(false); setError(""); }} submit={(choice,deposit) => send("close",{ choice,amount: report.closable,deposit })} />}
    {copying && <CopyReview targets={targets} previous={previous?.draft} integrated={!!draft.integrated} salary={draft.salary}
      month={month} close={() => setCopying(false)}
      onCopy={copy => {
        const continued = context.before?.cycle && context.before.end.startsWith(month);
        change({ ...copy, cycle: copy.integrated ? cycle ?? (continued ? suggestCycle(suggestedStart(month, context)) : undefined) : undefined });
        setCopied(previous?.revision); setCopying(false);
      }} />}
    {options && <ItemOptions draft={draft} data={data} {...options} targetName={targetName}
      choices={Array.from(targets.values()).filter(o => (options.item.link && linkKey(options.item.link) === linkKey(o)) ||
        (!used.has(linkKey(o)) && o.active !== false && !o.completed && o.available !== "0.00"))}
      close={() => setOptions(undefined)} apply={applyItem} remove={() => {
        const g = draft.groups[options.index];
        update(options.index, { items: g.items.filter(i => i.id !== options.item.id) });
        setOptions(undefined);
      }} />}
    {mark && <Dialog title={t("Tandakan selesai")} close={() => setMark(undefined)}>
      <p>{mark.item.name} · <Money value={amountValue(mark.item.amount)?.toFixed(2) ?? null} /></p>
      <div className="monthly-mark-options">
        <button className="quiet-button" onClick={() => { mark.done(); setMark(undefined); }}>{t("Tanda selesai sahaja")}</button>
        <button className="button" disabled={!revision || dirty || range.start > today} onClick={() => {
          send("matches",{ itemId: mark.item.id },{ selected: { item: mark.item,categoryId: mark.categoryId } });
          setMark(undefined);
        }}>{t("Pautkan transaksi atau rekod bayaran")}</button>
        {(dirty || !revision) && <small>{t("Simpan bajet dahulu untuk merekod bayaran.")}</small>}
      </div>
    </Dialog>}
    {connecting !== undefined && <ConnectionsDialog data={data} draft={draft} index={connecting}
      targets={targets} targetName={targetName} close={() => setConnecting(undefined)}
      apply={group => { update(connecting, group); setConnecting(undefined); }} />}
    {paste && <PasteDialog initial={initial?.text ?? ""} month={month} hasEntries={hasEntries} busy={busy} error={error}
      close={() => { setPaste(false); setError(""); clear(); }} apply={apply} />}
    {prompt && <ConfirmDialog prompt={prompt} close={() => setPrompt(undefined)} />}
    {payment && <PaymentDialog data={data} cycle={cycle} today={today} payment={payment} busy={busy} error={error}
      close={() => { setPayment(undefined); setError(""); }} submit={fields => send("pay", { itemId: payment.item.id, ...fields })} />}
  </div>;
}
