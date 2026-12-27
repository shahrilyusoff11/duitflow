import { Decimal } from "./money";
import { amountValue, type MonthlyDraft, type PlanItem, type PlanLink } from "./monthly-draft";

export type Target = PlanLink & {
  name: string; version: number; telegram?: boolean; due?: string; wallet?: string | null;
  available?: string; expected?: string;
};
export type Activity = {
  income: string; salary: string | null;
  receipts: { id: string; itemId: string; amount: string | null }[];
  expenses: { categoryId: string; billId: string | null; amount: string }[];
  debts: { id: string; amount: string }[];
  deposits: { id: string; amount: string }[];
};
export const linkKey = (link: PlanLink) => link.kind + ":" + link.id;
const sum = (values: { amount: string | null }[]) => values.reduce((n, v) => n.plus(v.amount ?? 0), new Decimal(0));
const fixed = (n: Decimal) => n.toFixed(2);
const zero = () => new Decimal(0);

// Original receipts are already excluded from the expense buckets by the
// scoped read. Consume bill receipts before routing any remaining category spend.
// Keep the buckets disjoint even in a draft with a duplicated choice.
export function projectMonth(draft: MonthlyDraft, activity: Activity) {
  const { expenses, receipts, debts, deposits } = activity;
  const plannedSalary = amountValue(draft.salary) ?? new Decimal(activity.salary ?? activity.income);
  const bills = new Set(draft.groups.flatMap(g => g.items.flatMap(i => i.link?.kind === "bill" ? [i.link.id] : [])));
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
  const totalActual = ledger.plus(sum(debts)).plus(sum(deposits));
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
      const checked = tracked ? used.gte(limit) && used.gt(0) || (item.link?.kind === "bill" && used.gt(0)) : item.paid;
      const covered = checked ? limit : Decimal.min(limit, used);
      if (!g.saving) paid = paid.plus(covered);
      planned = planned.plus(limit);
      actual = actual.plus(used);
      excess = excess.plus(Decimal.max(0, used.minus(limit)));
      return { id: item.id, name: item.name, link: item.link, tracked, checked, shared,
        planned: fixed(limit), actual: fixed(used), left: fixed(limit.minus(covered)) };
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
  const free = plannedSalary.minus(committed).minus(savings);
  return { groups, salary: fixed(plannedSalary), income: activity.income, committed: fixed(committed), savings: fixed(savings),
    paid: fixed(paid), unpaid: fixed(committed.minus(paid)), outside: fixed(outside), over: fixed(over),
    free: fixed(free), projected: fixed(free.minus(over).minus(outside)), actual: fixed(totalActual),
    recordedBalance: fixed(new Decimal(activity.income).minus(totalActual)), ledger: fixed(ledger),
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
