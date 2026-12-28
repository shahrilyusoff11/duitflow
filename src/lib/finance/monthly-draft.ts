import { budgetPercent, Decimal, parseMoney } from "./money";

export type PlanLink = { kind: "category" | "debt" | "bill" | "goal"; id: string };
export type PlanItem = { id: string; name: string; amount: string; paid: boolean; spendingType?: "fixed" | "flexible"; link?: PlanLink };
export type PlanGroup = { name: string; saving: boolean; categoryId: string | null; items: PlanItem[] };
export type MonthlyDraft = { salary: string; groups: PlanGroup[]; integrated?: boolean };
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

export const filled = (i: PlanItem) => !!(i.name.trim() || i.amount.trim() || i.paid || i.link);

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
    name: g.name.trim(), saving: g.saving, categoryId: g.categoryId,
    items: g.items.filter(filled).map(i => ({
      id: i.id, name: i.name.trim(), amount: money(i.amount), paid: i.paid, spendingType: i.spendingType,
      link: i.link && { kind: i.link.kind, id: i.link.id },
    })),
  })).filter(g => g.items.length);
  invalid ||= groups.some(g => !g.name || g.items.some(i => !i.name));
  return { values: { integrated: !!draft.integrated, salary, groups }, invalid };
}

export function monthlyEdits(draft: MonthlyDraft, saved: MonthlyDraft | null, defaultGroup: string) {
  const { values, invalid } = editableValues(draft);
  const empty = !values.groups.length;
  // A newly typed heading must not disappear when another complete group is saved.
  const pendingHeading = draft.groups.some(g => !g.items.some(filled) && g.name.trim() &&
    g.name.trim() !== defaultGroup && !saved?.groups.some(row => row.name === g.name.trim()));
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
      if (!group.saving && item.paid) paid = paid.plus(amount);
    }
    if (group.saving) savings = savings.plus(subtotal);
    else commitments = commitments.plus(subtotal);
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
export function parseBudgetNote(text: string, defaultGroup: string): ParsedNote {
  const result: ParsedNote = { draft: { salary: "", groups: [] }, errors: [], month: null, tooLarge: text.length > maxPaste };
  if (result.tooLarge) return result;
  const { draft, errors } = result;
  let group: PlanGroup | undefined;
  let count = 0;
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  function addGroup(name: string) {
    group = { name, saving: savingsName.test(words(name)), categoryId: null, items: [] };
    draft.groups.push(group);
    if (draft.groups.length > maxGroups) result.tooLarge = true;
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
    const current = !bullet && savingsName.test(words(name)) && !group?.saving
      ? addGroup(name) : group ?? addGroup(defaultGroup);
    current.items.push({ id: crypto.randomUUID(), name, amount, paid: !!check && /✅|☑|[xX]/u.test(check[1]) });
    if (++count > maxItems) { result.tooLarge = true; break; }
  }
  draft.groups = draft.groups.filter(g => g.items.length);
  return result;
}
