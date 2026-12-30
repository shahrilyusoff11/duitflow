import { budgetPercent, Decimal, parseMoney } from "./money";
import type { BudgetCycle } from "./budget-period";

export type PlanLink = { kind: "category" | "debt" | "bill" | "goal"; id: string };
export type NewSource =
  | { kind: "category"; name: string }
  | { kind: "bill"; cadence: "MONTHLY" | "YEARLY"; nextDueOn: string; categoryId?: string; categoryName?: string }
  | { kind: "goal"; target: string };
export type PlanItem = {
  id: string; name: string; amount: string; paid: boolean; saving?: boolean;
  spendingType?: "fixed" | "flexible"; link?: PlanLink; create?: NewSource;
};
export type PlanGroup = { name: string; saving: boolean; categoryId: string | null; items: PlanItem[]; ungrouped?: true };
export type MonthlyDraft = { salary: string; groups: PlanGroup[]; integrated?: boolean; cycle?: BudgetCycle };
// A single editor section represents the ordered rows with NULL groupIndex.
// It never becomes a MonthlyGroup or inherits a group category.
export const looseItems = (items: PlanItem[]): PlanGroup =>
  ({ ungrouped: true, name: "", saving: false, categoryId: null, items });
export const isSaving = (group: PlanGroup, item: PlanItem) => item.saving ?? group.saving;
export function combineSections(groups: PlanGroup[]) {
  const items = groups.flatMap(g => g.ungrouped ? g.items : []);
  return [...(items.length ? [looseItems(items)] : []), ...groups.filter(g => !g.ungrouped)];
}

// Moving a row retains its type even if its destination has a different default.
export function moveItem(groups: PlanGroup[], from: number, item: PlanItem, to: number) {
  const moved = { ...item, saving: isSaving(groups[from], item) };
  const next = groups.map((g, i) => {
    if (i === from) return { ...g, items: g.items.filter(row => row.id !== item.id) };
    if (i === to) return { ...g, items: [...g.items.filter(filled), moved] };
    return g;
  }).filter((g, i) => i !== from || g.items.some(filled));
  return to < 0 ? combineSections([...next, looseItems([moved])]) : next;
}
type Spending = {
  categories: { id: string; spent: string }[];
  receipts: { itemId: string; amount: string | null }[];
};
export const maxGroups = 40;
export const maxItems = 200;
export const maxPaste = 24000;

export function amountValue(input: string) {
  try { return parseMoney(input); }
  catch { return null; }
}

export const filled = (i: PlanItem) => !!(i.name.trim() || i.amount.trim() || i.paid || i.link || i.create);

// Compare exactly what will be saved. Incomplete input still needs protection,
// while the empty line created by Enter is only an editing convenience.
function editableValues(draft: MonthlyDraft) {
  let invalid = false;
  function money(value: string) {
    const amount = amountValue(value);
    if (!amount) invalid = true;
    return amount?.toFixed(2) ?? value.trim();
  }
  const salary = draft.salary.trim() ? money(draft.salary) : "";
  const groups = draft.groups.map(g => ({
    name: g.name.trim(), saving: g.saving, categoryId: g.categoryId, ungrouped: g.ungrouped,
    items: g.items.filter(filled).map(i => ({
      id: i.id, name: i.name.trim(), amount: money(i.amount), paid: i.paid, spendingType: i.spendingType,
      saving: i.saving === g.saving ? undefined : i.saving,
      link: i.link && { kind: i.link.kind, id: i.link.id }, create: i.create,
    })),
  })).filter(g => g.items.length);
  invalid ||= groups.some(g => (!g.ungrouped && !g.name) || g.items.some(i => !i.name ||
    (i.create && (!draft.integrated || (i.create.kind === "goal" && i.name.length > 60) ||
      (i.create.kind === "bill" && i.name.length > 80)))));
  const cycle = draft.cycle && { start: draft.cycle.start, end: draft.cycle.end };
  return { values: { integrated: !!draft.integrated, salary, groups, ...(cycle && { cycle }) }, invalid };
}

export function monthlyEdits(draft: MonthlyDraft, saved: MonthlyDraft | null) {
  const { values, invalid } = editableValues(draft);
  const empty = !values.groups.length;
  // A newly typed heading must not disappear when another complete group is saved.
  const pendingHeading = draft.groups.some(g => !g.ungrouped && !g.items.some(filled) && g.name.trim() &&
    !saved?.groups.some(row => row.name === g.name.trim()));
  const dirty = pendingHeading || (saved
    ? draft !== saved && JSON.stringify(values) !== JSON.stringify(editableValues(saved).values)
    : !empty || !!values.salary);
  return { values, dirty, pendingHeading, deleting: !!saved && empty && !pendingHeading,
    canSave: dirty && !empty && !invalid && !pendingHeading };
}

