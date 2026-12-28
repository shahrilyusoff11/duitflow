import { describe, expect, it } from "vitest";
import { linkedLimits, projectMonth, spendingType, suggestLink, type Activity, type Target } from "@/lib/finance/monthly-projection";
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
    expect(plan).toMatchObject({ paid: "56.01", marked: "15.00", unpaid: "9.99", actual: "56.01", over: "1.00", free: "40.00",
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
    expect(plan).toMatchObject({ paid: "0.00", marked: "15.00", unpaid: "65.00", actual: "0.00", projected: "40.00" });
  });
  it("releases a fixed allocation only after explicit completion and protects flexible funds until close", () => {
    const activity: Activity = { income:"200.00",salary:null,receipts:[],debts:[],deposits:[],
      expenses:[{ categoryId:"a",billId:null,amount:"40.00" }] };
    const project = (spendingType: "fixed" | "flexible", paid:boolean) => projectMonth({ salary:"200",groups:[
      { name:"test",saving:false,categoryId:null,items:[{...line("a","100",{kind:"category",id:"a"}),spendingType,paid}] },
    ] },activity);
    expect(project("fixed",false)).toMatchObject({ safe:"100.00",closable:"100.00",paid:"40.00",unpaid:"60.00" });
    expect(project("fixed",true)).toMatchObject({ safe:"160.00",released:"60.00",unpaid:"0.00" });
    expect(project("flexible",true)).toMatchObject({ safe:"100.00",released:"0.00",closable:"160.00" });
  });

  it("does not free a partial bill's allocation even if its actual price is below the plan", () => {
    const draft = { salary:"200",groups:[{ name:"test",saving:false,categoryId:null,
      items:[line("c","100",{kind:"bill",id:"c"})] }] };
    const payment: Activity = { income:"200.00",salary:null,receipts:[],debts:[],deposits:[],
      expenses:[{ billId:"c",categoryId:"a",amount:"40.00",partial:true }] };
    expect(projectMonth(draft,{...payment,billPrices:{c:"70.00"}})).toMatchObject({ safe:"100.00",unpaid:"30.00",released:"0.00" });
    expect(projectMonth(draft,{...payment,billPrices:{c:"110.00"}})).toMatchObject({ safe:"90.00",unpaid:"70.00",projected:"90.00" });
  });

  it("defaults everyday notes to flexible and respects the user's choice", () => {
    for (const name of ["Makan","Transport","Lain-lain","Food"]) expect(spendingType(line(name,"12"))).toBe("flexible");
    expect(spendingType({ ...line("Makan","12"),spendingType:"fixed" })).toBe("fixed");
    expect(spendingType(line("Loan","12"))).toBe("fixed");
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
