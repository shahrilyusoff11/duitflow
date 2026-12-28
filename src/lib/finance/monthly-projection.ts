import { Decimal } from "./money";
import { amountValue, isSaving, type MonthlyDraft, type PlanItem, type PlanLink } from "./monthly-draft";

export type Target = PlanLink & {
  name: string; version: number; telegram?: boolean; due?: string; scheduled?: string; wallet?: string | null;
  available?: string; expected?: string; completed?: boolean; active?: boolean; outstanding?: string;
};
export type Activity = {
  income: string; salary: string | null;
  billPrices?: Record<string,string>;
  carry?: string; reserve?: string; cashExpenses?: string;
  closeChoice?: string | null; closeAmount?: string | null;
  receipts: { id: string; itemId: string; amount: string | null }[];
  expenses: { categoryId: string; billId: string | null; amount: string; partial?: boolean }[];
  debts: { id: string; amount: string }[];
  deposits: { id: string; amount: string }[];
};
export const linkKey = (link: PlanLink) => link.kind + ":" + link.id;
const sum = (values: { amount: string | null }[]) => values.reduce((n, v) => n.plus(v.amount ?? 0), new Decimal(0));
const fixed = (n: Decimal) => n.toFixed(2);
const zero = () => new Decimal(0);

// Suggested defaults only. A saved user choice takes precedence for ordinary items.
export function spendingType(i: PlanItem, shared = false) {
  if (i.link?.kind === "bill" || i.link?.kind === "debt" || i.create?.kind === "bill") return "fixed";
  const everyday = /^(?:makan(?:an)?(?: (?:&|dan) minuman)?|food (?:&|and) drinks?|makan (?:pagi|tengah hari|malam)|sarapan|minum(?:an)?|transport(?:ation)?|pengangkutan|minyak|petrol|tol|lain[- ]lain|perbelanjaan lain|food|meals?|fuel|groceries|miscellaneous)$/iu.test(i.name.trim());
  return i.spendingType ?? (shared || i.link?.kind === "category" || i.create?.kind === "category" || everyday ? "flexible" : "fixed");
}