// Shared by the persisted server view and the unsaved, local simulation.
export function summarizePlan(plan: MonthlyDraft, spending?: Spending) {
  let commitments = new Decimal(0), savings = new Decimal(0), paid = new Decimal(0);
  const salary = amountValue(plan.salary);
  let invalid = !!plan.salary.trim() && !salary;
  const subtotals = plan.groups.map(group => {
    let subtotal = new Decimal(0);
    for (const item of group.items) {
      const amount = amountValue(item.amount);
      if (!amount) {
        if (item.name.trim() || item.amount.trim()) invalid = true;
        continue;
      }
      subtotal = subtotal.plus(amount);
      if (isSaving(group, item)) savings = savings.plus(amount);
      else {
        commitments = commitments.plus(amount);
        if (item.paid) paid = paid.plus(amount);
      }
    }
    return subtotal.toFixed(2);
  });
  const total = commitments.plus(savings);
  const comparisons = plan.groups.map((g, index) => {
    const category = spending?.categories.find(c => c.id === g.categoryId);
    const actual = g.items.reduce((sum, item) =>
      sum.plus(spending?.receipts.find(r => r.itemId === item.id)?.amount ?? 0), new Decimal(category?.spent ?? 0));
    return { actual: actual.toFixed(2), remaining: new Decimal(subtotals[index]).minus(actual).toFixed(2) };
  });
  return { subtotals, comparisons, invalid, commitments: commitments.toFixed(2), paid: paid.toFixed(2),
    outstanding: commitments.minus(paid).toFixed(2), savings: savings.toFixed(2), total: total.toFixed(2),
    remaining: salary && !invalid ? salary.minus(total).toFixed(2) : null,
    percent: salary && !invalid ? budgetPercent(total.div(salary).mul(100), 2) : null };
}

const months = ["januari|january|jan", "februari|february|feb", "mac|march|mar", "april|apr", "mei|may",
  "jun|june", "julai|july|jul", "ogos|august|aug|ogo", "september|sep", "oktober|october|okt|oct",
  "november|nov", "disember|december|dis|dec"];
const savingsName = /^(?:simpanan|tabung|savings?|menabung)\b/i;
const salaryName = /^(?:gaji(?: bersih)?|net salary|salary|pendapatan(?: bersih)?|net income)$/i;
const words = (value: string) => value.replace(/^[^\p{L}\p{N}]+/u, "").trim();
const title = /^(?:bajet(?: bulanan)?|monthly budget|budget)\s*[-:]?\s*([a-z]+)\s+(20\d\d|2100)$/i;

export type ParsedNote = { draft: MonthlyDraft; month: string | null; errors: number[]; tooLarge: boolean };

// Never send the raw note to a provider. Totals, progress and repeated footer
// figures cannot create lines. Ambiguous entries must be corrected in review.
export function parseBudgetNote(text: string): ParsedNote {
  const result: ParsedNote = { draft: { salary: "", groups: [] }, errors: [], month: null, tooLarge: text.length > maxPaste };
  if (result.tooLarge) return result;
  const { draft, errors } = result;
  let group: PlanGroup | undefined;
  let count = 0;
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  function addGroup(name: string) {
    group = name ? { name, saving: savingsName.test(words(name)), categoryId: null, items: [] } : looseItems([]);
    draft.groups.push(group);
    if (draft.groups.filter(g => !g.ungrouped).length > maxGroups) result.tooLarge = true;
    return group;
  }
  for (const [i, raw] of lines.entries()) {
    const line = raw.trim().replace(/\\+$/, "").replace(/^\\(?=[-*])/, "").replaceAll("**", "").replace(/^#+\s*/, "").trim();
    if (!line || /^[─━=_—–\-\s]+$/u.test(line)) continue;
    const label = words(line);
    if (/^(?:ringkasan(?: kewangan| bajet)?|financial summary|budget summary|summary|status)\s*[:\-]?\s*$/i.test(label)
      || /^status\s*:/i.test(label)) break;
    if (/^(?:sub\s*total|jumlah(?: komitmen| keseluruhan| perbelanjaan| simpanan)?|total(?: commitments| expenses| savings)?|grand total|baki(?: gaji)?|balance)\s*[:=]/i.test(label)) continue;
    const heading = title.exec(label);
    if (heading) {
      const month = months.findIndex(names => names.split("|").includes(heading[1].toLowerCase())) + 1;
      if (!month || result.month) errors.push(i + 1);
      else result.month = heading[2] + "-" + String(month).padStart(2, "0");
      continue;
    }
    if (/^(bajet(?: bulanan)?|monthly budget|budget)$/i.test(label)) continue;
    const bullet = /^(?:[-*•▪◦]|\d+[.)])\s*/.exec(line);
    const entry = line.slice(bullet?.[0].length ?? 0).trim();
    const check = /^(✅|☑️?|⬜|☐|\[[ xX]\])\s*/u.exec(entry);
    const body = entry.slice(check?.[0].length ?? 0).trim();
    const pair = /^(.+?)\s*[:=]\s*(.+)$/.exec(body)
      ?? /^(.+?)\s+(?:[-–—]\s+)?((?:rm\s*)?[\d,.]+(?:k| sen| ringgit)?)$/i.exec(body);
    if (!pair) {
      if (!body || bullet || check || /(?:\brm\s*\d|[:=].+|\d[.,]\d)/i.test(body) || body.length > 100) errors.push(i + 1);
      else addGroup(body.replace(/:$/, "").trim());
      continue;
    }
    const name = pair[1].trim();
    const amount = amountValue(pair[2])?.toFixed(2);
    if (!amount || !name || name.length > 120 || /[:=]$/.test(name)) {
      errors.push(i + 1);
      continue;
    }
    if (salaryName.test(words(name))) {
      if (draft.salary && draft.salary !== amount) errors.push(i + 1);
      else draft.salary = amount;
      continue;
    }
    const current = group ?? addGroup("");
    const saving = (current.ungrouped || !bullet) && savingsName.test(words(name)) && !current.saving;
    current.items.push({ id: crypto.randomUUID(), name, amount, paid: !!check && /✅|☑|[xX]/u.test(check[1]),
      ...(saving ? { saving: true } : {}) });
    if (++count > maxItems) { result.tooLarge = true; break; }
  }
  draft.groups = draft.groups.filter(g => g.items.length);
  return result;
}
