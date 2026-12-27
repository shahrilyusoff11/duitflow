import { describe, expect, it } from "vitest";
import { linkedLimits, projectMonth, suggestLink, type Activity, type Target } from "@/lib/finance/monthly-projection";
import type { MonthlyDraft, PlanLink } from "@/lib/finance/monthly-draft";

const line = (id: string, amount: string, link?: PlanLink) => ({ id, name: id, paid: false, amount, link });
const draft: MonthlyDraft = { integrated: true, salary: "", groups: [
  { name: "Shared", categoryId: "food", saving: false, items: [line("first", "25"), line("second", "10"),
    line("receipt", "10"), line("scheduled", "20", { kind: "bill", id: "cafe" })] },
  { name: "Manual", categoryId: null, saving: false, items: [{ ...line("cash", "15"), paid: true }] },
] };
const activity: Activity = {
  salary: "120.00", income: "90.00", debts: [], deposits: [],
  expenses: [{ categoryId: "food", billId: "cafe", amount: "21.00" }, { categoryId: "food", billId: null, amount: "25.01" }],
  receipts: [{ id: "id", itemId: "receipt", amount: "10.00" }],
};

describe("monthly coverage", () => {
  it("allocates each receipt once and protects unused envelopes", () => {
    const plan = projectMonth(draft, activity);
    expect(plan).toMatchObject({ paid: "70.01", unpaid: "9.99", actual: "56.01", over: "1.00", free: "40.00",
      projected: "39.00", recordedBalance: "33.99", outside: "0.00" });
    expect(linkedLimits(plan)).toEqual([{ id: "food", name: "Shared", limit: "35.00", spent: "25.01" }]);
    expect(plan.groups[0].items.map(i => i.actual)).toEqual(["25.00", "0.01", "10.00", "21.00"]);
  });
  it("uses income when salary is missing and counts only uncovered costs and excess against free cash", () => {
    const plan = projectMonth(draft, { ...activity, salary: null, debts: [{ id: "extra", amount: "4.01" }],
      expenses: [...activity.expenses, { categoryId: "food", billId: null, amount: "13.00" }] });
    expect(plan).toMatchObject({ free: "10.00", over: "4.01", outside: "4.01", projected: "1.98", recordedBalance: "16.98" });
    expect(linkedLimits(plan)[0].spent).toBe("38.01");
  });
  it("keeps a deleted receipt out of actuals and leaves a manual check out of the ledger", () => {
    const plan = projectMonth(draft, { ...activity, receipts: [{ ...activity.receipts[0], amount: null }], expenses: [] });
    expect(plan).toMatchObject({ paid: "15.00", unpaid: "65.00", actual: "0.00", projected: "40.00" });
  });
  it("suggests one exact or alias match and refuses ambiguous matches", () => {
    const item = line("Makan", "10");
    const target: Target = { kind: "category", id: "food", name: "Makanan & Minuman", version: 0 };
    expect(suggestLink(item, false, [target])).toBe(target);
    expect(suggestLink(item, false, [target, { ...target, id: "more" }])).toBeUndefined();
    expect(suggestLink(item, true, [target])).toBeUndefined();
    expect(item.link).toBeUndefined();
  });
});