// The scoped read already removes pinned receipts. Allocate bill receipts
// before routing the remaining category spend. Each bucket is consumed once.
export function projectMonth(draft: MonthlyDraft, activity: Activity) {
  const { expenses, receipts, debts, deposits } = activity;
  const plannedSalary = amountValue(draft.salary) ?? new Decimal(activity.salary ?? activity.income);
  const bills = new Set(draft.groups.flatMap(g => g.items.flatMap(i => i.link?.kind === "bill" ? [i.link.id] : [])));
  const settled = new Set(expenses.flatMap(r => r.billId && !r.partial ? [r.billId] : []));
  const amounts = new Map<string, Decimal>();
  for (const r of expenses) {
    const key = r.billId && bills.has(r.billId) ? "bill:" + r.billId : "category:" + r.categoryId;
    amounts.set(key, (amounts.get(key) ?? zero()).plus(r.amount));
  }
  for (const r of debts) amounts.set("debt:" + r.id, new Decimal(r.amount));
  for (const r of deposits) amounts.set("goal:" + r.id, new Decimal(r.amount));
  function take(key: string) {
    const value = amounts.get(key) ?? zero();
    amounts.delete(key);
    return value;
  }
  const ledger = sum(expenses).plus(sum(receipts));
  const cashLedger = new Decimal(activity.cashExpenses ?? ledger);
  const other = sum(debts).plus(sum(deposits));
  const totalActual = ledger.plus(other);
  const carry = new Decimal(activity.carry ?? 0);
  const reserve = new Decimal(activity.reserve ?? 0);
  let held = zero(), upcomingExcess = zero();
  let committed = zero(), paid = zero(), unpaid = zero();
  let flexible = zero(), flexibleSpent = zero(), flexibleLeft = zero();
  let savings = zero(), saved = zero(), unspentSavings = zero();
  let released = zero(), over = zero(), matched = zero();
  let fixedMarked = zero(), flexibleMarked = zero();
  const pinned = new Map(receipts.map(r => [r.itemId, r]));
  const groups = draft.groups.map(g => {
    let planned = zero(), actual = zero(), excess = zero();
    // Route overflow to the last eligible row so its type and the category
    // total agree. With no eligible row the expense stays outside the plan.
    const lastShared = g.categoryId && g.items.findLast(i => !i.link && !i.create && !isSaving(g,i) && !pinned.has(i.id) && amountValue(i.amount));
    let poolLeft = lastShared ? take("category:" + g.categoryId) : zero();
    const items = g.items.map(item => {
      const limit = amountValue(item.amount) ?? zero();
      const receipt = pinned.get(item.id);
      const saving = isSaving(g, item);
      const shared = !saving && !item.link && !item.create && !receipt && !!g.categoryId;
      const tracked = !!(receipt || item.link || item.create || shared);
      let used = new Decimal(receipt?.amount ?? 0);
      if (item.link) used = used.plus(take(linkKey(item.link)));
      if (shared) {
        used = item === lastShared ? poolLeft : Decimal.min(poolLeft, limit);
        poolLeft = poolLeft.minus(used);
      }
      const bill = item.link?.kind === "bill" ? item.link.id : null;
      const fixedCost = !saving && spendingType(item, !!g.categoryId) === "fixed";
      const categoryDone = fixedCost && item.link?.kind === "category" && item.paid && used.gt(0);
      const checked = bill ? settled.has(bill) : tracked ? categoryDone || (used.gte(limit) && used.gt(0)) : item.paid;
      const unused = Decimal.max(0, limit.minus(used));
      const release = fixedCost && checked && tracked ? unused : zero();
      released = released.plus(release);
      const pendingBill = bill && !checked && activity.billPrices?.[bill];
      const left = checked ? zero() : pendingBill ? Decimal.max(0,new Decimal(pendingBill).minus(used)) : unused;
      // A partial payment does not release any spare allocation. Reserve
      // the remainder of the actual bill even when the plan was too low.
      if (pendingBill) {
        held = held.plus(Decimal.max(0,unused.minus(left)));
        upcomingExcess = upcomingExcess.plus(Decimal.max(0,left.minus(unused)));
      }
      // Every allocation and matched amount belongs to exactly one type,
      // even in a group that mixes bills and everyday spending.
      if (saving) {
        savings = savings.plus(limit);
        saved = saved.plus(used);
        unspentSavings = unspentSavings.plus(unused);
      } else if (fixedCost) {
        committed = committed.plus(limit);
        paid = paid.plus(used);
        unpaid = unpaid.plus(left);
        if (!tracked && checked) fixedMarked = fixedMarked.plus(limit);
      } else {
        flexible = flexible.plus(limit);
        flexibleSpent = flexibleSpent.plus(used);
        flexibleLeft = flexibleLeft.plus(left);
        if (!tracked && checked) flexibleMarked = flexibleMarked.plus(limit);
      }
      planned = planned.plus(limit);
      actual = actual.plus(used);
      excess = excess.plus(Decimal.max(0, used.minus(limit)));
      return { id: item.id, name: item.name, link: item.link, tracked, checked, shared, saving,
        planned: fixed(limit), actual: fixed(used), left: fixed(left), released: fixed(release), flexible: !saving && !fixedCost };
    });
    over = over.plus(excess);
    matched = matched.plus(actual);
    return { name: g.name, saving: g.saving, items, categoryId: g.categoryId, planned: fixed(planned),
      actual: fixed(actual), difference: fixed(planned.minus(actual)), excess: fixed(excess) };
  });
  const outside = totalActual.minus(matched);
  // Carry and earmarked savings are allocations, never new ledger income.
  const allocated = committed.plus(flexible).plus(savings);
  const free = plannedSalary.plus(carry).minus(allocated);
  const projected = free.plus(released).minus(over).minus(outside).minus(upcomingExcess);
  const recorded = new Decimal(activity.income).minus(cashLedger).minus(other);
  const marked = fixedMarked.plus(flexibleMarked);
  const liquid = recorded.plus(carry).minus(unpaid).minus(flexibleLeft).minus(held).minus(marked).minus(unspentSavings);
  const safe = Decimal.min(projected, liquid);
  // Only recorded, unreserved cash can go to the next month. Unused flexible
  // envelopes expire at close. Fixed obligations and savings stay reserved.
  const closable = Decimal.max(0, safe.plus(flexibleLeft));
  return { groups, salary: fixed(plannedSalary), income: activity.income, allocated: fixed(allocated.plus(reserve)),
    committed: fixed(committed), paid: fixed(paid), unpaid: fixed(unpaid),
    flexible: fixed(flexible), flexibleSpent: fixed(flexibleSpent), flexibleLeft: fixed(flexibleLeft),
    savings: fixed(savings.plus(reserve)), saved: fixed(saved), savingsLeft: fixed(unspentSavings.plus(reserve)),
    fixedMarked: fixed(fixedMarked), flexibleMarked: fixed(flexibleMarked),
    marked: fixed(marked), outside: fixed(outside), over: fixed(over),
    free: fixed(free), projected: fixed(projected), actual: fixed(cashLedger.plus(other)), recordedBalance: fixed(recorded),
    released: fixed(released), carry: fixed(carry), reserve: fixed(reserve), safe: fixed(Decimal.max(0,safe)), upcomingExcess: fixed(upcomingExcess), closable: fixed(closable),
    allocationSpend: fixed(ledger), planSpend: fixed(paid.plus(flexibleSpent).plus(outside)), ledger: fixed(cashLedger),
    deposits: fixed(sum(deposits)), repayments: fixed(sum(debts)) };
}
export type Projection = ReturnType<typeof projectMonth>;

