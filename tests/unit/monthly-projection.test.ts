import { describe, expect, it } from "vitest";
import { linkedLimits, monthlyRows, openAllocations, projectMonth, spendingType, suggestCreation, suggestItem, suggestLink, type Activity, type Target } from "@/lib/finance/monthly-projection";
import { moveItem, parseBudgetNote, summarizePlan, type MonthlyDraft, type PlanLink } from "@/lib/finance/monthly-draft";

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
  it("keeps surplus separate from linked savings and reserves the unpaid part exactly once", () => {
    const draft = { salary: "950.01", integrated: true, groups: [
      { name: "Goals", categoryId: null, saving: true, items: [line("bike", "100", { kind: "goal", id: "bike" })] },
      { name: "Everyday", categoryId: null, saving: false, items: [line("Makan", "350")] },
    ] };
    const activity = { salary: null, income: "950.01", expenses: [], receipts: [], debts: [],
      deposits: [{ id: "bike", amount: "25.00" }], surplusSaved: "500.01" };
    const open = projectMonth(draft, activity);
    expect(open).toMatchObject({ saved: "525.01", surplusSaved: "500.01", savingsLeft: "75.00",
      recordedBalance: "425.00", projected: "0.00", over: "0.00", outside: "0.00", closable: "350.00" });
    expect(open.groups[0].items[0]).toMatchObject({ actual: "25.00", left: "75.00" });
    expect(projectMonth(draft, { ...activity, closeChoice: "carry" })).toMatchObject({
      projected: "350.00", closable: "350.00", safe: "350.00",
    });
    expect(projectMonth(draft, { ...activity, income: "600.01" }).closable).toBe("0.00");
  });
  it("keeps a heading-free paste flat and excludes savings from shared spending after moving a row", () => {
    const { draft } = parseBudgetNote("Makan RM 30\nSimpanan RM 80\nPasar\n- Sayur RM 10");
    expect(draft.groups[0]).toMatchObject({ ungrouped: true, name: "" });
    expect(summarizePlan(draft)).toMatchObject({ savings: "80.00", commitments: "40.00" });
    draft.groups[1].categoryId = "food";
    draft.groups = moveItem(draft.groups, 0, draft.groups[0].items[1], 1);
    const result = projectMonth(draft, activity);
    expect(result).toMatchObject({ savings: "80.00", saved: "0.00", flexible: "40.00", flexibleSpent: "46.01" });
    expect(monthlyRows(result).map(row => row.name)).toEqual(["Makan", "Pasar"]);
    expect(openAllocations(result).pending).toEqual([]);
    expect(linkedLimits(result)[0].limit).toBe("10.00");
  });
  it("allocates each receipt once and protects unused envelopes", () => {
    const plan = projectMonth(draft, activity);
    expect(plan).toMatchObject({ committed: "35.00", paid: "21.00", marked: "15.00", unpaid: "0.00",
      flexible: "45.00", flexibleSpent: "35.01", flexibleLeft: "9.99", actual: "56.01", over: "1.00", free: "40.00",
      projected: "39.00", recordedBalance: "33.99", outside: "0.00" });
    expect(linkedLimits(plan)).toEqual([{ id: "food", name: "Shared", limit: "35.00", spent: "25.01" }]);
    expect(plan.groups[0].items.map(i => i.actual)).toEqual(["25.00", "0.01", "10.00", "21.00"]);
  });
  it("uses income when salary is missing and counts only uncovered costs and excess against free cash", () => {
    const plan = projectMonth(draft, { ...activity, salary: null, debts: [{ id: "extra", amount: "4.01" }],
      expenses: [...activity.expenses, { categoryId: "food", billId: null, amount: "13.00" }] });
    expect(plan).toMatchObject({ free: "10.00", paid: "21.00", flexibleSpent: "48.01", flexibleLeft: "0.00",
      planSpend: "73.02", over: "4.01", outside: "4.01", projected: "1.98", recordedBalance: "16.98" });
    expect(linkedLimits(plan)[0].spent).toBe("38.01");
  });
  it("uses one category pool across explicit links and group defaults", () => {
    const link: PlanLink = { kind: "category", id: "loan" };
    const report = projectMonth({ salary: "900", groups: [
      { name: "", ungrouped: true, saving: false, categoryId: null, items: [
        line("Loan 1", "100", link), line("Loan 2", "160", link),
      ] },
      { name: "Other loan", saving: false, categoryId: "loan", items: [line("Loan 3", "40")] },
    ] }, { ...activity, receipts: [], expenses: [{ categoryId: "loan", billId: null, amount: "315.25" }] });
    expect(report.groups.flatMap(g => g.items.map(i => i.actual))).toEqual(["100.00", "160.00", "55.25"]);
    expect(report.groups.flatMap(g => g.items).every(i => i.categoryId === "loan" && i.sharedCategory)).toBe(true);
    expect(report.groups[1].items[0].difference).toBe("-15.25");
    expect(report).toMatchObject({ flexible: "300.00", flexibleSpent: "315.25", ledger: "315.25", over: "15.25", outside: "0.00" });
    expect(linkedLimits(report)).toEqual([{ id: "loan", name: "Loan 1 / Loan 2 …", limit: "300.00", spent: "315.25" }]);
  });
  it("keeps a deleted receipt out of actuals and leaves a manual check out of the ledger", () => {
    const plan = projectMonth(draft, { ...activity, receipts: [{ ...activity.receipts[0], amount: null }], expenses: [] });
    expect(plan).toMatchObject({ paid: "0.00", marked: "15.00", unpaid: "20.00", flexibleLeft: "45.00", actual: "0.00", projected: "40.00" });
  });
  it("keeps food and transport out of the unpaid list while reserving both until close", () => {
    const report = projectMonth({ salary: "1500", integrated: true, groups: [
      { name: "Daily", categoryId: null, saving: false, items: [
        line("Makan", "600", { kind: "category", id: "food" }),
        line("Transport", "90", { kind: "category", id: "travel" }),
      ] },
    ] }, { salary: null, income: "1500", receipts: [], deposits: [], debts: [], expenses: [
      { categoryId: "food", billId: null, amount: "10.00" },
      { categoryId: "travel", billId: null, amount: "20.00" },
    ] });
    expect(report).toMatchObject({ committed: "0.00", paid: "0.00", unpaid: "0.00", flexible: "690.00",
      flexibleSpent: "30.00", flexibleLeft: "660.00", safe: "810.00", projected: "810.00", closable: "1470.00" });
    expect(openAllocations(report)).toMatchObject({ pending: [], flexible: [{ left: "590.00" }, { left: "70.00" }] });
  });

  it("separates a discounted bill, a fixed category, flexible spending and savings even across a shared category", () => {
    const report = projectMonth({ salary: "1000", integrated: true, groups: [
      { name: "Mixed", categoryId: "daily", saving: false, items: [
        line("Studio", "100", { kind: "bill", id: "sub" }),
        { ...line("Travel", "40", { kind: "category", id: "pass" }), spendingType: "fixed" },
        line("Cafe", "90"),
      ] },
      { name: "Goals", categoryId: null, saving: true, items: [
        line("Trip", "50", { kind: "goal", id: "trip" }), { ...line("Cash", "30"), paid: true },
      ] },
    ] }, { salary: null, income: "1000", reserve: "15.00", receipts: [], debts: [],
      deposits: [{ id: "trip", amount: "20.00" }], expenses: [
        { categoryId: "daily", billId: "sub", amount: "80.00" },
        { categoryId: "daily", billId: null, amount: "30.00" },
        { categoryId: "pass", billId: null, amount: "10.00" },
      ] });
    expect(report).toMatchObject({ committed: "140.00", paid: "90.00", unpaid: "30.00", released: "20.00",
      flexible: "90.00", flexibleSpent: "30.00", flexibleLeft: "60.00",
      savings: "95.00", saved: "20.00", savingsLeft: "75.00", allocated: "325.00",
      free: "690.00", projected: "710.00", safe: "710.00", closable: "770.00", actual: "140.00", outside: "0.00" });
    expect(openAllocations(report)).toMatchObject({ pending: [{ name: "Travel" }], flexible: [{ name: "Cafe" }] });
    expect(linkedLimits(report)).toMatchObject([{ spent: "10.00" }, { spent: "30.00" }]);
  });

  it("accounts for each manual mark once, with zero actual expense and zero deposit", () => {
    const marked = (name: string, amount: string) => ({ ...line(name, amount), paid: true });
    const report = projectMonth({ salary: "300", groups: [
      { name: "Mixed", categoryId: null, saving: false, items: [marked("Rent", "80"), marked("Makan", "50")] },
      { name: "Cash", categoryId: null, saving: true, items: [marked("Trip", "25")] },
    ] }, { salary: null, income: "280", receipts: [], expenses: [], debts: [], deposits: [] });
    expect(report).toMatchObject({ fixedMarked: "80.00", flexibleMarked: "50.00", paid: "0.00", flexibleSpent: "0.00",
      saved: "0.00", savingsLeft: "25.00", actual: "0.00", projected: "145.00", safe: "125.00", closable: "125.00" });
    expect(openAllocations(report)).toEqual({ pending: [], flexible: [] });
  });

  it("leaves category spend outside when a group has only separately linked items", () => {
    const report = projectMonth({ salary: "100", groups: [
      { name: "Mixed", saving: false, categoryId: "food", items: [line("Studio", "20", { kind: "bill", id: "cafe" })] },
    ] }, { ...activity, receipts: [] });
    expect(report).toMatchObject({ paid: "21.00", flexibleSpent: "0.00", over: "1.00", outside: "25.01",
      projected: "53.99", actual: "46.01", planSpend: "46.01" });
    expect(linkedLimits(report)).toEqual([]);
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
    expect(projectMonth(draft,{...payment,billPrices:{c:"70.00"}})).toMatchObject({
      safe:"100.00",unpaid:"30.00",released:"0.00",held:"30.00",liquid:"100.00" });
    expect(projectMonth(draft,{...payment,billPrices:{c:"110.00"}})).toMatchObject({ safe:"90.00",unpaid:"70.00",projected:"90.00" });
  });

  it("keeps the before-floor balance for the dashboard when planned income hasn't arrived", () => {
    const report = projectMonth(draft, { ...activity, income: "0.00", carry: "5.00", reserve: "35.00" });
    expect(report).toMatchObject({ projected: "44.00", liquid: "-76.00", safe: "0.00", held: "0.00" });
  });

  it("defaults everyday notes to flexible and respects the user's choice", () => {
    for (const name of ["Makan","Makanan & Minuman","Transport","Pengangkutan","Lain-lain","Food","Food & Drinks"]) expect(spendingType(line(name,"12"))).toBe("flexible");
    expect(spendingType({ ...line("Makan","12"),spendingType:"fixed" })).toBe("fixed");
    expect(spendingType(line("Loan","12"))).toBe("fixed");
  });
  it("offers shortcuts for bill and savings names without treating a drink as a bill", () => {
    const internet = line("Internet", "89");
    expect(suggestCreation(internet, false, [])).toBe("bill");
    expect(suggestCreation(line("Bil air", "30"), false, [])).toBe("bill");
    expect(suggestCreation(line("Air", "2"), false, [])).toBeUndefined();
    expect(suggestCreation(line("Tabung cuti", "50"), true, [])).toBe("goal");
    expect(suggestCreation({ ...internet, paid: true }, false, [])).toBeUndefined();
    expect(suggestCreation(internet, false, [{ kind: "bill", id: "a", name: "INTERNET", version: 1 }])).toBeUndefined();
  });
  it("suggests one exact or alias match and refuses ambiguous matches", () => {
    const goal: Target = { kind: "goal", id: "holiday", name: "Cuti", version: 0 };
    expect(suggestItem(line("Tabung cuti", "100"), false, [goal])).toBe(goal);
    expect(suggestItem(line("Cuti", "100"), false, [goal, { ...goal, kind: "category" }])).toBeUndefined();
    const item = line("Makan", "10");
    const target: Target = { kind: "category", id: "food", name: "Makanan & Minuman", version: 0 };
    expect(suggestLink(item, false, [target])).toBe(target);
    expect(suggestLink(item, false, [target, { ...target, id: "more" }])).toBeUndefined();
    expect(suggestLink(item, true, [target])).toBeUndefined();
    expect(item.link).toBeUndefined();
  });
});
