import { Decimal } from "./money";
import { amountValue, isSaving, type MonthlyDraft, type PlanItem, type PlanLink } from "./monthly-draft";

export type Target = PlanLink & {
  name: string; version: number; variable?:boolean; telegram?: boolean; due?: string; scheduled?: string; wallet?: string | null;
  available?: string; expected?: string; completed?: boolean; active?: boolean; outstanding?: string;
};
export type Activity = {
  income: string; salary: string | null; template?: string; payday?: number;
  billOpen?: Record<string,string>; futureIncome?: string;
  billPrices?: Record<string,string>;
  carry?: string; paydaySurplus?: string; paydayIncome?: string; reserve?: string; cashExpenses?: string;
  closeChoice?: string | null; closeAmount?: string | null;
  receipts: { id: string; itemId: string; amount: string | null }[];
  expenses: { categoryId: string; billId: string | null; amount: string; partial?: boolean; transactionId?: string }[];
  debts: { id: string; amount: string }[];
  deposits: { id: string; amount: string }[];
  surplusSaved?: string;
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
  // Income received during the pre-payday days is in both the confirmed
  // surplus and the ledger. It cannot fund the same plan twice.
  const paydayIncome = new Decimal(activity.paydayIncome ?? 0);
  const plannedSalary = amountValue(draft.salary) ?? (activity.salary !== null ? new Decimal(activity.salary)
    : Decimal.max(0, new Decimal(activity.income).minus(paydayIncome)));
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
  // Surplus is extra even when the same goal has a regular budget item.
  const surplusSaved = new Decimal(activity.surplusSaved ?? 0);
  const regular = sum(debts).plus(sum(deposits));
  const totalActual = ledger.plus(regular);
  const other = regular.plus(surplusSaved);
  const carry = new Decimal(activity.carry ?? 0);
  const reserve = new Decimal(activity.reserve ?? 0);
  let held = zero(), upcomingExcess = zero();
  let committed = zero(), paid = zero(), unpaid = zero();
  let flexible = zero(), flexibleSpent = zero(), flexibleLeft = zero();
  let savings = zero(), saved = zero(), unspentSavings = zero();
  let released = zero(), over = zero(), matched = zero();
  let fixedMarked = zero(), flexibleMarked = zero();
  const pinned = new Map(receipts.map(r => [r.itemId, r]));
  const categoryByItem = new Map<string, string>();
  const lastByCategory = new Map<string, string>();
  const sharedCategories = new Set<string>();
  // Categories are shared across explicit links and group defaults. Reserve
  // category overflow for the last eligible row in the editor's order.
  for (const group of draft.groups) for (const item of group.items) {
    if (isSaving(group, item) || item.create || !amountValue(item.amount)) continue;
    const category = item.link?.kind === "category" ? item.link.id
      : !item.link && !pinned.has(item.id) ? group.categoryId : null;
    if (!category) continue;
    categoryByItem.set(item.id, category);
    if (lastByCategory.has(category)) sharedCategories.add(category);
    lastByCategory.set(category, item.id);
  }
  const groups = draft.groups.map(g => {
    let planned = zero(), actual = zero(), excess = zero();
    const items = g.items.map(item => {
      const limit = amountValue(item.amount) ?? zero();
      const receipt = pinned.get(item.id);
      const saving = isSaving(g, item);
      const shared = !saving && !item.link && !item.create && !receipt && !!g.categoryId;
      const tracked = !!(receipt || item.link || item.create || shared);
      let used = new Decimal(receipt?.amount ?? 0);
      if (item.link && item.link.kind !== "category") used = used.plus(take(linkKey(item.link)));
      const category = categoryByItem.get(item.id);
      if (category) {
        const key = "category:" + category;
        const remaining = amounts.get(key) ?? zero();
        const share = lastByCategory.get(category) === item.id ? remaining
          : Decimal.min(remaining, Decimal.max(0, limit.minus(used)));
        amounts.set(key, remaining.minus(share));
        used = used.plus(share);
      }
      const bill = item.link?.kind === "bill" ? item.link.id : null;
      const fixedCost = !saving && spendingType(item, !!g.categoryId) === "fixed";
      const categoryDone = fixedCost && item.link?.kind === "category" && item.paid && used.gt(0);
      const openBill = bill && activity.billOpen?.[bill];
      const checked = bill ? !openBill && settled.has(bill) : tracked ? categoryDone || (used.gte(limit) && used.gt(0)) : item.paid;
      const unused = Decimal.max(0, limit.minus(used));
      const release = fixedCost && checked && tracked ? unused : zero();
      released = released.plus(release);
      const pendingBill = openBill ? used.plus(openBill).toFixed(2) : bill && !checked && activity.billPrices?.[bill];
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
        categoryId: category ?? null, sharedCategory: !!category && sharedCategories.has(category),
        difference: fixed(limit.minus(used)),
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
  const projected = free.plus(released).minus(over).minus(outside).minus(upcomingExcess).minus(surplusSaved);
  const unlinked = Object.entries(activity.billOpen ?? {}).reduce((n,[id,price]) => bills.has(id) ? n : n.plus(price),zero());
  const received = new Decimal(activity.income).minus(activity.futureIncome ?? 0);
  const recorded = received.minus(cashLedger).minus(other);
  const marked = fixedMarked.plus(flexibleMarked);
  const liquid = recorded.plus(carry).minus(paydayIncome).minus(unpaid).minus(flexibleLeft).minus(held).minus(marked).minus(unspentSavings);
  const safe = Decimal.min(projected, liquid);
  // The flexible envelope has already been reserved in liquid.
  const funded = safe.plus(flexibleLeft).minus(unlinked);
  const everyday = Decimal.max(0,flexible.gt(0) ? Decimal.min(flexibleLeft,funded) : funded);
  // Only recorded, unreserved cash can go to the next month. Unused flexible
  // envelopes expire at close. Fixed obligations and savings stay reserved.
  const closable = Decimal.max(0, safe.plus(flexibleLeft));
  const closed = !!activity.closeChoice;
  return { groups, everyday: fixed(everyday), unlinked: fixed(unlinked), salary: fixed(plannedSalary), income: fixed(received), allocated: fixed(allocated.plus(reserve)),
    committed: fixed(committed), paid: fixed(paid), unpaid: fixed(unpaid),
    flexible: fixed(flexible), flexibleSpent: fixed(flexibleSpent), flexibleLeft: fixed(flexibleLeft),
    savings: fixed(savings.plus(reserve)), saved: fixed(saved.plus(surplusSaved)), savingsLeft: fixed(unspentSavings.plus(reserve)),
    surplusSaved: fixed(surplusSaved),
    fixedMarked: fixed(fixedMarked), flexibleMarked: fixed(flexibleMarked),
    marked: fixed(marked), outside: fixed(outside), over: fixed(over),
    free: fixed(free), projected: fixed(closed ? projected.plus(flexibleLeft) : projected),
    actual: fixed(cashLedger.plus(other)), recordedBalance: fixed(recorded),
    held: fixed(held), liquid: fixed(liquid),
    released: fixed(released), carry: fixed(carry), paydaySurplus: activity.paydaySurplus ?? "0.00", reserve: fixed(reserve),
    paydayIncome: fixed(paydayIncome),
    safe: fixed(closed ? closable : Decimal.max(0,safe)), upcomingExcess: fixed(upcomingExcess), closable: fixed(closable),
    allocationSpend: fixed(ledger), planSpend: fixed(paid.plus(flexibleSpent).plus(outside)), ledger: fixed(cashLedger),
    deposits: fixed(sum(deposits).plus(surplusSaved)), repayments: fixed(sum(debts)) };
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
    : g.items.map(({ name, planned, actual, difference }) => ({ name, planned, actual, difference })));
}

export function linkedLimits(report: Projection) {
  const totals = new Map<string, { limit: Decimal; spent: Decimal; labels: Set<string> }>();
  for (const group of report.groups) for (const item of group.items) {
    const category = item.categoryId;
    if (!category) continue;
    const total = totals.get(category) ?? { limit: zero(), spent: zero(), labels: new Set<string>() };
    total.limit = total.limit.plus(item.planned);
    total.spent = total.spent.plus(item.actual);
    total.labels.add(item.shared ? group.name : item.name);
    totals.set(category, total);
  }
  return Array.from(totals, ([id, total]) => {
    const labels = Array.from(total.labels);
    return {
      id, limit: fixed(total.limit), spent: fixed(total.spent),
      name: labels.slice(0, 2).join(" / ") + (labels.length > 2 ? " …" : ""),
    };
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