export function openAllocations(report: Projection) {
  const items = report.groups.flatMap(g => g.items.filter(i => !i.saving && !i.checked && i.left !== "0.00"));
  return { pending: items.filter(i => !i.flexible), flexible: items.filter(i => i.flexible) };
}

// Show individual lines instead of a made-up heading in both reporting surfaces.
export function monthlyRows(report: Projection) {
  return report.groups.flatMap(g => g.name
    ? [{ name: g.name, planned: g.planned, actual: g.actual, difference: g.difference }]
    : g.items.map(i => ({ name: i.name, planned: i.planned, actual: i.actual,
      difference: fixed(new Decimal(i.planned).minus(i.actual)) })));
}

export function linkedLimits(report: Projection) {
  return report.groups.flatMap(g => {
    const rows = g.items.flatMap(i => i.link?.kind === "category" ?
      [{ id: i.link.id, limit: i.planned, spent: i.actual, name: i.name }] : []);
    const shared = g.items.filter(i => i.shared);
    if (g.categoryId && shared.length) {
      const total = (key: "planned" | "actual") => shared.reduce((n, i) => n.plus(i[key]), zero());
      rows.push({ id: g.categoryId, name: g.name, limit: fixed(total("planned")), spent: fixed(total("actual")) });
    }
    return rows;
  });
}

const normalize = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function suggestCreation(item: PlanItem, saving: boolean, targets: Target[]) {
  if (item.spendingType || item.paid) return;
  const name = normalize(item.name);
  if (!name || targets.some(o => normalize(o.name) === name)) return;
  if (/^(?:tabung|simpanan|savings?)\b/.test(name)) return "goal";
  // "Air" on its own could just be a drink.
  if (!saving && /^(?:bil|sewa|internet|elektrik|unifi|telefon|rent|electricity|water bill|phone)\b/.test(name)) return "bill";
}

// Direct row suggestions may offer a matching goal before a user picks a type.
// The bulk group dialog only suggests choices compatible with its current row.
export function suggestItem(item: PlanItem, saving: boolean, targets: Target[]) {
  const name = normalize(item.name);
  if (!name) return;
  if (!saving && !item.spendingType && item.saving !== false) {
    const matches = targets.filter(o => normalize(o.name) === name ||
      (o.kind === "goal" && normalize(o.name) === name.replace(/^(?:tabung|simpanan|savings?) /, "")));
    if (matches.length) return matches.length === 1 ? matches[0] : undefined;
  }
  return suggestLink(item, saving, targets);
}

export function suggestLink(item: PlanItem, saving: boolean, targets: Target[]) {
  const name = normalize(item.name);
  if (!name) return;
  const choices = targets.filter(o => saving === (o.kind === "goal"));
  const exact = choices.filter(o => normalize(o.name) === name);
  if (exact.length) return exact.length === 1 ? exact[0] : undefined;
  const synonyms: Record<string, string[]> = {
    "makanan minuman": ["makan", "makanan", "food", "meals", "minum"],
    pengangkutan: ["transport", "minyak", "petrol", "fuel"],
    "bil utiliti": ["topup", "top up", "utilities", "utiliti"],
    "lain lain": ["perbelanjaan lain", "others", "misc"],
    "keperluan rumah": ["house", "rumah", "sewa", "rent"],
  };
  const possible = choices.filter(o => o.kind === "category" && synonyms[normalize(o.name)]?.includes(name));
  if (possible.length === 1) return possible[0];
  if (saving && choices.length === 1) return choices[0];
  const matched = choices.filter(o => o.kind !== "category" && o.expected && amountValue(item.amount)?.eq(o.expected));
  return matched.length === 1 ? matched[0] : undefined;
}
