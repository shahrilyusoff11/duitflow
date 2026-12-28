import { Decimal } from "./money";
import { amountValue, type MonthlyDraft, type PlanItem, type PlanLink } from "./monthly-draft";

export type Target = PlanLink & {
  name: string; version: number; telegram?: boolean; due?: string; wallet?: string | null;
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
  if (i.link?.kind === "bill" || i.link?.kind === "debt") return "fixed";
  const everyday = /^(?:makan(?:an)?(?: (?:&|dan) minuman)?|makan (?:pagi|tengah hari|malam)|sarapan|minum(?:an)?|transport(?:ation)?|pengangkutan|minyak|petrol|tol|lain[- ]lain|perbelanjaan lain|food|meals?|fuel|groceries|miscellaneous)$/iu.test(i.name.trim());
  return i.spendingType ?? (shared || i.link?.kind === "category" || everyday ? "flexible" : "fixed");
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
  let released = zero(), flexibleLeft = zero(), marked = zero(), unpaid = zero(), saved = zero();
  let committed = zero(), savings = zero(), paid = zero(), over = zero(), matched = zero();
  const groups = draft.groups.map(g => {
    let planned = zero(), actual = zero(), excess = zero();
    const pool = g.categoryId ? take("category:" + g.categoryId) : zero();
    let poolLeft = pool;
    const items = g.items.map(item => {
      const limit = amountValue(item.amount) ?? zero();
      const receipt = receipts.find(r => r.itemId === item.id);
      const shared = !item.link && !receipt && !!g.categoryId;
      const tracked = !!(receipt || item.link || shared);
      let used = new Decimal(receipt?.amount ?? 0);
      if (item.link) used = used.plus(take(linkKey(item.link)));
      if (shared) {
        used = Decimal.min(poolLeft, limit);
        poolLeft = poolLeft.minus(used);
      }
      const bill = item.link?.kind === "bill" ? item.link.id : null;
      const fixedCost = !g.saving && spendingType(item, shared) === "fixed";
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
      if (!g.saving) {
        if (!tracked && checked) marked = marked.plus(limit);
        if (!fixedCost && !checked) flexibleLeft = flexibleLeft.plus(left);
        paid = paid.plus(used);
        unpaid = unpaid.plus(left);
      } else saved = saved.plus(Decimal.min(limit, used));
      planned = planned.plus(limit);
      actual = actual.plus(used);
      excess = excess.plus(Decimal.max(0, used.minus(limit)));
      return { id: item.id, name: item.name, link: item.link, tracked, checked, shared,
        planned: fixed(limit), actual: fixed(used), left: fixed(left), released: fixed(release), flexible: !g.saving && !fixedCost };
    });
    actual = actual.plus(poolLeft);
    excess = excess.plus(poolLeft);
    over = over.plus(excess);
    matched = matched.plus(actual);
    if (g.saving) savings = savings.plus(planned);
    else committed = committed.plus(planned);
    return { name: g.name, saving: g.saving, items, categoryId: g.categoryId, planned: fixed(planned),
      actual: fixed(actual), difference: fixed(planned.minus(actual)), excess: fixed(excess) };
  });
  const outside = totalActual.minus(matched);
  // Carry and earmarked savings are allocations, never new ledger income.
  const free = plannedSalary.plus(carry).minus(committed).minus(savings);
  const projected = free.plus(released).minus(over).minus(outside).minus(upcomingExcess);
  const recorded = new Decimal(activity.income).minus(cashLedger).minus(other);
  const unspentSavings = savings.minus(saved);
  const liquid = recorded.plus(carry).minus(unpaid).minus(held).minus(marked).minus(unspentSavings);
  const safe = Decimal.min(projected, liquid);
  // Only recorded, unreserved cash can go to the next month. Unused flexible
  // envelopes expire at close. Fixed obligations and savings stay reserved.
  const closable = Decimal.max(0, safe.plus(flexibleLeft));
  return { groups, salary: fixed(plannedSalary), income: activity.income, committed: fixed(committed), savings: fixed(savings.plus(reserve)),
    paid: fixed(paid), unpaid: fixed(unpaid), marked: fixed(marked), outside: fixed(outside), over: fixed(over),
    free: fixed(free), projected: fixed(projected), actual: fixed(cashLedger.plus(other)), recordedBalance: fixed(recorded),
    released: fixed(released), carry: fixed(carry), reserve: fixed(reserve), safe: fixed(Decimal.max(0,safe)), upcomingExcess: fixed(upcomingExcess), closable: fixed(closable),
    flexibleLeft: fixed(flexibleLeft), unspentSavings: fixed(unspentSavings), allocationSpend: fixed(ledger),
    planSpend: fixed(paid.plus(outside)), ledger: fixed(cashLedger),
    deposits: fixed(sum(deposits)), repayments: fixed(sum(debts)) };
}
export type Projection = ReturnType<typeof projectMonth>;

export function linkedLimits(report: Projection) {
  return report.groups.flatMap(g => {
    const rows = g.items.flatMap(i => i.link?.kind === "category" ?
      [{ id: i.link.id, limit: i.planned, spent: i.actual, name: i.name }] : []);
    const shared = g.items.filter(i => i.shared);
    if (g.categoryId && shared.length) {
      const total = (key: "planned" | "actual") => shared.reduce((n, i) => n.plus(i[key]), zero());
      const extra = new Decimal(g.actual).minus(g.items.reduce((n, i) => n.plus(i.actual), zero()));
      rows.push({ id: g.categoryId, name: g.name, limit: fixed(total("planned")), spent: fixed(total("actual").plus(extra)) });
    }
    return rows;
  });
}

const normalize = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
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
