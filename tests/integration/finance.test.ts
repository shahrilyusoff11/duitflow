import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDatabase } from "../helpers/database";
import { fixtureSessionCookie } from "../helpers/session-cookie";
import { createAuth, type DuitFlowAuth } from "../../src/lib/auth/create-auth";
import type { PrismaClient } from "../../src/generated/prisma/client";

const context = vi.hoisted(() => ({ requestHeaders: new Headers(), auth: undefined as DuitFlowAuth | undefined, database: undefined as PrismaClient | undefined }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => context.requestHeaders, cookies: async () => new Map([["duitflow-language",{value:"ms"}]]) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getAuth: () => context.auth }));
vi.mock("@/lib/db", () => ({ getDatabase: () => context.database }));

import { projectMonth } from "../../src/lib/finance/monthly-projection";
import { dailyAmount } from "../../src/lib/finance/payday-balance";
import { Decimal } from "../../src/lib/finance/money";
import { monthlyMessage } from "../../src/lib/telegram/monthly";
import { accountReview, clearAccountData, saveAlerts } from "../../src/lib/finance/account-data";
import * as finance from "../../src/lib/finance/dal";
import { decidePayday, updateCycle } from "../../src/lib/finance/monthly-plan";
import { closeMonth, editMonthlyItem, getMonthlyPlan, monthlyHistory, monthlyPaymentSource, saveMonthlyPlan, monthlyMatches, postMonthlyPayment, removeMonthlyPlan } from "../../src/lib/finance/monthly-plan";
import { looseItems, type PlanItem } from "../../src/lib/finance/monthly-draft";
import { changeWallet, getWalletBook, getWalletOptions, getWalletPage } from "../../src/lib/finance/wallets";
import { getGoals, getDebts, savePlanning, getSalary } from "../../src/lib/finance/planning";
import { annualReport, projectReport } from "../../src/lib/finance/reports";
import { reviewLedger, exportLedger, header, parseCsv } from "../../src/lib/finance/csv";
import { parseDate, todayInMalaysia } from "../../src/lib/finance/dates";
import { regularCycle } from "../../src/lib/finance/budget-period";
import { runTelegramNotifications } from "../../src/lib/telegram/notifications";
import { unlinkTelegram } from "../../src/lib/telegram/dal";
import { draftTransaction, mutateFinance } from "../../src/app/(protected)/actions";

const environment = {
  BETTER_AUTH_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "synthetic-finance-secret-at-least-32-characters",
  GITHUB_CLIENT_ID: "synthetic-client", GITHUB_CLIENT_SECRET: "synthetic-secret",
};
let db: Awaited<ReturnType<typeof createTestDatabase>>;
let alice: string, bob: string, expense: string, income: string, foreignCategory: string;

async function signIn(userId: string) {
  const session = await db.prisma.session.create({ data: { userId, token: crypto.randomUUID(), expiresAt: new Date(Date.now() + 3600000) } });
  context.requestHeaders = new Headers({ cookie: fixtureSessionCookie(session.token, environment.BETTER_AUTH_SECRET) });
}
const transaction = (categoryId: string, amount = "12.50", occurredOn = "2026-11-01", type = "EXPENSE") => ({ categoryId, amount, occurredOn, type, description: "Synthetic record" });
const bill = (categoryId: string, nextDueOn: string, amount = "12.50") => ({ name: "Synthetic bill", categoryId, nextDueOn, amount, cadence: "MONTHLY", active: "yes" });

beforeAll(async () => {
  db = await createTestDatabase();
  Object.entries(environment).forEach(([key, value]) => vi.stubEnv(key, value));
  vi.stubEnv("DATABASE_URL", db.connectionString);
  context.database = db.prisma;
  context.auth = createAuth(db.prisma, environment);
});
beforeEach(async () => {
  await db.prisma.$executeRaw`TRUNCATE "User" CASCADE`;
  alice = (await db.prisma.user.create({ data: { name: "Alice", email: "alice@example.test" } })).id;
  bob = (await db.prisma.user.create({ data: { name: "Bob", email: "bob@example.test" } })).id;
  expense = (await db.prisma.category.findFirstOrThrow({ where: { userId: alice, transactionType: "EXPENSE" } })).id;
  income = (await db.prisma.category.findFirstOrThrow({ where: { userId: alice, transactionType: "INCOME" } })).id;
  foreignCategory = (await db.prisma.category.findFirstOrThrow({ where: { userId: bob, transactionType: "EXPENSE" } })).id;
  await signIn(alice);
});
afterAll(async () => { vi.unstubAllEnvs(); await db?.close(); });

function plan(operation: string, values: Record<string, string>) {
  const data = new FormData();
  data.set("operation", operation);
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

describe("item-first monthly budgets", () => {
  const month = "2024-02";
  const item = (name: string, amount: string, fields: Partial<PlanItem> = {}): PlanItem =>
    ({ id: crypto.randomUUID(), name, amount, paid: false, ...fields });
  const save = (items: PlanItem[], integrated = true) =>
    saveMonthlyPlan(alice, { month, revision: null, draft: { integrated, salary: "", groups: [looseItems(items)] } });

  it("edits a shared cycle limit without changing flexible funds or counting spending twice", async () => {
    const link = { kind: "category" as const, id: expense };
    const draft = { integrated: true, salary: "400", cycle: regularCycle(month, 25), groups: [
      looseItems([item("A", "40", { link }), item("B", "60", { link })]),
    ] };
    await saveMonthlyPlan(alice, { month, revision: null, draft });
    await finance.createTransaction(alice, transaction(expense, "9", "2024-02-24"));
    await finance.createTransaction(alice, transaction(expense, "65", "2024-03-01"));
    const read = () => finance.getBudgetPlan(alice, month);
    const first = await read();
    expect(first.budgets).toMatchObject([{ follows: true, warningAt: 80, spent: "65.00", limitAmount: "100.00", status: "OK" }]);
    const change = { period: month, categoryId: expense, revision: first.budgets[0].version, limitAmount: null, warningAt: 65 };
    for (const warningAt of [0, 100, 20.5]) await expect(finance.updateMonthlyLimit(alice, { ...change, warningAt })).rejects.toThrow();
    await expect(finance.updateMonthlyLimit(alice, { ...change, categoryId: foreignCategory })).rejects.toThrow();
    await expect(finance.updateMonthlyLimit(bob, change)).rejects.toThrow();
    await finance.updateMonthlyLimit(alice, change);
    await expect(finance.updateMonthlyLimit(alice, change)).rejects.toMatchObject({ code: "BUDGET_CHANGED" });
    const dashboard = await finance.getDashboard(alice, "2024-03", new Date("2024-03-01T12:00Z"));
    expect(dashboard.budgets).toMatchObject([{ period: month, warningAt: 65, status: "WARNING" }]);
    expect(dashboard.budgetActions?.warningByCategory[expense]).toBe(65);
    draft.groups[0].items[0].amount = "70";
    await saveMonthlyPlan(alice, { month, revision: dashboard.budgets[0].version, draft });
    const raised = await read();
    expect(raised.budgets).toMatchObject([{ follows: true, limitAmount: "130.00", warningAt: 65, status: "OK" }]);
    await finance.updateMonthlyLimit(alice, { ...change, revision: raised.budgets[0].version, limitAmount: "65" });
    const custom = await read();
    expect(custom.budgets).toMatchObject([{ allocation: "130.00", follows: false, status: "EXCEEDED", remaining: "0.00" }]);
    expect(custom.integrated).toMatchObject({ flexibleLeft: "65.00", projected: raised.integrated!.projected });
    await finance.updateMonthlyLimit(alice, { ...change, revision: custom.budgets[0].version });
    const restored = await read();
    expect(restored.budgets).toMatchObject([{ limitAmount: "130.00", warningAt: 65, follows: true }]);
    await removeMonthlyPlan(alice, { month, revision: restored.budgets[0].version });
    expect(await db.prisma.monthlyCategoryLimit.count()).toBe(0);
  });

  it("suggests regular pay across short months and protects saved and legacy salary values", async () => {
    expect(regularCycle("2025-02", 31)).toEqual({ start: "2025-02-28", end: "2025-03-31" });
    expect(regularCycle("2024-12", 31)).toEqual({ start: "2024-12-31", end: "2025-01-31" });
    await savePlanning(alice, plan("salary", { salary: "3000", payday: "31" }));
    const defaults = (await getMonthlyPlan(alice, month)).activity;
    expect(defaults).toMatchObject({ template: "3000.00", payday: 31, salary: null });
    const cycle = regularCycle(month, defaults.payday);
    expect(cycle).toEqual({ start: "2024-02-29", end: "2024-03-31" });
    await saveMonthlyPlan(alice, { month, revision: null, draft: {
      integrated: true, salary: "3300", cycle, groups: [looseItems([item("A", "15")])],
    } });
    await db.prisma.monthlyPlan.create({ data: { userId: alice, period: parseDate("2024-01-01"),
      integrated: true, inheritSalary: true, revision: crypto.randomUUID() } });
    const salary = await getSalary(alice, "2024-03-01");
    await savePlanning(alice, plan("salary", { salary: "3600", payday: "25", version: String(salary.version) }));
    expect((await getSalary(alice, "2024-05-01", month)).integrated).toMatchObject({ month, cycle, salary: "3300.00" });
    expect((await getMonthlyPlan(alice, "2024-01")).projection!.salary).toBe("3000.00");
    expect((await getMonthlyPlan(alice, "2024-04")).activity).toMatchObject({ template: "3600.00", payday: 25 });
    expect((await finance.listTransactions(alice)).total).toBe(0);
  });

  it("saves without salary or a group, traces a receipt across moves, and isolates history", async () => {
    const row = item("Desk", "87.95");
    await save([row]);
    expect(await db.prisma.monthlyGroup.count()).toBe(0);
    const first = await getMonthlyPlan(alice, month);
    expect(first.draft?.groups[0]).toMatchObject({ ungrouped: true, items: [row] });
    expect(await monthlyHistory(alice)).toEqual([{ month, integrated: true, closed: false, count: 1 }]);
    await expect(monthlyHistory(bob)).rejects.toThrow();
    await signIn(bob);
    expect(await monthlyHistory(bob)).toEqual([]);
    await signIn(alice);
    const post = { month, revision: first.revision, itemId: row.id, operation: "create", categoryId: expense, occurredOn: "2024-02-29" };
    await postMonthlyPayment(alice, post);
    await expect(postMonthlyPayment(alice, post)).rejects.toThrow("STALE");
    const linked = await getMonthlyPlan(alice, month);
    const paid = linked.draft!.groups[0].items[0];
    await saveMonthlyPlan(alice, { month, revision: linked.revision, draft: { ...linked.draft,
      groups: [{ name: "Desk", saving: false, categoryId: null, items: [paid] }] } });
    const grouped = await getMonthlyPlan(alice, month);
    await saveMonthlyPlan(alice, { month, revision: grouped.revision, draft: linked.draft });
    const loose = await getMonthlyPlan(alice, month);
    expect(loose.receipts).toEqual(linked.receipts);
    expect(loose.projection).toMatchObject({ paid: "87.95", outside: "0.00", ledger: "87.95" });
    await removeMonthlyPlan(alice, { month, revision: loose.revision });
    expect(await db.prisma.monthlyItem.count()).toBe(0);
    expect((await finance.listTransactions(alice)).total).toBe(1);
  });

  it("creates sources only once, projects bills by due month and links a category without charging it twice", async () => {
    const rows = [
      item("Broadband", "79", { create: { kind: "bill", categoryName: "Household", cadence: "MONTHLY", nextDueOn: "2024-02-29" } }),
      item("Food", "300", { create: { kind: "category", name: "Household" } }),
      item("Trip", "70", { saving: true, create: { kind: "goal", target: "1400" } }),
    ];
    await save(rows);
    await expect(save(rows)).rejects.toThrow("STALE");
    const view = await getMonthlyPlan(alice, month);
    expect(view.projection).toMatchObject({ committed: "79.00", flexible: "300.00", savings: "70.00", ledger: "0.00", saved: "0.00" });
    expect(view.draft?.groups[0].items.map(i => i.link?.kind)).toEqual(["bill","category","goal"]);
    expect(await db.prisma.recurringBill.count()).toBe(1);
    expect(await db.prisma.savingsGoal.count()).toBe(1);
    expect(await db.prisma.category.count({ where: { userId: alice, name: "Household" } })).toBe(1);
    expect(await db.prisma.transaction.count()).toBe(0);
    const bill = (await getMonthlyPlan(alice, "2024-03")).targets.find(t => t.kind === "bill")!;
    expect(bill.scheduled).toBe("2024-03-29");
    const key = { month, revision: view.revision, itemId: rows[0].id };
    expect(await monthlyPaymentSource(alice, key)).toMatchObject({ id: bill.id, version: bill.version });
    await expect(monthlyPaymentSource(bob, key)).rejects.toThrow();
    await expect(monthlyPaymentSource(alice, { ...key, itemId: rows[1].id })).rejects.toThrow("STALE");
    await postMonthlyPayment(alice, { month, revision: view.revision, itemId: rows[0].id, operation: "source",
      sourceVersion: bill.version, amount: "79", settlement: "full", occurredOn: "2024-01-31" });
    expect((await getMonthlyPlan(alice, month)).projection).toMatchObject({ paid: "79.00", flexibleSpent: "0.00", ledger: "0.00" });
    expect((await getMonthlyPlan(alice, "2024-01")).totalSpent).toBe("79.00");
    expect((await finance.getBudgetPlan(alice, month)).budgets[0]).toMatchObject({ fromPlan: true, limitAmount: "300.00", spent: "0.00" });
    const dashboard = await finance.getDashboard(alice, month);
    expect(dashboard.integrated?.saved).toBe("0.00");
    expect(dashboard.budgetActions?.transactions).toEqual({ [rows[0].id]: [(await db.prisma.transaction.findFirstOrThrow()).id] });
    await expect(monthlyPaymentSource(alice, key)).rejects.toThrow("STALE");
  });

  it("quick edits check the owner, active month and revision, retaining the original receipt", async () => {
    const row = item("Desk", "75");
    await save([row]);
    const first = (await getMonthlyPlan(alice, month)).revision;
    await postMonthlyPayment(alice, { month, revision: first, itemId: row.id, operation: "create",
      categoryId: expense, occurredOn: "2024-02-10" });
    const before = (await finance.getDashboard(alice, month)).budgetActions!;
    const edit = { month, revision: before.revision, itemId: row.id, name: "Office", amount: "82.95" };
    await expect(editMonthlyItem(bob, edit)).rejects.toThrow();
    await expect(editMonthlyItem(alice, { ...edit, amount: "0" })).rejects.toThrow();
    await expect(editMonthlyItem(alice, { ...edit, month: "2024-01" })).rejects.toThrow("STALE");
    await expect(editMonthlyItem(alice, { ...edit, itemId: crypto.randomUUID() })).rejects.toThrow("STALE");
    await editMonthlyItem(alice, edit);
    await expect(editMonthlyItem(alice, edit)).rejects.toThrow("STALE");
    const after = await finance.getDashboard(alice, month);
    expect(after.budgetActions?.transactions).toEqual(before.transactions);
    expect(after.integrated?.groups[0].items[0]).toMatchObject({ name: "Office", planned: "82.95", actual: "75.00" });
    await closeMonth(alice, { month, revision: after.budgetActions!.revision, choice: "carry", amount: after.integrated!.closable });
    const closed = (await finance.getDashboard(alice, month)).budgetActions!;
    expect(closed.closed).toBe(true);
    await expect(editMonthlyItem(alice, { ...edit, revision: closed.revision })).rejects.toThrow("STALE");
  });

  it("rolls back an invalid source, duplicate, stale owner or income category with the entire draft", async () => {
    const fresh = item("Test", "14", { create: { kind: "category", name: "New" } });
    for (const categoryId of [foreignCategory, income]) {
      await expect(save([fresh, item("Bill", "65", { create: { kind: "bill", cadence: "MONTHLY", nextDueOn: "2024-02-28", categoryId } })])).rejects.toThrow();
    }
    await expect(save([fresh], false)).rejects.toThrow();
    await expect(save([item("Test", "12", { create: { kind: "category", name: "makanan & minuman" } })])).rejects.toThrow("SOURCE_EXISTS");
    expect(await monthlyHistory(alice)).toEqual([]);
    expect(await db.prisma.category.count({ where: { name: "New" } })).toBe(0);
    expect(await db.prisma.recurringBill.count()).toBe(0);
  });

  it("saves both loans in one category and shows their combined category limit", async () => {
    const link = { kind: "category", id: expense } as const;
    await save([item("Loan 1", "100", { link }), item("Loan 2", "150", { link })]);
    await finance.createTransaction(alice, transaction(expense, "125", "2024-02-10"));
    const view = await getMonthlyPlan(alice, month);
    expect(view.projection?.groups[0].items).toMatchObject([
      { name: "Loan 1", actual: "100.00", left: "0.00" },
      { name: "Loan 2", actual: "25.00", left: "125.00" },
    ]);
    const { budgets } = await finance.getBudgetPlan(alice, month);
    expect(budgets).toMatchObject([{ categoryId: expense, limitAmount: "250.00", spent: "125.00" }]);
  });

  it("inherits the savings type for a row written without a savings flag during rollout", async () => {
    const row = item("Trip", "70");
    await saveMonthlyPlan(alice, { month, revision: null, draft: {
      integrated: true, salary: "", groups: [{ name: "Goals", saving: true, categoryId: null, items: [row] }],
    } });
    await db.prisma.monthlyItem.updateMany({ where: { userId: alice, id: row.id }, data: { saving: null } });
    const view = await getMonthlyPlan(alice, month);
    expect(view.projection).toMatchObject({ savings: "70.00", committed: "0.00" });
    await expect(monthlyMatches(alice, { month, revision: view.revision, itemId: row.id })).rejects.toThrow("STALE");
    await expect(postMonthlyPayment(alice, { month, revision: view.revision, itemId: row.id,
      operation: "create", categoryId: expense, occurredOn: "2024-02-29" })).rejects.toThrow("STALE");
  });
});

describe("monthly manual plans", () => {
  const month = "2024-12";
  const draft = (categoryId: string | null = expense) => ({
    salary: "2000.14", groups: [
      { name: "🏠 Test group", categoryId, saving: false, items: [
        { id: crypto.randomUUID(), name: "Synthetic row", amount: "65.05", paid: false },
      ] },
      { name: "Reserve", categoryId: null, saving: true, items: [
        { id: crypto.randomUUID(), name: "Target", amount: "120", paid: true },
      ] },
    ],
  });
  const create = (data = draft()) => saveMonthlyPlan(alice, { month, draft: data, revision: null });
  const view = () => getMonthlyPlan(alice, month);
  it("guards user, category, row and receipt ownership independently of the page", async () => {
    await expect(getMonthlyPlan(bob, month)).rejects.toThrow();
    await expect(saveMonthlyPlan(bob, { month, revision: null, draft: draft() })).rejects.toThrow();
    for (const category of [income, foreignCategory]) await expect(create(draft(category))).rejects.toThrow();
    const duplicate = draft();
    duplicate.groups[1].items[0].id = duplicate.groups[0].items[0].id;
    await expect(create(duplicate)).rejects.toThrow();
    expect((await view()).draft).toBeNull();
    const data = draft(null);
    await create(data);
    const { revision } = await view();
    await signIn(bob);
    const other = await finance.createTransaction(bob, transaction(foreignCategory, "65.05", "2024-12-06"));
    expect((await getMonthlyPlan(bob, month)).draft).toBeNull();
    await signIn(alice);
    const ref = { month, revision, itemId: data.groups[0].items[0].id };
    expect(await monthlyMatches(alice, ref)).toEqual([]);
    await expect(postMonthlyPayment(alice, { ...ref, operation: "link", transactionId: other.id, updatedAt: other.updatedAt })).rejects.toThrow();
    await expect(postMonthlyPayment(alice, { ...ref, operation: "create", categoryId: foreignCategory, occurredOn: "2024-12-10" })).rejects.toThrow();
    await expect(postMonthlyPayment(alice, { ...ref, operation: "create", categoryId: expense, occurredOn: "2025-01-01" })).rejects.toThrow();
    expect((await view()).revision).toBe(revision);
  });
  it("copies across years without receipts, rejects stale copies and preserves months independently", async () => {
    const data = draft();
    data.groups[0].items[0].paid = true;
    await create(data);
    await expect(create(data)).rejects.toThrow("STALE");
    const first = await view();
    expect(first.summary).toMatchObject({ remaining: "1815.09", paid: "65.05", outstanding: "0.00" });
    expect(first.totalSpent).toBe("0.00");
    const next = "2025-01";
    const copy = async () => {
      const { previous } = await getMonthlyPlan(alice, next);
      return { month: next, revision: null, draft: previous!.draft, copiedRevision: previous!.revision };
    };
    const stale = await copy();
    await saveMonthlyPlan(alice, { month, revision: first.revision, draft: { ...data, salary: "800" } });
    await expect(saveMonthlyPlan(alice, stale)).rejects.toThrow("STALE");
    const current = await copy();
    expect(current.draft.groups.every(g => g.items.every(i => !i.paid))).toBe(true);
    current.draft.groups.reverse();
    await saveMonthlyPlan(alice, current);
    const later = await getMonthlyPlan(alice, next);
    expect(later.draft?.groups[0].saving).toBe(true);
    expect(later.previous).toBeNull();
    expect((await view()).draft?.groups[0].items[0].paid).toBe(true);
  });
  it("posts once, excludes the payment from category sums, and follows ledger delete and undo", async () => {
    const data = draft();
    await create(data);
    const start = await view();
    const ref = { month, revision: start.revision, itemId: data.groups[0].items[0].id };
    const payment = { ...ref, operation: "create", categoryId: expense, occurredOn: "2024-12-10" };
    await expect(postMonthlyPayment(alice, { ...payment, itemId: data.groups[1].items[0].id })).rejects.toThrow();
    await postMonthlyPayment(alice, payment);
    await expect(postMonthlyPayment(alice, payment)).rejects.toThrow("STALE");
    await expect(saveMonthlyPlan(alice, { month, draft: data, revision: ref.revision })).rejects.toThrow();
    await finance.createTransaction(alice, transaction(expense, "5.50", "2024-12-31"));
    await finance.createTransaction(alice, transaction(expense, "6.50", "2025-01-01"));
    const after = await view();
    expect(after.totalSpent).toBe("70.55");
    expect(after.summary?.comparisons[0]).toEqual({ actual: "70.55", remaining: "-5.50" });
    expect(after.summary?.paid).toBe("65.05");
    expect(after.categories.find(c => c.id === expense)?.spent).toBe("5.50");
    expect(after.receipts[0].amount).toBe("65.05");
    const record = await finance.getTransaction(alice, after.receipts[0].id);
    const undo = await finance.deleteTransaction(alice, record!.id, record!.updatedAt);
    expect((await view()).receipts[0].amount).toBeNull();
    await finance.undoTransactionDelete(alice, undo.token);
    expect((await view()).totalSpent).toBe("70.55");
    await postMonthlyPayment(alice, { ...ref, revision: after.revision, operation: "unlink" });
    const unlinked = await view();
    expect(unlinked.totalSpent).toBe("70.55");
    await expect(postMonthlyPayment(alice, { ...payment, revision: unlinked.revision })).rejects.toThrow("DUPLICATE");
    const [match] = await monthlyMatches(alice, { ...ref, revision: unlinked.revision });
    await postMonthlyPayment(alice, { ...ref, revision: unlinked.revision, operation: "link", transactionId: match.id, updatedAt: match.updatedAt });
    expect((await view()).totalSpent).toBe("70.55");
    const linked = await view();
    await saveMonthlyPlan(alice, { month, revision: linked.revision, draft: { ...linked.draft, salary: "990" } });
    expect((await view()).receipts).toEqual(linked.receipts);
    expect((await getMonthlyPlan(alice, "2025-01")).previous?.draft.groups[0].items[0].paid).toBe(false);
    await expect(removeMonthlyPlan(alice, { month, revision: linked.revision })).rejects.toThrow("STALE");
    await removeMonthlyPlan(alice, { month, revision: (await view()).revision });
    expect((await view()).draft).toBeNull();
    expect((await view()).totalSpent).toBe("70.55");
  });
});

describe("integrated plans", () => {
  const day = "2024-03-14";
  const month = "2024-03";
  const now = new Date(day + "T00:00:00Z");
  const view = () => getMonthlyPlan(alice, month);
  const dashboard = () => finance.getDashboard(alice, month, now);
  const row = (kind: string, id: string, amount: string) => ({
    id: crypto.randomUUID(), name: "Test " + kind, amount, paid: false, link: { kind, id },
  });
  async function scheduledPlan(limit = "100", price = "100") {
    const scheduled = await finance.createBill(alice,bill(expense,day,price));
    const item = row("bill",scheduled.id,limit);
    const draft = { integrated: true, salary: "300.00", groups: [
      { name: "Costs", categoryId: null, saving: false, items: [item] },
    ] };
    await saveMonthlyPlan(alice,{ draft,revision: null,month });
    const post = async (amount: string, settlement: string, sourceVersion = 0, occurredOn = day) =>
      postMonthlyPayment(alice,{ operation: "source", month, revision: (await view()).revision,
        itemId: item.id,sourceVersion,occurredOn,amount,settlement });
    return { scheduled,post,draft };
  }

  it("settles the discounted amount once without reducing next month's price", async () => {
    const { scheduled,post } = await scheduledPlan();
    await post("80","discount");
    expect((await dashboard()).integrated).toMatchObject({ paid:"80.00",unpaid:"0.00",released:"20.00",projected:"220.00",ledger:"80.00" });
    expect(await finance.getBill(alice,scheduled.id)).toMatchObject({ amount:"100.00",nextDueOn:"2024-04-14" });
    await expect(post("80","discount")).rejects.toThrow("STALE");
    expect((await finance.listTransactions(alice)).total).toBe(1);
  });

  it("keeps partial payments open, posts only the remainder, and supports delete and undo", async () => {
    const { scheduled,post } = await scheduledPlan();
    await post("60","partial");
    expect((await view()).projection).toMatchObject({ paid:"60.00",unpaid:"40.00",released:"0.00",projected:"200.00" });
    expect(await finance.getBill(alice,scheduled.id)).toMatchObject({ outstanding:"40.00",nextDueOn:day,paymentsMade:0 });
    const entry = await db.prisma.transaction.findFirstOrThrow({where:{userId:alice}});
    const undo = await finance.deleteTransaction(alice,entry.id,entry.updatedAt.toISOString());
    expect((await view()).projection?.unpaid).toBe("100.00");
    await finance.undoTransactionDelete(alice,undo.token);
    await expect(post("40","partial",3)).rejects.toThrow("STALE");
    await post("40","full",3);
    expect(await finance.getBill(alice,scheduled.id)).toMatchObject({ outstanding:"100.00",nextDueOn:"2024-04-14",paymentsMade:1 });
    expect((await dashboard()).integrated).toMatchObject({ paid:"100.00",unpaid:"0.00",ledger:"100.00" });
  });

  it("assigns early cash to the payment month, and the commitment to its own due month once", async () => {
    const {post,draft} = await scheduledPlan("150","140");
    await saveMonthlyPlan(alice,{month:"2024-02",revision:null,draft});
    await post("140","full",0,"2024-02-25");
    expect((await getMonthlyPlan(alice,"2024-02")).projection).toMatchObject({ ledger:"140.00",paid:"0.00",outside:"0.00",recordedBalance:"-140.00" });
    expect((await view()).projection).toMatchObject({ ledger:"0.00",paid:"140.00",unpaid:"0.00",released:"10.00",projected:"160.00" });
  });

  it("updates a permanent price with restoration on delete and undo", async () => {
    const { scheduled,post } = await scheduledPlan();
    await post("120","permanent");
    expect((await view()).projection).toMatchObject({paid:"120.00",over:"20.00",projected:"180.00"});
    expect((await finance.getBill(alice,scheduled.id))?.amount).toBe("120.00");
    const entry = await db.prisma.transaction.findFirstOrThrow({where:{userId:alice}});
    const undo = await finance.deleteTransaction(alice,entry.id,entry.updatedAt.toISOString());
    expect((await finance.getBill(alice,scheduled.id))?.amount).toBe("100.00");
    await finance.undoTransactionDelete(alice,undo.token);
    expect((await finance.getBill(alice,scheduled.id))?.amount).toBe("120.00");
  });

  it("reuses a reviewed ordinary expense without posting a second transaction", async () => {
    const {scheduled,post} = await scheduledPlan();
    const entry = { ...transaction(expense,"100",day),description:"Synthetic bill" };
    await expect(finance.createTransaction(alice,entry)).rejects.toThrow("BILL_CANDIDATE");
    const existing = await finance.createTransaction(alice,entry,scheduled.id);
    await expect(post("100","full")).rejects.toThrow("PAYMENT_MATCH");
    await finance.recordBillPayment(alice,scheduled.id,"0",{amount:"100",description:"Synthetic bill",occurredOn:day,
      reviewedMatch:"reuse:" + existing.id + "@" + existing.updatedAt});
    expect((await view()).projection).toMatchObject({paid:"100.00",outside:"0.00",ledger:"100.00"});
    expect((await finance.listTransactions(alice)).total).toBe(1);
  });

  it("closes only the reviewed surplus and never creates income or a transfer",async () => {
    const {post,draft} = await scheduledPlan();
    await finance.createTransaction(alice,transaction(income,"300",day,"INCOME"));
    await post("80","discount");
    const next = "2024-04";
    await saveMonthlyPlan(alice,{month:next,draft,revision:null});
    const initial = {month,revision:(await view()).revision,choice:"carry",amount:"220.00"};
    await expect(closeMonth(alice,{...initial,amount:"999.00"})).rejects.toThrow("STALE");
    await closeMonth(alice,initial);
    await expect(closeMonth(alice,initial)).rejects.toThrow("STALE");
    expect((await getMonthlyPlan(alice,next)).projection).toMatchObject({carry:"220.00",projected:"420.00",income:"0.00"});
    await closeMonth(alice,{...initial,choice:"reopen",revision:(await view()).revision});
    await closeMonth(alice,{...initial,choice:"save",revision:(await view()).revision});
    expect((await getMonthlyPlan(alice,next)).projection).toMatchObject({carry:"0.00",reserve:"220.00",projected:"200.00",income:"0.00"});
    expect((await finance.listTransactions(alice)).total).toBe(2);
  });

  it("posts reviewed surplus once, carries only the remainder and preserves history on reopening", async () => {
    await savePlanning(alice, plan("addGoal", { name: "Bike", target: "800", saved: "100" }));
    const other = await db.prisma.savingsGoal.create({ data: { userId: bob, name: "Bike", target: "800" } });
    await finance.createTransaction(alice, transaction(income,"850",day,"INCOME"));
    const draft = { integrated: true, salary: "850", groups: [looseItems([
      { id: crypto.randomUUID(), name: "Makan", amount: "350", paid: false, spendingType: "flexible" },
    ])] };
    await saveMonthlyPlan(alice, { month, revision: null, draft });
    const next = "2024-04";
    await saveMonthlyPlan(alice, { month: next, revision: null, draft });
    expect((await dashboard()).budgetActions).toMatchObject({ canSave: false, goals: [] });
    const report = await finance.getDashboard(alice, month, new Date("2024-04-01T00:00:00Z"));
    expect(report.integrated).toMatchObject({ safe: "500.00", flexibleLeft: "350.00", closable: "850.00" });
    expect(report.budgetActions).toMatchObject({ canSave: true, goals: [{ name: "Bike", available: "700.00" }] });
    const goal = report.budgetActions!.goals[0];
    const deposit = { goalId: goal.id, version: goal.version, amount: "500.00" };
    const request = { month, revision: report.budgetActions!.revision, choice: "carry", amount: "850.00", deposit };
    await expect(closeMonth(alice, { ...request, deposit: { ...deposit, amount: "850.01" } })).rejects.toThrow("SURPLUS_LIMIT");
    await expect(closeMonth(alice, { ...request, deposit: { ...deposit, amount: "700.01" } })).rejects.toThrow("GOAL_LIMIT");
    await expect(closeMonth(alice, { ...request, deposit: { ...deposit, amount: "0" } })).rejects.toThrow();
    await expect(closeMonth(alice, { ...request, deposit: { ...deposit, version: goal.version + 1 } })).rejects.toThrow("STALE");
    await expect(closeMonth(alice, { ...request, deposit: { ...deposit, goalId: other.id } })).rejects.toThrow("STALE");
    await expect(closeMonth(alice, { ...request, choice: "save" })).rejects.toThrow("STALE");
    await expect(closeMonth(alice, { ...request, month: todayInMalaysia().slice(0,7) })).rejects.toThrow("STALE");
    expect((await getGoals(alice)).surplusHistory).toEqual([]);
    await closeMonth(alice, request);
    await expect(closeMonth(alice, request)).rejects.toThrow("STALE");
    expect(await getGoals(alice)).toMatchObject({ rows: [{ saved: "600.00" }],
      surplusHistory: [{ name: "Bike", month, amount: "500.00", telegram: false }] });
    const closed = await view();
    expect(closed.activity).toMatchObject({ closeChoice: "carry", closeAmount: "350.00" });
    expect(closed.projection).toMatchObject({ closable: "350.00", saved: "500.00", deposits: "500.00", outside: "0.00" });
    expect((await getMonthlyPlan(alice, next)).projection).toMatchObject({ carry: "350.00", income: "0.00" });
    await closeMonth(alice, { month, revision: closed.revision, choice: "reopen", amount: "350.00" });
    expect((await view()).projection).toMatchObject({ closable: "350.00", surplusSaved: "500.00" });
    expect((await getMonthlyPlan(alice, next)).projection?.carry).toBe("0.00");
    await expect(closeMonth(alice, { ...request, revision: (await view()).revision })).rejects.toThrow("STALE");
    expect((await finance.listTransactions(alice)).total).toBe(1);
    await signIn(bob);
    expect(await getGoals(bob)).toMatchObject({ surplusHistory: [] });
  });

  it("validates the next month and credits a linked Telegram goal using its reviewed version", async () => {
    await db.prisma.telegramConnection.create({ data: { userId: alice, telegramUserId: "1234",
      planningMemory: { goal: { name: "Bike", target: "500" } } } });
    const { draft } = await scheduledPlan();
    await finance.createTransaction(alice, transaction(income, "300", day, "INCOME"));
    const next = "2024-04";
    await saveMonthlyPlan(alice, { month: next, revision: null, draft });
    const closeNext = async (choice: string) => closeMonth(alice, { month: next, choice,
      revision: (await getMonthlyPlan(alice, next)).revision, amount: "0.00" });
    const current = await view();
    const goal = current.targets.find(g => g.telegram)!;
    const request = { month, revision: current.revision, amount: "200.00", choice: "carry",
      deposit: { goalId: goal.id, version: goal.version, amount: "200.00" } };
    await closeNext("free");
    await expect(closeMonth(alice, request)).rejects.toThrow("CLOSED");
    expect((await getGoals(alice)).surplusHistory).toEqual([]);
    await closeNext("reopen");
    await closeMonth(alice, request);
    expect((await view()).activity).toMatchObject({ closeChoice: "free", closeAmount: "0.00" });
    expect(await getGoals(alice)).toMatchObject({ rows: [{ saved: "200.00", telegram: true }],
      surplusHistory: [{ name: "Bike", month, amount: "200.00", telegram: true }] });
    await unlinkTelegram(alice);
    expect((await db.prisma.surplusContribution.findFirstOrThrow({ where: { userId: alice } })).goalId).toBeNull();
    expect((await getGoals(alice)).surplusHistory[0].name).toBeUndefined();
    expect((await view()).projection?.surplusSaved).toBe("200.00");
  });

  it("reserves only the unused portion, isolates excess per source and follows edits, wallet and mode changes", async () => {
    await savePlanning(alice, plan("salary", { salary: "3000", payday: "21", label: "Duplicated reserve", reserve: "450" }));
    await savePlanning(alice, plan("addDebt", { openedOn: day, direction: "out", person: "Creditor", amount: "140" }));
    await savePlanning(alice, plan("addGoal", { name: "Bike", target: "500", saved: "250" }));
    const debt = (await getDebts(alice)).debts[0];
    const goal = (await getGoals(alice)).rows[0];
    const scheduled = await finance.createBill(alice, bill(expense, day, "12"));
    const loan = row("debt", debt.id, "40"), food = row("category", expense, "125.01");
    const billItem = row("bill", scheduled.id, "12"), saving = row("goal", goal.id, "25");
    const draft = { integrated: true, salary: "222.01", groups: [
      { name: "Costs", categoryId: null, saving: false, items: [loan, food, billItem] },
      { name: "Saving", categoryId: null, saving: true, items: [saving] },
    ] };
    await saveMonthlyPlan(alice, { draft, revision: null, month });
    expect((await dashboard()).integrated).toMatchObject({ projected: "20.00", daily: "0.00", committed: "52.00",
      unpaid: "52.00", flexible: "125.01", flexibleLeft: "125.01", savings: "25.00", saved: "0.00", deposits: "0.00" });
    await changeWallet(alice, plan("toggle", { version: "0", enabled: "on" }));
    await changeWallet(alice, plan("create", { version: "1", name: "A", kind: "BANK", opening: "400" }));
    const wallet = { walletId: (await getWalletOptions(alice)).choices[0].id, walletVersion: "2" };
    const post = async (itemId: string, amount: string, sourceVersion = 0) => {
      const data = { operation: "source", month, revision: (await view()).revision, itemId, sourceVersion,
        occurredOn: day, amount, ...wallet };
      await postMonthlyPayment(alice, data);
      await expect(postMonthlyPayment(alice, data)).rejects.toThrow("STALE");
    };
    await post(loan.id, "15");
    expect((await getDebts(alice)).debts[0].remaining).toBe("125.00");
    await expect(post(loan.id, "25", 0)).rejects.toThrow("STALE");
    await post(loan.id, "25", 1);
    await post(billItem.id, "12");
    expect((await finance.getBill(alice, scheduled.id))?.nextDueOn).toBe("2024-04-14");
    await post(saving.id, "25");
    expect((await getGoals(alice)).rows[0].saved).toBe("275.00");
    expect((await getWalletBook(alice)).total).toBe("348.00");
    expect((await finance.listTransactions(alice)).total).toBe(1);
    const receipt = await finance.createTransaction(alice, { ...transaction(expense, "20", day), ...wallet });
    expect((await dashboard()).integrated).toMatchObject({ actual: "97.00", paid: "52.00", unpaid: "0.00", flexibleSpent: "20.00",
      flexibleLeft: "105.01", saved: "25.00", savingsLeft: "0.00", projected: "20.00", outside: "0.00" });
    await finance.updateTransaction(alice, receipt.id, receipt.updatedAt, { ...transaction(expense, "131", day), ...wallet });
    const other = (await finance.createCategory(alice, { name: "Coffee", transactionType: "EXPENSE" })).id;
    await finance.createTransaction(alice, { ...transaction(other, "3.21", day), ...wallet });
    const report = (await dashboard()).integrated!;
    expect(report).toMatchObject({ paid: "52.00", flexibleSpent: "131.00", flexibleLeft: "0.00", saved: "25.00",
      over: "5.99", projected: "10.80", outside: "3.21", actual: "211.21" });
    expect((await getSalary(alice, day)).integrated).toEqual(report);
    expect((await annualReport(alice, "2024")).plans).toEqual([month]);
    const budgets = await finance.getBudgetPlan(alice, month);
    expect(budgets.integrated?.projected).toBe(report.projected);
    expect(budgets.budgets).toMatchObject([{ spent: "131.00", limitAmount: "125.01", fromPlan: true }]);
    await finance.createBudget(alice, { categoryId: expense, period: month, limitAmount: "200", warningAt: 70 });
    const override = await dashboard();
    expect(override.budgets).toMatchObject([{ spent: "143.00", limitAmount: "200.00", fromPlan: false }]);
    expect(override.integrated).toEqual(report);
    const previous = await view();
    await saveMonthlyPlan(alice, { month, revision: previous.revision, draft: { ...draft, integrated: false } });
    expect((await dashboard()).integrated).toBeNull();
    expect((await getWalletBook(alice)).total).toBe("213.79");
    await saveMonthlyPlan(alice, { month, revision: (await view()).revision, draft });
    const restored = (await dashboard()).integrated!;
    expect(restored.revision).not.toBe(report.revision);
    expect(restored).toEqual({ ...report, revision: restored.revision });
  });

  it("rejects a second binding for a bill receipt even if the request skips the UI", async () => {
    const scheduled = await finance.createBill(alice, bill(expense, day, "12"));
    const item = row("bill", scheduled.id, "12");
    const other = { id: crypto.randomUUID(), name: "Cash", amount: "12", paid: false };
    const draft = { integrated: true, salary: "", groups: [{ name: "Test", categoryId: null, saving: false, items: [item, other] }] };
    await saveMonthlyPlan(alice, { month, revision: null, draft });
    await postMonthlyPayment(alice, { operation: "source", month, revision: (await view()).revision,
      itemId: item.id, amount: "12", sourceVersion: 0, occurredOn: day });
    const receipt = await db.prisma.transaction.findFirstOrThrow({ where: { userId: alice } });
    const key = { month, revision: (await view()).revision, itemId: other.id };
    expect(await monthlyMatches(alice, key)).toEqual([]);
    await expect(postMonthlyPayment(alice, { ...key, operation: "link", transactionId: receipt.id,
      updatedAt: receipt.updatedAt.toISOString() })).rejects.toThrow("LINK_CONFLICT");
    expect((await dashboard()).integrated).toMatchObject({ paid: "12.00", unpaid: "12.00", actual: "12.00" });
  });

  it("rejects foreign links, duplicate source bindings", async () => {
    const save = (items: ReturnType<typeof row>[]) => saveMonthlyPlan(alice, {
      month, revision: null, draft: { salary: "", integrated: true, groups: [{ name: "Test", saving: false, categoryId: null, items }] },
    });
    await expect(save([row("category", foreignCategory, "12")])).rejects.toThrow("STALE");
    const debt = await db.prisma.debt.create({ data: { userId: alice, openedOn: parseDate(day),
      amount: "200", person: "Synthetic loan", receivable: false, note: "" } });
    await expect(save([row("debt", debt.id, "10"), row("debt", debt.id, "11")])).rejects.toThrow("LINK_CONFLICT");
    const foreign = await db.prisma.debt.create({ data: { userId: bob, openedOn: parseDate(day),
      amount: "200", person: "Synthetic", receivable: false, note: "" } });
    await expect(save([row("debt", foreign.id, "100")])).rejects.toThrow("STALE");
    expect((await view()).draft).toBeNull();
  });
});

describe("optional manual wallets", () => {
  const change = (operation: string, version: number, fields: Record<string, string>) =>
    changeWallet(alice, plan(operation, { version: String(version), ...fields }));
  async function setup() {
    expect(await getWalletOptions(alice)).toEqual({ enabled: false, version: 0, choices: [] });
    await change("toggle", 0, { enabled: "on" });
    await change("create", 1, { name: "Bank A", kind: "BANK", opening: "100.01" });
    await change("create", 2, { name: "TNG", kind: "EWALLET", opening: "0" });
    const { choices } = await getWalletOptions(alice);
    expect(choices.map(a => a.isDefault)).toEqual([true, false]);
    return choices.map(a => ({ walletId: a.id, walletVersion: "3" }));
  }
  it("keeps hidden salary wallets on rename, without inheriting links by position or by new name", async () => {
    const [a, b] = await setup();
    const fields = { salary: "1500", payday: "5", label: "Food", reserve: "100" };
    const initial = plan("salary", { ...fields, originalLabel: "", allocationWallet: a.walletId, walletVersion: a.walletVersion });
    for (const [key, value] of Object.entries({ label: "Rent", reserve: "400", originalLabel: "", allocationWallet: b.walletId })) {
      initial.append(key, value);
    }
    await savePlanning(alice, initial);
    await change("toggle", 3, { enabled: "off" });
    const edit = plan("salary", { ...fields, version: "0", originalLabel: "Unknown" });
    await expect(savePlanning(alice, edit)).rejects.toThrow("STALE");
    edit.set("originalLabel", "Rent");
    edit.append("label", "Rent");
    edit.append("reserve", "50");
    edit.append("originalLabel", "");
    await savePlanning(alice, edit);
    await change("toggle", 4, { enabled: "on" });
    expect((await getSalary(alice)).allocations).toMatchObject([
      { name: "Food", walletId: b.walletId }, { name: "Rent", walletId: null },
    ]);
  });

  it("preserves history when switched off and rejects foreign, stale or hidden choices", async () => {
    await finance.createTransaction(alice, transaction(expense, "8", "2024-01-01"));
    const [a, b] = await setup();
    expect(await draftTransaction("Makan RM12 guna TNG")).toMatchObject({ draft: { walletId: b.walletId, amount: "12.00" } });
    expect((await draftTransaction("Makan RM12 guna Other")).draft).toBeUndefined();
    const original = await finance.createTransaction(alice, { ...transaction(expense, "0.01", "2024-01-01"), ...a });
    expect((await getWalletBook(alice)).total).toBe("100.00");
    await expect(change("create", 3, { name: "tng", kind: "CASH" })).rejects.toThrow("DUPLICATE");
    await expect(change("remove", 3, { id: a.walletId })).rejects.toThrow();
    await expect(finance.createTransaction(alice, transaction(expense))).rejects.toThrow();
    const foreign = await db.prisma.financialAccount.create({ data: { userId: bob, name: "Foreign", kind: "BANK" } });
    await expect(finance.createTransaction(alice, { ...transaction(expense), ...a, walletId: foreign.id })).rejects.toThrow();
    await expect(getWalletBook(bob)).rejects.toThrow();
    await change("default", 3, { id: b.walletId });
    await expect(finance.createTransaction(alice, { ...transaction(expense), ...a })).rejects.toThrow();
    await change("toggle", 4, { enabled: "off" });
    expect((await getWalletBook(alice)).rows).toEqual([]);
    expect((await getWalletOptions(alice)).choices).toEqual([]);
    await expect(change("create", 5, { name: "New", kind: "CASH" })).rejects.toThrow();
    await expect(finance.listTransactions(alice, { walletId: a.walletId })).rejects.toThrow();
    await finance.updateTransaction(alice, original.id, original.updatedAt, transaction(expense, "1.01", "2024-01-01"));
    await finance.createTransaction(alice, transaction(expense, "20", "2024-01-01"));
    expect(await exportLedger(alice, "2024")).not.toContain("Bank A");
    await change("toggle", 5, { enabled: "on" });
    expect(await getWalletBook(alice)).toMatchObject({ total: "99.00", rows: [{ name: "TNG" }, { name: "Bank A" }] });
    expect((await finance.listTransactions(alice, { walletId: a.walletId })).total).toBe(1);
  });

  it("keeps future records out of today's balances and checks ownership even at the database boundary", async () => {
    const [a, b] = await setup();
    const row = await finance.createTransaction(alice, { ...transaction(expense, "9.27", "2100-01-01"), ...a });
    expect((await getWalletBook(alice)).total).toBe("100.01");
    await finance.updateTransaction(alice, row.id, row.updatedAt, { ...transaction(expense, "9.27", todayInMalaysia()), ...b });
    expect(await getWalletBook(alice)).toMatchObject({ rows: [{ balance: "100.01" }, { balance: "-9.27" }] });
    const foreign = await db.prisma.financialAccount.create({ data: { userId: bob, kind: "BANK", name: "B" } });
    await expect(db.prisma.transaction.update({ where: { id: row.id, userId: alice }, data: { financialAccountId: foreign.id } })).rejects.toThrow();
    await expect(db.prisma.walletMovement.create({ data: { userId: alice, fromId: a.walletId, toId: foreign.id, amount: "1",
      id: crypto.randomUUID(), occurredOn: new Date(), note: "" } })).rejects.toThrow();
    await change("remove", 3, { id: a.walletId });
    expect((await getWalletOptions(alice)).choices).toMatchObject([{ name: "TNG", id: b.walletId, isDefault: true }]);
  });

  it("previews, checks both sides, posts once, reconciles to zero and reverses", async () => {
    const [a, b] = await setup();
    const transfer = { id: a.walletId, destination: b.walletId, amount: "20.01" };
    const confirm = (m: unknown) => change("confirm", 3, { review: JSON.stringify(m) });
    await expect(change("transfer", 3, { ...transfer, amount: "100.02" })).rejects.toThrow("FUNDS");
    await expect(change("transfer", 3, { ...transfer, destination: a.walletId })).rejects.toThrow();
    const preview = await change("transfer", 3, transfer);
    expect((await getWalletPage(alice, 1)).history).toEqual([]);
    const row = await finance.createTransaction(alice, { ...transaction(income, "1.00", "2024-01-02", "INCOME"), ...b });
    await expect(confirm(preview)).rejects.toThrow();
    const undo = await finance.deleteTransaction(alice, row.id, row.updatedAt);
    await confirm(preview);
    await expect(confirm(preview)).rejects.toThrow();
    expect(await getWalletBook(alice)).toMatchObject({ total: "100.01", rows: [{ balance: "80.00" }, { balance: "20.01" }] });
    await finance.undoTransactionDelete(alice, undo.token);
    expect((await getWalletBook(alice)).rows[1].balance).toBe("21.01");
    const adjust = await change("adjust", 3, { id: b.walletId, amount: "0" });
    await confirm(adjust);
    expect((await getWalletBook(alice)).total).toBe("80.00");
    expect(await finance.listTransactions(alice)).toMatchObject({ total: 1, income: "1.00", expense: "0.00" });
    await change("reverse", 3, { id: adjust!.id });
    expect((await getWalletBook(alice)).total).toBe("101.01");
  });

  it("counts a split, repayment, bill and CSV once, keeps goals separate and groups the report", async () => {
    const [a, b] = await setup();
    const date = "2024-01-02";
    await savePlanning(alice, plan("split", { ...a, splitId: crypto.randomUUID(), amount: "10", openedOn: date,
      note: "Lunch", guests: "Guest", categoryId: expense }));
    expect((await getWalletBook(alice)).total).toBe("90.01");
    const [debt] = (await getDebts(alice)).debts;
    await savePlanning(alice, plan("pay", { ...b, id: debt.id, version: "0", paidOn: date, amount: "5" }));
    await savePlanning(alice, plan("addGoal", { ...a, name: "Trip", target: "500", saved: "50" }));
    const schedule = await finance.createBill(alice, { ...bill(expense, date, "2.30"), ...b });
    await finance.recordBillPayment(alice, schedule.id, "0", { ...b, amount: "2.30", description: "Bill", occurredOn: date });
    expect(await getWalletBook(alice)).toMatchObject({ total: "92.71", rows: [{ balance: "90.01" }, { balance: "2.70" }] });
    const csv = await exportLedger(alice, "2024");
    expect((await reviewLedger(alice, csv)).count).toBe(0);
    await expect(reviewLedger(alice, csv.replace("TNG", "Unknown"))).rejects.toThrow();
    expect((await reviewLedger(alice, csv.replace("TNG", "Bank A"))).count).toBe(1);
    const copy = csv.replace("Bill", "New bill");
    const { digest } = await reviewLedger(alice, copy);
    await reviewLedger(alice, copy, digest);
    expect((await getWalletBook(alice)).total).toBe("90.41");
    expect(await annualReport(alice, "2024")).toMatchObject({ expense: "9.60",
      wallets: expect.arrayContaining([expect.objectContaining({ name: "TNG", expense: "4.60" })]) });
  });
});

describe("starting from today's balance", () => {
  const day = (offset: number) => {
    const date = parseDate(todayInMalaysia());
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  };
  const start = (fields: Record<string, string> = {}) =>
    plan("paydayBalance", { today: day(0), opening: "RM800.09", nextPayday: day(10), reserved: "100", ...fields });
  const current = async (offset = 0) => (await getSalary(alice, day(offset))).paydayBalance;

  it("never books opening income or counts existing same-day activity twice, including across edits and undo", async () => {
    const today = day(0);
    await finance.createTransaction(alice, transaction(expense, "500", today));
    await finance.createTransaction(alice, transaction(expense, "10", day(1)));
    await savePlanning(alice, start());
    const dashboard = await finance.getDashboard(alice, today.slice(0, 7));
    expect(dashboard.income).toBe("0.00");
    expect(dashboard.planning?.paydayBalance).toEqual({ days: 10, end: day(10), remaining: "700.09", daily: "70.00" });
    expect((await getWalletOptions(alice)).enabled).toBe(false);
    await finance.createTransaction(alice, transaction(expense, "500", day(-1)));
    await finance.createTransaction(alice, transaction(income, "20.01", today, "INCOME"));
    const row = await finance.createTransaction(alice, transaction(expense, "12.50", today));
    expect(await current()).toMatchObject({ balance: "807.60", incoming: "20.01", outgoing: "12.50", daily: "70.76" });
    await finance.updateTransaction(alice, row.id, row.updatedAt, transaction(expense, "13", today));
    const removal = await finance.deleteTransaction(alice, row.id, (await finance.getTransaction(alice, row.id)).updatedAt);
    expect((await current())?.daily).toBe("72.01");
    await finance.undoTransactionDelete(alice, removal.token);
    expect(await current(1)).toMatchObject({ days: 9, outgoing: "23.00", remaining: "697.10", daily: "77.45" });
    expect(await current(10)).toBeNull();
  });

  it("reserves unpaid bills before payday only, and counts loan cash flows and bill payments exactly once", async () => {
    const billId = (await finance.createBill(alice, bill(expense, day(-1), "100"))).id;
    await finance.createBill(alice, { ...bill(expense, day(10), "500"), name: "On payday" });
    await finance.createBill(alice, { ...bill(expense, day(9), "20"), name: "Due later" });
    await savePlanning(alice, start());
    expect(await current()).toMatchObject({ due: "120.00", remaining: "580.09" });
    await finance.recordBillPayment(alice, billId, "0", { amount: "100", occurredOn: day(0), description: "Paid" });
    expect(await current()).toMatchObject({ due: "20.00", remaining: "580.09", outgoing: "100.00" });
    await savePlanning(alice, plan("addDebt", { direction: "in", person: "Guest", amount: "40", openedOn: day(0) }));
    const { id } = (await getDebts(alice)).debts[0];
    await savePlanning(alice, plan("pay", { id, version: "0", paidOn: day(0), amount: "10.01" }));
    expect(await current()).toMatchObject({ incoming: "10.01", outgoing: "140.00", remaining: "550.10" });
  });

  it("rejects stale edits and invalid dates and resets without modifying the monthly plan or a different owner", async () => {
    await savePlanning(alice, plan("salary", { salary: "2000", payday: "25" }));
    const invalid: Record<string, string>[] = [{ nextPayday: day(0) }, { today: day(-1) }, { opening: "-25" }, { reserved: "1.234" }];
    for (const input of invalid) {
      await expect(savePlanning(alice, start(input))).rejects.toThrow();
    }
    await savePlanning(alice, start({ opening: "0" }));
    const initial = (await current())!;
    expect(initial).toMatchObject({ daily: "0.00", remaining: "-100.00" });
    await expect(savePlanning(bob, start())).rejects.toThrow();
    await expect(savePlanning(alice, start())).rejects.toThrow("STALE");
    await expect(savePlanning(alice, start({ id: initial.revision, opening: "bad" }))).rejects.toThrow();
    await finance.createTransaction(alice, transaction(expense, "13", day(0)));
    await savePlanning(alice, start({ id: initial.revision, opening: "100", reserved: "" }));
    const revised = (await current())!;
    expect(revised).toMatchObject({ outgoing: "0.00", remaining: "100.00" });
    const remove = (id: string) => plan("deletePaydayBalance", { today: day(0), id });
    await expect(savePlanning(alice, remove(initial.revision))).rejects.toThrow("STALE");
    await signIn(bob);
    expect((await getSalary(bob)).paydayBalance).toBeNull();
    await expect(savePlanning(bob, remove(revised.revision))).rejects.toThrow("STALE");
    await signIn(alice);
    await savePlanning(alice, remove(revised.revision));
    expect(await getSalary(alice)).toMatchObject({ salary: "2000.00", paydayBalance: null, spent: "13.00" });
  });

  it.each(["02", "15", "29"])("shows cash from a February %s start and switches at Malaysian midnight before payday", async dayOfMonth => {
    const start = "2024-02-" + dayOfMonth;
    const startsOn = parseDate(start);
    const createdAt = new Date(start + "T06:00:00Z");
    await db.prisma.paydayBalance.create({ data: {
      userId: alice, startsOn, payday: parseDate("2024-03-05"), opening: "800", reserved: "100", createdAt,
    } });
    const amount = { userId: alice, type: "EXPENSE" as const, categoryId: expense, description: "Test", occurredOn: startsOn };
    await db.prisma.transaction.createMany({ data: [
      { ...amount, amount: "60", createdAt: new Date(createdAt.getTime() - 1) },
      { ...amount, amount: "50", createdAt: new Date(createdAt.getTime() + 1) },
      { ...amount, amount: "200", userId: bob, categoryId: foreignCategory },
    ] });
    const feb = await finance.getDashboard(alice, "2024-02", new Date("2024-02-29T15:59:59.999Z"));
    expect(feb).toMatchObject({ net: "-110.00", income: "0.00", expense: "110.00", planning: {
      partialMonth: { start, balance: "750.00", spent: "50.00", income: "0.00" },
      paydayBalance: { days: 5, remaining: "650.00", daily: "130.00" },
    } });
    const midnight = new Date("2024-02-29T16:00:00Z");
    expect(await finance.getDashboard(alice, "2024-03", midnight)).toMatchObject({
      net: "0.00", planning: { partialMonth: null, paydayBalance: { days: 4, remaining: "650.00", daily: "162.50" } },
    });
    expect((await finance.getDashboard(alice, "2024-02", midnight)).planning).toBeNull();
  });

  it("keeps the balance first after payday, excluding borrowing and repayments from spending and income", async () => {
    const startsOn = parseDate("2026-11-15");
    const payday = parseDate("2026-11-25");
    await db.prisma.paydayBalance.create({ data: { userId: alice, startsOn, payday, opening: "800" } });
    await db.prisma.transaction.createMany({ data: [
      { userId: alice, type: "INCOME", categoryId: income, description: "Pay", amount: "3000", occurredOn: payday },
      { userId: alice, type: "EXPENSE", categoryId: expense, description: "Lunch", amount: "50", occurredOn: payday },
    ] });
    const debt = await db.prisma.debt.create({ data: {
      userId: alice, person: "Guest", note: "", amount: "100", openedOn: payday, receivable: false,
    } });
    await db.prisma.debtPayment.create({ data: { userId: alice, debtId: debt.id, amount: "25", paidOn: payday } });
    const current = await finance.getDashboard(alice, "2026-11", payday);
    expect(current).toMatchObject({ net: "2950.00", planning: { paydayBalance: null,
      partialMonth: { balance: "3825.00", income: "3000.00", spent: "50.00", start: "2026-11-15" } } });
    expect(await getSalary(alice, "2026-11-30")).toMatchObject({ paydayBalance: null, afterPayday: { balance: "3825.00" } });
    expect((await finance.getDashboard(alice, "2026-12", parseDate("2026-12-01"))).planning?.partialMonth).toBeNull();
  });

  it("keeps the normal summary when starting on the first, with the allowance still available", async () => {
    await db.prisma.paydayBalance.create({ data: { userId: alice, startsOn: parseDate("2026-11-01"),
      payday: parseDate("2026-11-25"), opening: "100" } });
    expect((await finance.getDashboard(alice, "2026-11", parseDate("2026-11-15"))).planning)
      .toMatchObject({ partialMonth: null, paydayBalance: { days: 10, daily: "10.00" } });
  });

  it("keeps a year-end balance until midnight in Malaysia and then resumes the monthly plan", async () => {
    await savePlanning(alice, plan("salary", { salary: "2000", payday: "1" }));
    await db.prisma.paydayBalance.create({ data: {
      userId: alice, startsOn: parseDate("2026-12-15"), payday: parseDate("2027-01-01"), opening: "75.53",
    } });
    const before = await finance.getDashboard(alice, "2026-12", new Date("2026-12-31T15:59:59Z"));
    expect(before.planning).toMatchObject({ salary: null, paydayBalance: { days: 1, daily: "75.53" } });
    const after = await finance.getDashboard(alice, "2027-01", new Date("2026-12-31T16:00:00Z"));
    expect(after.planning).toMatchObject({ salary: { days: 31, daily: "0.00" }, paydayBalance: null });
  });
});

describe("integrated pay cycles", () => {
  const january = { start: "2025-01-04", end: "2025-02-04" };
  const february = { start: "2025-02-04", end: "2025-03-01" };
  const jan = "2025-01", feb = "2025-02";
  const open = (month = jan) => getMonthlyPlan(alice, month);
  const save = (month: string, cycle?: typeof january) => saveMonthlyPlan(alice, { month, revision: null, draft: {
    integrated: true, salary: "1200", cycle, groups: [looseItems([
      { id: crypto.randomUUID(), name: "Food", link: { kind: "category", id: expense }, amount: "300", paid: false },
      { id: crypto.randomUUID(), name: "Desk", amount: "70", paid: false },
    ])],
  } });

  it("converts in place, keeps a receipt, and separates the calendar ledger from the active plan", async () => {
    await save(jan);
    const initial = await open();
    await postMonthlyPayment(alice, { month: jan, revision: initial.revision, operation: "create",
      itemId: initial.draft!.groups[0].items[1].id, categoryId: expense, occurredOn: "2025-01-06" });
    for (const [date, value] of [["2025-01-01","5"],["2025-01-03","10"],["2025-01-04","20"],["2025-02-03","40"],["2025-02-04","80"]]) {
      await finance.createTransaction(alice, transaction(expense, value, date));
    }
    await finance.createTransaction(alice, transaction(income, "1200", january.start, "INCOME"));
    const old = await open();
    expect(old.projection?.flexibleSpent).toBe("35.00");
    const request = { month: jan, revision: old.revision, cycle: january };
    await expect(updateCycle(bob, request)).rejects.toThrow();
    await updateCycle(alice, request);
    await expect(updateCycle(alice, request)).rejects.toThrow("STALE");
    const converted = await open();
    expect(converted.draft).toEqual({ ...old.draft, cycle: january });
    expect(converted.receipts).toEqual(old.receipts);
    expect(converted.projection).toMatchObject({ flexibleSpent: "60.00", paid: "70.00", ledger: "130.00", income: "1200.00" });
    await save(feb, february);
    expect((await finance.getDashboard(alice, jan, parseDate(january.start))).integrated).toMatchObject({ days: 31 });
    const before = await finance.getDashboard(alice, feb, new Date("2025-02-03T15:59:59.999Z"));
    expect(before).toMatchObject({ expense: "120.00", income: "0.00", integrated: { month: jan, days: 1, flexibleSpent: "60.00" } });
    expect((await getMonthlyPlan(alice, feb, "2025-02-03")).month).toBe(jan);
    expect((await getSalary(alice, "2025-02-03")).integrated?.month).toBe(jan);
    const after = await finance.getDashboard(alice, feb, new Date("2025-02-03T16:00:00Z"));
    expect(after).toMatchObject({ expense: "120.00", endedCycle: { month: jan }, integrated: { month: feb, days: 25, flexibleSpent: "80.00" } });
    expect((await finance.getDashboard(alice, jan, parseDate(january.start))).expense).toBe("105.00");
    await updateCycle(alice, { month: jan, revision: converted.revision, cycle: null, reviewed: { after: (await open(feb)).revision } });
    expect((await open()).draft).toEqual(old.draft);
    expect((await open()).projection?.flexibleSpent).toBe("35.00");
    expect((await finance.listTransactions(alice)).total).toBe(7);
  });

  it("moves both sides atomically on an early or late payday and rejects unreviewed or closed neighbours", async () => {
    await save(jan, january);
    await expect(save(feb, { ...february, start: "2025-02-03" })).rejects.toThrow("CYCLE_CONFLICT");
    await save(feb, february);
    await finance.createTransaction(alice, transaction(expense, "33", "2025-02-03"));
    const first = await open(), next = await open(feb);
    const early = { month: jan, revision: first.revision, cycle: { ...january, end: "2025-02-02" } };
    await expect(updateCycle(alice, early)).rejects.toThrow("CYCLE_CONFLICT");
    await expect(updateCycle(alice, { ...early, reviewed: { after: crypto.randomUUID() } })).rejects.toThrow("STALE");
    await updateCycle(alice, { ...early, reviewed: { after: next.revision } });
    expect((await open(feb)).draft?.cycle?.start).toBe("2025-02-02");
    expect((await open(feb)).projection?.flexibleSpent).toBe("33.00");
    expect((await open()).projection?.flexibleSpent).toBe("0.00");
    await updateCycle(alice, { month: feb, revision: (await open(feb)).revision, cycle: { ...february, start: "2025-02-07" },
      reviewed: { before: (await open()).revision } });
    const late = await open();
    expect(late.draft?.cycle?.end).toBe("2025-02-07");
    expect(late.projection?.flexibleSpent).toBe("33.00");
    expect((await open(feb)).projection?.flexibleSpent).toBe("0.00");
    await closeMonth(alice, { month: jan, revision: late.revision, choice: "free", amount: late.projection!.closable });
    await expect(updateCycle(alice, { month: feb, revision: (await open(feb)).revision, cycle: february,
      reviewed: { before: (await open()).revision } })).rejects.toThrow("CYCLE_CONFLICT");
  });

  it("moves the one-off balance cutoff only when the changed date is reviewed", async () => {
    const initial = await db.prisma.paydayBalance.create({ data: { userId: alice, opening: "120",
      startsOn: parseDate("2024-12-30"), payday: parseDate(january.start) } });
    await save(jan, january);
    const early = { month: jan, revision: (await open()).revision, cycle: { ...january, start: "2025-01-02" } };
    await expect(updateCycle(alice, early)).rejects.toThrow("CYCLE_CONFLICT");
    expect((await open()).context.opening?.payday).toBe(january.start);
    await updateCycle(alice, { ...early, reviewed: { opening: initial.revision } });
    const shifted = (await open()).context.opening!;
    expect(shifted.payday).toBe("2025-01-02");
    expect(shifted.revision).not.toBe(initial.revision);
    expect((await finance.getDashboard(alice, jan, parseDate("2025-01-02"))).planning?.paydaySurplus)
      .toMatchObject({ payday: "2025-01-02", end: "2025-01-01", amount: "120.00" });
  });

  it("keeps the opening estimate through the third, then uses its surplus once without charging day one twice", async () => {
    await db.prisma.paydayBalance.create({ data: { userId: alice, opening: "120",
      startsOn: parseDate("2024-12-30"), payday: parseDate(january.start) } });
    await save(jan, january);
    await finance.createTransaction(alice, transaction(expense, "30", "2025-01-02"));
    await finance.createTransaction(alice, transaction(income, "15", "2025-01-03", "INCOME"));
    await finance.createTransaction(alice, transaction(income, "1200", january.start, "INCOME"));
    const before = await finance.getDashboard(alice, jan, parseDate("2025-01-03"));
    expect(before).toMatchObject({ expense: "30.00", planning: { paydayBalance: { remaining: "105.00" } }, integrated: { flexibleLeft: "300.00", ledger: "0.00", days: 0 } });
    const { revision, amount, budgetRevision } = (await finance.getDashboard(alice, jan, parseDate(january.start))).planning!.paydaySurplus!;
    await decidePayday(alice, { revision, amount, budgetRevision, choice: "budget" });
    const saved = await open();
    expect(saved.projection).toMatchObject({ carry: "105.00", income: "1200.00", paydayIncome: "0.00", flexibleLeft: "300.00", projected: "935.00", safe: "935.00" });
    await updateCycle(alice, { month: jan, revision: saved.revision, cycle: null });
    expect((await open()).projection).toMatchObject({ carry: "105.00", income: "1215.00", paydayIncome: "15.00", flexibleLeft: "270.00", safe: "935.00" });
  });

  it("keeps bill due dates, dated goal deposits, repayments and manual receipts inside their selected cycle", async () => {
    const date = "2025-02-01";
    const recurring = await finance.createBill(alice, bill(expense, date, "60"));
    await savePlanning(alice, plan("addGoal", { name: "Gear", target: "600" }));
    await savePlanning(alice, plan("addDebt", { direction: "out", person: "Guest", amount: "100", openedOn: january.start }));
    const goal = (await getGoals(alice)).rows[0];
    const debt = (await getDebts(alice)).debts[0];
    const items = (["bill","goal","debt"] as const).map((kind, i) => ({ id: crypto.randomUUID(), name: kind,
      link: { kind, id: [recurring.id, goal.id, debt.id][i] }, amount: "60", paid: false, saving: kind === "goal" }));
    const receipt = { id: crypto.randomUUID(), name: "Receipt", amount: "12", paid: false };
    await saveMonthlyPlan(alice, { month: jan, revision: null, draft: { integrated: true, cycle: january, salary: "500",
      groups: [looseItems([...items, receipt])] } });
    await save(feb, february);
    expect((await open()).targets.find(t => t.id === recurring.id)?.scheduled).toBe(date);
    for (const item of items) {
      await postMonthlyPayment(alice, { month: jan, revision: (await open()).revision, operation: "source",
        itemId: item.id, amount: "60", sourceVersion: 0, occurredOn: item.link.kind === "bill" ? february.start : date });
    }
    const input = { month: jan, revision: (await open()).revision, operation: "create", itemId: receipt.id, categoryId: expense };
    await expect(postMonthlyPayment(alice, { ...input, occurredOn: february.start })).rejects.toThrow("STALE");
    await postMonthlyPayment(alice, { ...input, occurredOn: date });
    expect((await open()).projection).toMatchObject({ ledger: "12.00", deposits: "60.00", repayments: "60.00", paid: "132.00" });
    expect((await finance.getDashboard(alice, jan, parseDate("2025-01-30"))).calendarDeposits).toBe("0.00");
    expect((await finance.getDashboard(alice, feb, parseDate("2025-02-02"))).calendarDeposits).toBe("60.00");
    expect((await open(feb)).projection).toMatchObject({ ledger: "60.00", deposits: "0.00", repayments: "0.00", flexibleSpent: "0.00" });
    await updateCycle(alice, { month: jan, revision: (await open()).revision, cycle: { ...january, end: date },
      reviewed: { after: (await open(feb)).revision } });
    expect((await open()).projection?.deposits).toBe("0.00");
    expect((await open(feb)).projection?.deposits).toBe("60.00");
    expect((await getGoals(alice)).saved).toBe("60.00");
  });
});

describe("pre-payday surplus", () => {
  const month = "2025-01";
  const dashboard = (when = "2025-01-03T16:00:00Z") => finance.getDashboard(alice, month, new Date(when));
  const create = (opening = "140.25") => db.prisma.paydayBalance.create({ data: {
    userId: alice, startsOn: parseDate("2024-12-30"), payday: parseDate("2025-01-04"), opening, reserved: "10.25",
    createdAt: new Date("2024-12-30T05:00:00Z"),
  } });
  const budget = () => saveMonthlyPlan(alice, { month, revision: null, draft: {
    integrated: true, salary: "1000", groups: [looseItems([{
      id: crypto.randomUUID(), name: "Food", amount: "900", paid: false, spendingType: "flexible",
      link: { kind: "category", id: expense },
    }])],
  } });

  it("switches at local midnight, excludes payday, survives February and credits the open January plan once", async () => {
    await create();
    await budget();
    await db.prisma.transaction.createMany({ data: [
      { userId: alice, type: "EXPENSE", categoryId: expense, amount: "200", description: "Earlier",
        occurredOn: parseDate("2024-12-30"), createdAt: new Date("2024-12-30T04:00:00Z") },
      { userId: alice, type: "EXPENSE", categoryId: expense, amount: "10", description: "Later",
        occurredOn: parseDate("2024-12-30"), createdAt: new Date("2024-12-30T05:00:01Z") },
    ] });
    await finance.createTransaction(alice, transaction(expense, "20", "2025-01-03"));
    await finance.createTransaction(alice, transaction(income, "1000", "2025-01-04", "INCOME"));
    await finance.createTransaction(alice, transaction(expense, "50", "2025-01-04"));
    await finance.createBill(alice, bill(expense, "2025-01-03", "15"));
    await finance.createBill(alice, { ...bill(expense, "2025-01-04", "45"), name: "Later" });
    expect((await dashboard("2025-01-03T15:59:59.999Z")).planning).toMatchObject({
      paydaySurplus: null, paydayBalance: { remaining: "85.00", days: 1 },
    });
    const first = await dashboard();
    expect(first.planning).toMatchObject({ paydayBalance: null, paydaySurplus: {
      start: "2024-12-30", end: "2025-01-03", payday: "2025-01-04", amount: "85.00", bills: "15.00", reserved: "10.25",
    } });
    const { revision, amount, budgetRevision } = first.planning!.paydaySurplus!;
    const request = { revision, amount, choice: "budget", budgetRevision };
    expect((await finance.getDashboard(alice, "2025-02", parseDate("2025-02-20"))).planning?.paydaySurplus)
      .toEqual(first.planning!.paydaySurplus);
    await expect(decidePayday(alice, { ...request, budgetRevision: crypto.randomUUID() })).rejects.toThrow("STALE");
    await expect(decidePayday(alice, { ...request, amount: "999.00" })).rejects.toThrow("STALE");
    await expect(decidePayday(alice, { ...request, userId: bob })).rejects.toThrow();
    await expect(savePlanning(alice, plan("paydayBalance", { today: todayInMalaysia() }))).rejects.toThrow("PENDING_PAYDAY");
    await decidePayday(alice, request);
    await expect(decidePayday(alice, request)).rejects.toThrow("STALE");
    expect(await dashboard()).toMatchObject({ income: "1000.00", expense: "70.00", planning: { paydaySurplus: null },
      integrated: { safe: "185.00", projected: "185.00", carry: "85.00", salary: "1000.00", flexibleSpent: "70.00" } });
    const today = todayInMalaysia();
    const next = parseDate(today);
    next.setUTCDate(next.getUTCDate() + 1);
    await savePlanning(alice, plan("paydayBalance", { today, opening: "50", nextPayday: next.toISOString().slice(0, 10) }));
    expect((await getMonthlyPlan(alice, month)).projection?.carry).toBe("85.00");
  });

  it("counts income from early January once when the budget uses recorded income", async () => {
    await create();
    await saveMonthlyPlan(alice, { month, revision: null, draft: { integrated: true, salary: "", groups: [
      looseItems([{ id: crypto.randomUUID(), name: "Rent", amount: "100", paid: false }]),
    ] } });
    await finance.createTransaction(alice, transaction(income, "15", "2025-01-02", "INCOME"));
    await finance.createTransaction(alice, transaction(income, "1000", "2025-01-04", "INCOME"));
    const { revision, amount, budgetRevision } = (await dashboard()).planning!.paydaySurplus!;
    expect(amount).toBe("145.00");
    await decidePayday(alice, { revision, amount, budgetRevision, choice: "budget" });
    expect((await dashboard()).integrated).toMatchObject({
      // 130 brought in + 15 early income + 1,000 salary - 100 rent.
      carry: "145.00", income: "1015.00", paydayIncome: "15.00", projected: "1045.00", liquid: "1045.00", safe: "1045.00",
    });
  });

  it("keeps a pre-payday bill reserved when it is paid in parts on and after payday", async () => {
    await create();
    const { id } = await finance.createBill(alice, bill(expense, "2025-01-02", "30"));
    const before = (await dashboard()).planning!.paydaySurplus!;
    expect(before).toMatchObject({ amount: "100.00", bills: "30.00" });
    await finance.recordBillPayment(alice, id, "0", { amount: "10", occurredOn: "2025-01-04", description: "Part", settlement: "partial" });
    expect((await dashboard()).planning!.paydaySurplus).toEqual(before);
    await finance.recordBillPayment(alice, id, "1", { amount: "20", occurredOn: "2025-01-05", description: "Rest" });
    expect((await dashboard("2025-01-06T04:00:00Z")).planning!.paydaySurplus).toEqual(before);
  });

  it("keeps the choice pending if the budget is closed after review", async () => {
    await create();
    await budget();
    const { revision, amount, budgetRevision } = (await dashboard()).planning!.paydaySurplus!;
    await closeMonth(alice, { month, revision: budgetRevision, amount: "0.00", choice: "free" });
    await expect(decidePayday(alice, { revision, amount, budgetRevision, choice: "budget" })).rejects.toThrow("STALE");
    expect((await dashboard()).planning!.paydaySurplus).toMatchObject({ amount, revision, budgetRevision: null });
    await decidePayday(alice, { revision, amount, choice: "wallet" });
    expect((await dashboard()).planning!.paydaySurplus).toBeNull();
  });

  it.each([false, true])("saves only once to an owned goal, outside regular deposits (Telegram %s)", async telegram => {
    await create();
    await budget();
    if (telegram) await db.prisma.telegramConnection.create({ data: { userId: alice, telegramUserId: "56789",
      planningMemory: { goal: { name: "Bike", target: "500" } } } });
    else await savePlanning(alice, plan("addGoal", { name: "Bike", target: "500" }));
    const foreign = await db.prisma.savingsGoal.create({ data: { userId: bob, name: "Foreign", target: "500" } });
    const { revision, amount, goals } = (await dashboard()).planning!.paydaySurplus!;
    const request = { revision, amount, choice: "goal", goalId: goals[0].id, version: goals[0].version };
    await expect(decidePayday(alice, { ...request, goalId: foreign.id })).rejects.toThrow("STALE");
    await expect(decidePayday(alice, { ...request, version: 50 })).rejects.toThrow("STALE");
    await expect(decidePayday(bob, request)).rejects.toThrow();
    await decidePayday(alice, request);
    await expect(decidePayday(alice, request)).rejects.toThrow("STALE");
    expect(await getGoals(alice)).toMatchObject({ saved: "130.00", surplusHistory: [{ name: "Bike", amount: "130.00", telegram, payday: true }] });
    expect((await dashboard()).integrated).toMatchObject({ deposits: "0.00", carry: "0.00" });
    if (telegram) {
      await unlinkTelegram(alice);
      expect((await getGoals(alice)).surplusHistory[0].name).toBeUndefined();
    }
    expect((await dashboard()).planning?.paydaySurplus).toBeNull();
  });

  it("rejects stale amounts, insufficient capacity, missing plans and repeat requests without moving cash", async () => {
    const { revision } = await create();
    const goal = await db.prisma.savingsGoal.create({ data: { userId: alice, name: "Trip", target: "12" } });
    const request = { revision, amount: "130.00", choice: "wallet" };
    await expect(decidePayday(alice, { ...request, choice: "budget", budgetRevision: crypto.randomUUID() })).rejects.toThrow("STALE");
    await expect(decidePayday(alice, { ...request, choice: "goal", goalId: goal.id, version: 0 })).rejects.toThrow("GOAL_LIMIT");
    await finance.createTransaction(alice, transaction(expense, "5", "2024-12-31"));
    await expect(decidePayday(alice, request)).rejects.toThrow("STALE");
    const reviewed = { ...request, amount: "125.00" };
    await decidePayday(alice, reviewed);
    await expect(decidePayday(alice, reviewed)).rejects.toThrow("STALE");
    expect((await dashboard()).planning?.paydaySurplus).toBeNull();
    expect((await finance.listTransactions(alice)).total).toBe(1);
    expect(await db.prisma.walletMovement.count()).toBe(0);
    expect((await getGoals(alice)).saved).toBe("0.00");
  });

  it("never offers a shortfall, zero or a premature allocation", async () => {
    const row = await create("10.25");
    expect((await dashboard()).planning?.paydaySurplus).toBeNull();
    await finance.createTransaction(alice, transaction(expense, "1", "2024-12-31"));
    expect((await dashboard()).planning?.paydaySurplus).toBeNull();
    const tomorrow = parseDate(todayInMalaysia());
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    await db.prisma.paydayBalance.update({ where: { userId: alice }, data: { payday: tomorrow, opening: "100" } });
    await expect(decidePayday(alice, { revision: row.revision, amount: "88.75", choice: "wallet" })).rejects.toThrow("STALE");
  });
});

describe("planning through scoped web sessions", () => {
  it("splits odd sen and never counts a repayment as income, even on replay", async () => {
    const split = { splitId: crypto.randomUUID(), note: "Shared lunch", amount: "10.01", openedOn: "2024-02-29", guests: "Alice, Bo" };
    await expect(savePlanning(alice, plan("split", { ...split, categoryId: foreignCategory }))).rejects.toThrow();
    await expect(savePlanning(alice, plan("split", { ...split, guests: "Ali, ali" }))).rejects.toThrow();
    expect((await getDebts(alice)).debts).toHaveLength(0);
    const shares = await savePlanning(alice, plan("split", { ...split, categoryId: expense }));
    expect(shares).toMatchObject({ own: "3.34", others: [{ amount: "3.34" }, { amount: "3.33" }] });
    await expect(savePlanning(alice, plan("split", { ...split, categoryId: expense }))).rejects.toThrow();
    const { debts, incoming } = await getDebts(alice);
    expect(incoming).toBe("6.67");
    const id = debts.find(row => row.person === "Alice")!.id;
    const pay = plan("pay", { id, version: "0", paidOn: "2024-03-01", amount: "1.11" });
    const attempts = await Promise.allSettled([savePlanning(alice, pay), savePlanning(alice, pay)]);
    expect(attempts.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect((await getDebts(alice)).incoming).toBe("5.56");
    await expect(savePlanning(alice, plan("pay", { id, version: "1", paidOn: "2024-03-01", amount: "2.24" }))).rejects.toThrow();
    expect(await finance.listTransactions(alice)).toMatchObject({ income: "0.00", expense: "3.34", total: 1 });
    await signIn(bob);
    await expect(getDebts(alice)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(savePlanning(bob, plan("deleteDebt", { id, version: "1" }))).rejects.toThrow();
    expect((await getDebts(bob)).debts).toEqual([]);
  });

  it("keeps savings separate and projects a short pay cycle with bills, goals and reserves", async () => {
    await savePlanning(alice, plan("addGoal", { name: "Trip", target: "500", saved: "400", monthly: "140" }));
    const { id } = (await getGoals(alice)).rows[0];
    const add = plan("deposit", { id, amount: "60", version: "0" });
    await savePlanning(alice, add);
    await expect(savePlanning(alice, add)).rejects.toThrow("STALE");
    expect((await getGoals(alice)).rows[0]).toMatchObject({ saved: "460.00", percent: "92", months: "1" });
    await finance.createBill(alice, bill(expense, "2024-03-01", "25.30"));
    await finance.createTransaction(alice, transaction(expense, "10.20", "2024-02-29"));
    await finance.createTransaction(alice, transaction(expense, "80", "2024-02-28"));
    await savePlanning(alice, plan("salary", { salary: "1100", payday: "31", label: "Food", reserve: "100" }));
    expect(await getSalary(alice, "2024-02-29")).toMatchObject({ start: "2024-02-29", end: "2024-03-31", days: 31,
      due: "25.30", savings: "40.00", remaining: "924.50", daily: "29.82", spent: "10.20" });
    await signIn(bob);
    expect((await getGoals(bob)).rows).toEqual([]);
    await expect(savePlanning(bob, plan("deleteGoal", { id, version: "1" }))).rejects.toThrow();
    expect((await getSalary(bob)).remaining).toBe("0.00");
  });

  it("shares linked goals only through their reviewed profile revision", async () => {
    const link = await db.prisma.telegramConnection.create({ data: { userId: alice, telegramUserId: "1234",
      planningMemory: { language: "en", goal: { name: "Trip", target: "500" }, payday: 20 } } });
    await savePlanning(alice, plan("addGoal", { name: "Trip", target: "900" }));
    await expect(savePlanning(alice, plan("addGoal", { name: "TRIP", target: "800" }))).rejects.toThrow("DUPLICATE");
    const web = (await getGoals(alice)).rows.find(row => !row.telegram)!;
    await savePlanning(alice, plan("deposit", { id: web.id, version: "0", source: "web", amount: "25" }));
    const form = plan("deposit", { id: "0", version: "0", source: "telegram", revision: "0", connection: link.id, amount: "60" });
    await savePlanning(alice, form);
    await expect(savePlanning(alice, form)).rejects.toThrow("STALE");
    expect(await db.prisma.telegramConnection.findUnique({ where: { userId: alice } })).toMatchObject({
      planningVersion: 1, planningMemory: { language: "en", saved: "60.00", payday: 20 },
    });
    await db.prisma.telegramConnection.delete({ where: { userId: alice } });
    expect((await getGoals(alice)).rows).toMatchObject([{ id: web.id, saved: "25.00" }]);
  });

  it("rolls up project tags across years, scopes tag changes and restores them on undo", async () => {
    const a = await finance.createTransaction(alice, { ...transaction(expense, "30", "2024-12-31"), tags: "Trip, Food, Trip" });
    await finance.createTransaction(alice, { ...transaction(income, "100", "2025-01-01", "INCOME"), tags: "Trip" });
    expect((await finance.listTransactions(alice, { tag: "Trip" })).total).toBe(2);
    expect((await annualReport(alice, "2024"))).toMatchObject({ expense: "30.00", income: "0.00", rate: null });
    expect((await annualReport(alice, "2025"))).toMatchObject({ expense: "0.00", income: "100.00", rate: "100.0" });
    const undo = await finance.deleteTransaction(alice, a.id, a.updatedAt);
    await finance.undoTransactionDelete(alice, undo.token);
    await savePlanning(alice, plan("renameTag", { tag: "Trip", name: "Food", count: "2" }));
    expect(await projectReport(alice)).toEqual([{ tag: "Food", count: 2, income: "100.00", expense: "30.00", net: "70.00" }]);
    await savePlanning(alice, plan("removeTag", { tag: "Food", count: "2" }));
    expect(await projectReport(alice)).toEqual([]);
    expect((await finance.listTransactions(alice)).total).toBe(2);
  });

  it("previews CSV safely, rejects invalid files, prevents stale imports and escapes spreadsheets", async () => {
    const row = '2024-02-29,EXPENSE,12.33,Makanan & Minuman,"=Test, ""quote""\nnext","Trip, Family"';
    const file = [header, row, row].join("\r\n");
    expect(() => parseCsv(header + '\n"bad')).toThrow();
    await expect(reviewLedger(alice, file.replace("2024-02-29", "2023-02-29"))).rejects.toThrow();
    await expect(reviewLedger(alice, file.replace("Makanan & Minuman", "Gaji"))).rejects.toThrow();
    const review = await reviewLedger(alice, file);
    expect(review.count).toBe(1);
    expect((await finance.listTransactions(alice)).total).toBe(0);
    await expect(reviewLedger(alice, file.replace("12.33", "99"), review.digest)).rejects.toThrow("STALE");
    await reviewLedger(alice, file, review.digest);
    await expect(reviewLedger(alice, file, review.digest)).rejects.toThrow("STALE");
    const exported = await exportLedger(alice, "2024");
    expect(exported).toContain("\"'=Test");
    expect((await reviewLedger(alice, exported)).count).toBe(0);
    expect(parseCsv(exported)[0]).toMatchObject({ description: '=Test, "quote"\nnext', tags: "Trip, Family" });
    await signIn(bob);
    await expect(exportLedger(alice, null)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(reviewLedger(bob, file, review.digest)).rejects.toThrow("STALE");
    expect((await finance.listTransactions(bob)).total).toBe(0);
  });
});

describe("finance CRUD through real sessions and Prisma", () => {
  it("fills a single scoped draft without writing, guessing a category or accepting multiple prices", async () => {
    const draft = await draftTransaction("Makan nasi ayam RM12 tadi");
    expect(draft.draft).toMatchObject({ type: "EXPENSE", amount: "12.00", categoryId: alice + ":default:food",
      occurredOn: todayInMalaysia(), description: "Makan nasi ayam" });
    expect((await draftTransaction("Kopi RM7", "2024-02-29")).draft?.occurredOn).toBe("2024-02-29");
    expect((await draftTransaction("Kopi RM7 hari ini", "2024-02-29")).draft?.occurredOn).toBe(todayInMalaysia());
    expect((await draftTransaction("Kopi RM7", "2023-02-29")).error).toBeTruthy();
    expect((await draftTransaction("Coffee RM7 yesterday")).draft?.amount).toBe("7.00");
    expect((await draftTransaction("Kopi RM7 dan petrol RM50")).draft).toBeUndefined();
    expect((await draftTransaction("Kopi RM7 RM15")).draft).toBeUndefined();
    expect((await draftTransaction("Kopi RM7 token")).draft).toBeUndefined();
    expect((await draftTransaction("Stiker RM8")).draft?.categoryId).toBeUndefined();
    expect((await draftTransaction("Kopi")).draft?.amount).toBeUndefined();
    expect(await db.prisma.transaction.count()).toBe(0);
    context.requestHeaders = new Headers();
    await expect(draftTransaction("Kopi RM10")).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });

  it("restores exactly the latest owned deletion once and keeps the original identity and source", async () => {
    const first = await finance.createTransaction(alice, transaction(expense));
    const old = await finance.deleteTransaction(alice, first.id, first.updatedAt);
    const row = await finance.createTransaction(alice, transaction(expense, "22.01"));
    await db.prisma.transaction.update({ where: { id: row.id }, data: { source: "TELEGRAM", updatedAt: new Date(row.updatedAt) } });
    const undo = await finance.deleteTransaction(alice, row.id, row.updatedAt);
    expect((await finance.listTransactions(alice)).undo?.token).toBe(undo.token);
    await expect(finance.undoTransactionDelete(alice, old.token)).rejects.toMatchObject({ code: "UNDO_EXPIRED" });
    await signIn(bob);
    expect((await finance.listTransactions(bob)).undo).toBeNull();
    await expect(finance.undoTransactionDelete(bob, undo.token)).rejects.toMatchObject({ code: "UNDO_EXPIRED" });
    await expect(finance.undoTransactionDelete(alice, undo.token)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await signIn(alice);
    const attempts = await Promise.allSettled([1, 2].map(() => finance.undoTransactionDelete(alice, undo.token)));
    expect(attempts.filter(item => item.status === "fulfilled")).toHaveLength(1);
    const restored = await finance.getTransaction(alice, row.id);
    expect(restored).toMatchObject({ createdAt: row.createdAt, categoryId: expense, amount: "22.01", source: "TELEGRAM" });
    expect(restored.updatedAt).not.toBe(row.updatedAt);
    await expect(finance.deleteTransaction(alice, row.id, row.updatedAt)).rejects.toMatchObject({ code: "TRANSACTION_CHANGED" });
    expect(await db.prisma.transactionUndo.count()).toBe(0);
  });

  it("cleans expired web snapshots for unlinked users while leaving active recovery intact", async () => {
    const row = await finance.createTransaction(alice, transaction(expense));
    const { token } = await finance.deleteTransaction(alice, row.id, row.updatedAt);
    await runTelegramNotifications();
    expect((await finance.listTransactions(alice)).undo?.token).toBe(token);
    await db.prisma.transactionUndo.update({ where: { token }, data: { expiresAt: new Date(0) } });
    expect(await runTelegramNotifications()).toMatchObject({ sent: 0, failed: 0 });
    expect(await db.prisma.transactionUndo.count({ where: { userId: alice } })).toBe(0);
  });

  it("rejects an expired undo and a missing category without reviving the transaction", async () => {
    const row = await finance.createTransaction(alice, transaction(expense));
    const { token } = await finance.deleteTransaction(alice, row.id, row.updatedAt);
    await finance.deleteCategory(alice, expense);
    await expect(finance.undoTransactionDelete(alice, token)).rejects.toMatchObject({ code: "CATEGORY_MISMATCH" });
    await db.prisma.transactionUndo.update({ where: { token }, data: { expiresAt: new Date(0) } });
    expect((await finance.listTransactions(alice)).undo).toBeNull();
    await expect(finance.undoTransactionDelete(alice, token)).rejects.toMatchObject({ code: "UNDO_EXPIRED" });
    expect(await db.prisma.transaction.count()).toBe(0);
  });

  it("restores the bill schedule atomically and refuses to overwrite a later bill edit", async () => {
    const { id } = await finance.createBill(alice, bill(expense, "2026-01-31"));
    const payment = await finance.recordBillPayment(alice, id, "0", { amount: "13.50", occurredOn: "2026-01-30", description: "Test payment" });
    const deletion = await finance.deleteTransaction(alice, payment.id, payment.updatedAt);
    expect(await finance.getBill(alice, id)).toMatchObject({ paymentsMade: 0, nextDueOn: "2026-01-31" });
    await finance.undoTransactionDelete(alice, deletion.token);
    expect(await finance.getBill(alice, id)).toMatchObject({ paymentsMade: 1, nextDueOn: "2026-02-28", version: 3 });
    const record = await finance.getTransaction(alice, payment.id);
    expect(record).toMatchObject({ amount: "13.50", isBillPayment: true });
    const again = await finance.deleteTransaction(alice, payment.id, record.updatedAt);
    await finance.updateBill(alice, id, "4", bill(expense, "2026-02-12"));
    await expect(finance.undoTransactionDelete(alice, again.token)).rejects.toMatchObject({ code: "BILL_CHANGED" });
    expect((await finance.listTransactions(alice)).total).toBe(0);
    expect(await finance.getBill(alice, id)).toMatchObject({ paymentsMade: 0, nextDueOn: "2026-02-12" });
  });

  it("scopes the current dashboard to open balances and shares the salary and savings calculations", async () => {
    const date = new Date("2026-11-09T16:15:00Z");
    const dashboard = async () => (await finance.getDashboard(alice, "2026-11", date)).planning;
    expect(await dashboard()).toMatchObject({ debts: null, goals: [], salary: null });
    const debt = { person: "Synthetic", openedOn: new Date("2026-11-01"), note: "", userId: alice,
      amount: "39.00", receivable: false, dueOn: new Date("2026-11-09") };
    const open = await db.prisma.debt.create({ data: debt });
    const settled = await db.prisma.debt.create({ data: debt });
    await db.prisma.debt.createMany({ data: [
      { ...debt, receivable: true, dueOn: new Date("2026-11-10") }, { ...debt, userId: bob },
    ] });
    await db.prisma.debtPayment.createMany({ data: [
      { userId: alice, debtId: open.id, amount: "12.47", paidOn: debt.openedOn },
      { userId: alice, debtId: settled.id, amount: debt.amount, paidOn: debt.openedOn },
    ] });
    await savePlanning(alice, plan("addGoal", { name: "Trip", target: "200", saved: "36.50", monthly: "25" }));
    await db.prisma.telegramConnection.create({ data: { userId: alice, telegramUserId: "991111111", planningMemory: {
      goal: { name: "Trip", target: "100.00" }, saved: "51.00",
    } } });
    await savePlanning(alice, plan("salary", { salary: "2000", payday: "25" }));
    const { daily, days, end } = await getSalary(alice, "2026-11-10");
    expect(await dashboard()).toMatchObject({
      debts: { incoming: "39.00", outgoing: "26.53", overdue: 1 },
      goals: [{ name: "Trip", telegram: true, percent: "51" }, { name: "Trip", telegram: false, percent: "18" }],
      salary: { daily:"0.00", days, end },
    });
    expect(daily).toBe("131.66"); // Salary template preview, before income is posted.
    expect((await finance.getDashboard(alice, "2026-10", date)).planning).toBeNull();
    await signIn(bob);
    expect((await finance.getDashboard(bob, "2026-11", date)).planning).toMatchObject({
      debts: { incoming: "0.00", outgoing: "39.00", overdue: 1 }, goals: [], salary: null,
    });
  });

  it("compares matched local days only and reports completed savings without exposing planning memory", async () => {
    const date = new Date("2026-11-09T16:15:00Z");
    await finance.createTransaction(alice, transaction(expense, "10.00", "2026-10-10"));
    await finance.createTransaction(alice, transaction(expense, "100.00", "2026-10-11"));
    await finance.createTransaction(alice, transaction(expense, "11.20", "2026-11-10"));
    await finance.createTransaction(alice, transaction(expense, "50.00", "2026-11-11"));
    expect((await finance.getDashboard(alice, "2026-11", date)).reachedGoal).toBe(false);
    await db.prisma.telegramConnection.create({ data: { userId: alice, telegramUserId: "991111111", planningMemory: {
      goal: { name: "Test fund", target: "100.00" }, saved: "100.00",
    } } });
    const summary = await finance.getDashboard(alice, "2026-11", date);
    expect(summary.change).toEqual({ categoryId: expense, increased: true, percent: "12.0", days: 10 });
    expect(summary.comparison).toEqual({ current: "11.20", previous: "10.00", difference: "1.20", percent: "12.0", days: 10 });
    expect(summary.reachedGoal).toBe(true);
    expect(summary.categories.find(c => c.id === expense)?.frequency).toBe(4);
    expect(JSON.stringify(summary)).not.toContain("Test fund");
    const history = await finance.getDashboard(alice, "2026-11", new Date("2027-01-01"));
    expect(history.change).toMatchObject({ increased: false, percent: "44.4" });
    expect(history.comparison).toMatchObject({ current: "61.20", previous: "110.00", difference: "-48.80", percent: "44.4" });
    expect(await finance.getDashboard(alice, "2026-10", date)).toMatchObject({ change: null, comparison: null });
    expect((await finance.getDashboard(alice, "2026-11", new Date("2026-10-01"))).comparison).toBeNull();
  });

  it("compares all spending across a short February, even when categories differ", async () => {
    const date = new Date("2028-03-31T04:00:00Z");
    const other = (await db.prisma.category.findFirstOrThrow({ where: { userId: alice, transactionType: "EXPENSE", id: { not: expense } } })).id;
    await finance.createTransaction(alice, transaction(other, "48.59", "2028-02-29"));
    await finance.createTransaction(alice, transaction(expense, "48.59", "2028-03-29"));
    await finance.createTransaction(alice, transaction(expense, "5.00", "2028-03-30"));
    expect(await finance.getDashboard(alice, "2028-03", date)).toMatchObject({
      expense: "53.59", change: null,
      comparison: { current: "48.59", previous: "48.59", difference: "0.00", percent: "0.0", days: 29 },
    });
  });

  it("guards active bill names on creation, rename and resume while allowing paused and literal names", async () => {
    const base = bill(expense, "2026-02-01");
    const conflict = { code: "BILL_NAME_IN_USE" };
    const { id } = await finance.createBill(alice, base);
    await expect(finance.createBill(alice, { ...base, name: base.name.toUpperCase() })).rejects.toMatchObject(conflict);
    const other = await finance.createBill(alice, { ...base, name: "Synthetic b_ll" });
    await expect(finance.updateBill(alice, other.id, "0", base)).rejects.toMatchObject(conflict);
    const paused = await finance.createBill(alice, { ...base, active: "no" });
    await expect(finance.updateBill(alice, paused.id, "0", base)).rejects.toMatchObject(conflict);
    await finance.updateBill(alice, id, "0", { ...base, active: "no" });
    await finance.updateBill(alice, paused.id, "0", base);
  });

  it("does not reopen a completed schedule over a newer active bill on payment deletion", async () => {
    const base = bill(expense, "2026-02-01");
    const { id } = await finance.createBill(alice, base);
    await db.prisma.recurringBill.update({ where: { id }, data: { paymentLimit: 1 } });
    await finance.recordBillPayment(alice, id, "0", { amount: base.amount, occurredOn: base.nextDueOn, description: "Final" });
    const row = await db.prisma.transaction.findFirstOrThrow({ where: { billId: id } });
    await finance.createBill(alice, base);
    await expect(finance.deleteTransaction(alice, row.id, row.updatedAt.toISOString())).rejects.toMatchObject({ code: "BILL_NAME_IN_USE" });
    expect(await db.prisma.transaction.count({ where: { billId: id } })).toBe(1);
  });

  it("shows the exact 30-day bill total using Malaysian dates, including month-end occurrences", async () => {
    const recurring = await finance.createBill(alice, bill(expense, "2026-01-31"));
    const overdue = await finance.createBill(alice, { ...bill(expense, "2025-02-01", "0.10"), name: "Overdue", cadence: "YEARLY" });
    await finance.createBill(alice, { ...bill(expense, "2026-03-02", "50"), name: "Boundary" });
    await finance.createBill(alice, { ...bill(expense, "2026-02-01", "100"), active: "no" });
    await signIn(bob);
    await finance.createBill(bob, bill(foreignCategory, "2026-02-01", "400"));
    await signIn(alice);
    const result = await finance.getUpcomingBills(alice, new Date("2026-01-30T16:05:00Z"));
    expect(result).toMatchObject({ total: "25.10", overdue: 1, occurrences: [
      { id: recurring.id, dueOn: "2026-01-31", canPay: true },
      { id: overdue.id, dueOn: "2026-02-01", canPay: false },
      { id: recurring.id, dueOn: "2026-02-28", canPay: false },
    ] });
    expect((await finance.getDashboard(alice, "2026-02")).expense).toBe("0.00");
  });

  it("claims each confirmed bill payment once and preserves the preferred day after February", async () => {
    const { id } = await finance.createBill(alice, bill(expense, "2026-01-31"));
    const payment = { amount: "13.20", description: "Actual payment", occurredOn: "2026-02-01" };
    await expect(finance.recordBillPayment(alice, id, "0", { ...payment, amount: "-2" })).rejects.toThrow();
    expect(await finance.getBill(alice, id)).toMatchObject({ version: 0, nextDueOn: "2026-01-31" });
    const attempts = await Promise.allSettled(Array.from({ length: 2 }, () => finance.recordBillPayment(alice, id, "0", payment)));
    expect(attempts.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(attempts.find(({ status }) => status === "rejected")).toMatchObject({ reason: { code: "BILL_CHANGED" } });
    expect((await finance.listTransactions(alice)).rows).toMatchObject([{ amount: "13.20", occurredOn: "2026-02-01", type: "EXPENSE", source: "WEB" }]);
    expect(await finance.getBill(alice, id)).toMatchObject({ version: 1, nextDueOn: "2026-02-28", amount: "12.50" });
    await expect(finance.updateBill(alice, id, "0", bill(expense, "2026-01-31"))).rejects.toMatchObject({ code: "BILL_CHANGED" });
    await finance.updateBill(alice, id, "1", { ...bill(expense, "2026-02-28"), name: "Renamed bill" });
    await finance.recordBillPayment(alice, id, "2", { ...payment, occurredOn: "2026-02-28" });
    expect(await finance.getBill(alice, id)).toMatchObject({ nextDueOn: "2026-03-31", version: 3 });
    await finance.deleteBill(alice, id, "3");
    expect((await finance.listTransactions(alice)).total).toBe(2);
  });

  it("rejects future actual payments and rescheduling a tracked expense into the future", async () => {
    const today = todayInMalaysia();
    const { id } = await finance.createBill(alice, bill(expense, today, "500"));
    const payment = { amount: "500", description: "Payment", occurredOn: "2100-12-31" };
    await expect(finance.recordBillPayment(alice, id, "0", payment)).rejects.toThrow(/Tarikh bayaran/);
    expect(await finance.getBill(alice, id)).toMatchObject({ version: 0, nextDueOn: today });
    expect(await db.prisma.transaction.count()).toBe(0);
    await finance.recordBillPayment(alice, id, "0", { ...payment, occurredOn: today });
    const [row] = (await finance.listTransactions(alice)).rows;
    await expect(finance.updateTransaction(alice, row.id, row.updatedAt, transaction(expense, "500", payment.occurredOn))).rejects.toThrow(/Tarikh bayaran/);
    expect(await finance.getTransaction(alice, row.id)).toMatchObject({ occurredOn: today, isBillPayment: true });
  });

  it("scopes bill access and enforces the expense category and read-only boundary", async () => {
    const { id } = await finance.createBill(alice, bill(expense, "2026-11-18"));
    for (const categoryId of [income, foreignCategory]) {
      await expect(finance.createBill(alice, bill(categoryId, "2026-11-18"))).rejects.toMatchObject({ code: "CATEGORY_MISMATCH" });
    }
    await expect(db.prisma.recurringBill.update({ where: { id }, data: { categoryId: foreignCategory } })).rejects.toMatchObject({ code: "P2003" });
    await expect(finance.deleteCategory(alice, expense)).rejects.toMatchObject({ code: "P2003" });
    await signIn(bob);
    expect(await finance.getBill(bob, id)).toBeNull();
    await expect(finance.listBills(alice)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(finance.deleteBill(bob, id, "0")).rejects.toMatchObject({ code: "BILL_CHANGED" });
    await expect(finance.recordBillPayment(bob, id, "0", { amount: "12.50", description: "Payment", occurredOn: "2026-11-18" })).rejects.toMatchObject({ code: "BILL_CHANGED" });
    await signIn(alice);
    await db.prisma.user.update({ where: { id: alice }, data: { isDemo: true } });
    await expect(finance.deleteBill(alice, id, "0")).rejects.toMatchObject({ code: "DEMO_READ_ONLY" });
    expect(await db.prisma.transaction.count()).toBe(0);
  });

  it("creates, reads, updates and deletes a category and transaction with string money", async () => {
    const category = await finance.createCategory(alice, { name: "Synthetic category", transactionType: "EXPENSE" });
    await finance.updateCategory(alice, category.id, { name: "Renamed", transactionType: "EXPENSE" });
    expect(await finance.listCategories(alice)).toContainEqual({ id: category.id, icon:null, colour:null, name: "Renamed", transactionType: "EXPENSE" });
    expect(await finance.listEntryCategories(alice)).toContainEqual({ id: category.id, icon:null, colour:null, name: "Renamed", transactionType: "EXPENSE", frequency: 0 });
    const row = await finance.createTransaction(alice, transaction(category.id, "12 ringgit 50 sen"));
    expect(row).toMatchObject({ amount: "12.50", source: "WEB", occurredOn: "2026-11-01" });
    await finance.updateTransaction(alice, row.id, row.updatedAt, { ...transaction(category.id, "RM0.30", "2026-10-31"), description: "Changed" });
    expect(await finance.getTransaction(alice, row.id)).toMatchObject({ amount: "0.30", description: "Changed", occurredOn: "2026-10-31" });
    await expect(finance.deleteCategory(alice, category.id)).rejects.toMatchObject({ code: "P2003" });
    await expect(finance.updateCategory(alice, category.id, { name: "Renamed", transactionType: "INCOME" })).rejects.toMatchObject({ code: "P2003" });
    await finance.deleteTransaction(alice, row.id, (await finance.getTransaction(alice, row.id)).updatedAt);
    await expect(finance.getTransaction(alice, row.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await finance.deleteCategory(alice, category.id);
  });

  it("refuses edits and deletion from a stale transaction form", async () => {
    const row = await finance.createTransaction(alice, transaction(expense, "12"));
    await finance.updateTransaction(alice, row.id, row.updatedAt, transaction(expense, "42"));
    const stale = { ...transaction(expense, "12"), description: "Description only" };
    await expect(finance.updateTransaction(alice, row.id, row.updatedAt, stale)).rejects.toMatchObject({ code: "TRANSACTION_CHANGED" });
    await expect(finance.deleteTransaction(alice, row.id, row.updatedAt)).rejects.toMatchObject({ code: "TRANSACTION_CHANGED" });
    expect(await finance.getTransaction(alice, row.id)).toMatchObject({ amount: "42.00", description: row.description });
  });

  it("rejects category/type mismatches and cross-user category references for create and edit", async () => {
    const row = await finance.createTransaction(alice, transaction(expense));
    for (const category of [income, foreignCategory]) {
      await expect(finance.createTransaction(alice, transaction(category))).rejects.toMatchObject({ code: "CATEGORY_MISMATCH" });
      await expect(finance.updateTransaction(alice, row.id, row.updatedAt, transaction(category))).rejects.toMatchObject({ code: "CATEGORY_MISMATCH" });
      await expect(finance.createBudget(alice, { categoryId: category, period: "2026-11", limitAmount: "100", warningAt: 80 })).rejects.toMatchObject({ code: "CATEGORY_MISMATCH" });
    }
    expect((await finance.getTransaction(alice, row.id)).categoryId).toBe(expense);
    expect(await db.prisma.transaction.count()).toBe(1);
  });

  it("scopes all reads and refuses cross-user targets and userId impersonation", async () => {
    await signIn(bob);
    const row = await finance.createTransaction(bob, transaction(foreignCategory));
    const budget = await finance.createBudget(bob, { categoryId: foreignCategory, period: "2026-11", limitAmount: "100", warningAt: 80 });
    await signIn(alice);
    expect((await finance.listTransactions(alice)).rows).toEqual([]);
    await expect(finance.listTransactions(undefined as unknown as string)).rejects.toThrow();
    expect(await finance.listBudgets(alice, "2026-11")).toEqual([]);
    expect((await finance.getDashboard(alice, "2026-11")).expense).toBe("0.00");
    await expect(finance.getTransaction(alice, row.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(finance.updateTransaction(alice, row.id, row.updatedAt, transaction(expense))).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(finance.deleteTransaction(alice, row.id, row.updatedAt)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(finance.updateCategory(alice, foreignCategory, { name: "Stolen", transactionType: "EXPENSE" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(finance.deleteCategory(alice, foreignCategory)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(finance.updateBudget(alice, budget.id, budget.version, { categoryId: expense, period: "2026-11", limitAmount: "1", warningAt: 80 })).rejects.toMatchObject({ code: "BUDGET_CHANGED" });
    await expect(finance.deleteBudget(alice, budget.id, budget.version)).rejects.toMatchObject({ code: "BUDGET_CHANGED" });
    const entries = [
      () => finance.listCategories(bob), () => finance.createCategory(bob, {}), () => finance.updateCategory(bob, foreignCategory, {}), () => finance.deleteCategory(bob, foreignCategory),
      () => finance.listTransactions(bob), () => finance.getTransaction(bob, row.id), () => finance.createTransaction(bob, {}), () => finance.updateTransaction(bob, row.id, row.updatedAt, {}), () => finance.deleteTransaction(bob, row.id, row.updatedAt),
      () => finance.listBudgets(bob, "2026-11"), () => finance.createBudget(bob, {}), () => finance.updateBudget(bob, budget.id, budget.version, {}), () => finance.deleteBudget(bob, budget.id, budget.version), () => finance.getDashboard(bob, "2026-11"),
      () => finance.getBudgetPlan(bob, "2026-11"), () => finance.copyBudgets(bob, {}),
    ];
    for (const entry of entries) await expect(entry()).rejects.toMatchObject({ code: "FORBIDDEN" });
    context.requestHeaders = new Headers();
    for (const entry of entries) await expect(entry()).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    expect((await db.prisma.transaction.findUniqueOrThrow({ where: { id: row.id } })).amount.toFixed(2)).toBe("12.50");
  });

  it("denies revoked sessions and demo writes", async () => {
    await db.prisma.user.update({ where: { id: alice }, data: { isDemo: true } });
    await expect(finance.createTransaction(alice, transaction(expense))).rejects.toMatchObject({ code: "DEMO_READ_ONLY" });
    await expect(finance.copyBudgets(alice, {})).rejects.toMatchObject({ code: "DEMO_READ_ONLY" });
    await db.prisma.session.deleteMany({ where: { userId: alice } });
    await expect(finance.listTransactions(alice)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });

  it("filters inclusive dates, type, category and text with stable bounded pagination", async () => {
    for (const [amount, date] of [["1", "2026-10-31"], ["2", "2026-11-01"], ["3", "2026-11-01"], ["4", "2026-12-01"]]) await finance.createTransaction(alice, transaction(expense, amount, date));
    await finance.createTransaction(alice, transaction(income, "10", "2026-11-01", "INCOME"));
    const filters = { from: "2026-11-01", to: "2026-11-30", type: "EXPENSE", categoryId: expense, search: "SYNTHETIC", pageSize: 1 };
    const first = await finance.listTransactions(alice, filters);
    const second = await finance.listTransactions(alice, { ...filters, page: 2 });
    expect(first.total).toBe(2);
    for (const page of [first, second]) {
      expect(page).toMatchObject({ total: 2, expense: "5.00", income: "0.00", net: "-5.00" });
    }
    expect(first.rows).toHaveLength(1);
    expect(second.rows[0].id).not.toBe(first.rows[0].id);
    await expect(finance.listTransactions(alice, { pageSize: 51 })).rejects.toThrow();
  });

  it("totals only matching personal records, treating LIKE characters literally", async () => {
    const special = { ...transaction(expense, "0.20"), description: "Synthetic 10%_case\\end" };
    await finance.createTransaction(alice, special);
    await finance.createTransaction(alice, transaction(expense, "0.10"));
    await finance.createTransaction(alice, transaction(income, "2", "2026-11-01", "INCOME"));
    await signIn(bob);
    await finance.createTransaction(bob, { ...special, categoryId: foreignCategory, amount: "500" });
    await signIn(alice);
    for (const search of ["%", "_", "\\", "%_CASE\\"]) {
      expect(await finance.listTransactions(alice, { search })).toMatchObject({ total: 1, expense: "0.20", net: "-0.20" });
    }
    expect(await finance.listTransactions(alice, { pageSize: 1 })).toMatchObject({
      total: 3, expense: "0.30", income: "2.00", net: "1.70",
    });
    expect(await finance.listTransactions(alice, { search: "none" })).toMatchObject({
      total: 0, income: "0.00", expense: "0.00", net: "0.00",
    });
    expect((await finance.getDashboard(alice, "2026-11")).spendingDays)
      .toEqual([{ date: "2026-11-01", amount: "0.30", count: 2 }]);
  });

  it("computes exact monthly aggregates, breakdown, six-month trend and empty months", async () => {
    await finance.createTransaction(alice, transaction(expense, "0.10"));
    await finance.createTransaction(alice, transaction(expense, "0.20", "2026-11-30"));
    await finance.createTransaction(alice, transaction(income, "1000", "2026-11-01", "INCOME"));
    await finance.createTransaction(alice, transaction(expense, "200", "2026-10-31"));
    await finance.createTransaction(alice, transaction(expense, "300", "2026-12-01"));
    const result = await finance.getDashboard(alice, "2026-11");
    expect(result).toMatchObject({ recordCount: 3, income: "1000.00", expense: "0.30", net: "999.70" });
    expect(result.categories).toEqual(await finance.listEntryCategories(alice));
    expect(result.categories.find(category => category.id === expense)?.frequency).toBe(4);
    expect(result.categories.map((category) => category.id)).not.toContain(foreignCategory);
    expect(result.breakdown[0].amount).toBe("0.30");
    expect(result.spendingDays).toEqual([
      { date: "2026-11-01", amount: "0.10", count: 1 },
      { date: "2026-11-30", amount: "0.20", count: 1 },
    ]);
    expect(result.trend).toHaveLength(6);
    expect(result.trend.at(-1)).toEqual({ month: "2026-11", income: "1000.00", expense: "0.30" });
    expect(result.trend.at(-2)?.expense).toBe("200.00");
    expect((await finance.getDashboard(alice, "2026-09"))).toMatchObject({ income: "0.00", expense: "0.00", net: "0.00", recent: [], breakdown: [] });
    expect(result.recent).toHaveLength(3);
  });

  it.each([["2026-12", "2026-12-31", "2027-01-01"], ["2024-02", "2024-02-29", "2024-03-01"]])("keeps date boundaries correct for %s", async (month, inside, outside) => {
    await finance.createTransaction(alice, transaction(expense, "1.25", inside));
    await finance.createTransaction(alice, transaction(expense, "10", outside));
    expect((await finance.getDashboard(alice, month)).expense).toBe("1.25");
  });

  it("maintains monthly budget uniqueness, thresholds and progress after edits/deletes", async () => {
    const input = { categoryId: expense, period: "2026-11", limitAmount: "100", warningAt: 80 };
    const budget = await finance.createBudget(alice, input);
    await expect(finance.createBudget(alice, input)).rejects.toMatchObject({ code: "P2002" });
    const expenseRow = await finance.createTransaction(alice, transaction(expense, "80"));
    expect((await finance.listBudgets(alice, "2026-11"))[0]).toMatchObject({ spent: "80.00", remaining: "20.00", status: "WARNING" });
    expect(await finance.listBudgets(alice, "2026-12")).toEqual([]);
    await finance.updateBudget(alice, budget.id, budget.version, { ...input, limitAmount: "50", warningAt: 60 });
    const [updated] = await finance.listBudgets(alice, "2026-11");
    expect(updated).toMatchObject({ remaining: "-30.00", status: "EXCEEDED", percent: "160.0" });
    expect(updated.version).not.toBe(budget.version);
    await expect(finance.deleteCategory(alice, expense)).rejects.toMatchObject({ code: "P2003" });
    await finance.deleteTransaction(alice, expenseRow.id, expenseRow.updatedAt);
    expect((await finance.listBudgets(alice, "2026-11"))[0]).toMatchObject({ spent: "0.00", remaining: "50.00", status: "OK" });
    await finance.deleteBudget(alice, budget.id, updated.version);
    expect(await finance.listBudgets(alice, "2026-11")).toEqual([]);
  });

  it("refuses stale or missing revisions on edits and deletes, including moves across months", async () => {
    const input = { categoryId: expense, period: "2026-11", limitAmount: "100", warningAt: 80 };
    const { id, version } = await finance.createBudget(alice, input);
    await finance.updateBudget(alice, id, version, { ...input, period: "2026-12", limitAmount: "75" });
    for (const stale of [version, null, "invalid"]) {
      await expect(finance.updateBudget(alice, id, stale, input)).rejects.toThrow();
      await expect(finance.deleteBudget(alice, id, stale)).rejects.toThrow();
    }
    expect(await finance.listBudgets(alice, "2026-11")).toHaveLength(0);
    expect(await finance.listBudgets(alice, "2026-12")).toMatchObject([{ id, limitAmount: "75.00" }]);
  });

  it("reconciles spending inside and outside budgets without counting income, scheduled bills or other owners", async () => {
    const other = await finance.createCategory(alice, { name: "Synthetic travel", transactionType: "EXPENSE" });
    await finance.createTransaction(alice, transaction(other.id, "22.01", "2024-02-29"));
    await finance.createTransaction(alice, transaction(expense, "0.10", "2024-02-01"));
    await finance.createTransaction(alice, transaction(expense, "0.20", "2024-02-29"));
    await finance.createTransaction(alice, transaction(income, "42", "2024-02-01", "INCOME"));
    await finance.createTransaction(alice, transaction(expense, "12", "2024-03-01"));
    await finance.createBill(alice, bill(expense, "2024-02-12"));
    await signIn(bob);
    await finance.createTransaction(bob, transaction(foreignCategory, "200", "2024-02-15"));
    await signIn(alice);
    const period = "2024-02";
    expect((await finance.getBudgetPlan(alice, period)).summary).toMatchObject({ outside: "22.31", percent: null });
    await finance.createBudget(alice, { categoryId: expense, period, limitAmount: "0.25", warningAt: 90 });
    const plan = await finance.getBudgetPlan(alice, period);
    expect(plan.summary).toEqual({ spent: "0.30", limit: "0.25", remaining: "-0.05", percent: "120.0", outside: "22.01", warnings: 1 });
    expect(plan.unbudgeted).toEqual([{ categoryId: other.id, name: "Synthetic travel", amount: "22.01" }]);
    await finance.createBudget(alice, { categoryId: other.id, period, limitAmount: "100", warningAt: 80 });
    const covered = await finance.getBudgetPlan(alice, period);
    expect(covered.summary).toMatchObject({ spent: "22.31", limit: "100.25", remaining: "77.94", outside: "0.00", warnings: 1 });
    expect(covered.unbudgeted).toEqual([]);
    expect(covered.budgets[0].categoryId).toBe(expense);
    expect((await finance.getBudgetPlan(alice, "2000-01")).available).toEqual([]);
  });

  it("copies only selected December limits into January through the action, keeping existing limits and recalculating spending", async () => {
    const other = await finance.createCategory(alice, { name: "Other", transactionType: "EXPENSE" });
    const third = await finance.createCategory(alice, { name: "Third", transactionType: "EXPENSE" });
    const previous = { period: "2026-12", limitAmount: "123.45", warningAt: 61 };
    for (const categoryId of [expense, other.id, third.id]) await finance.createBudget(alice, { ...previous, categoryId });
    const period = "2027-01";
    await finance.createBudget(alice, { categoryId: other.id, period, limitAmount: "20", warningAt: 80 });
    await finance.createTransaction(alice, transaction(expense, "30", "2026-12-31"));
    await finance.createTransaction(alice, transaction(expense, "80.01", "2027-01-01"));
    const { available } = await finance.getBudgetPlan(alice, period);
    expect(available).toHaveLength(2);
    expect(available.some((row) => row.categoryId === other.id)).toBe(false);
    const form = new FormData();
    form.set("operation", "copyBudgets");
    form.set("period", period);
    form.set("selection", available.find((row) => row.categoryId === expense)!.selection);
    form.set("userId", bob);
    form.set("limitAmount", "1000");
    expect(await mutateFinance({ ok: false, message: "" }, form)).toMatchObject({ ok: true, message: expect.stringContaining("1 bajet disalin") });
    const after = await finance.getBudgetPlan(alice, period);
    expect(after.available).toMatchObject([{ categoryId: third.id }]);
    expect(after.budgets).toMatchObject([
      { categoryId: expense, limitAmount: "123.45", warningAt: 61, spent: "80.01", status: "WARNING" },
      { categoryId: other.id, limitAmount: "20.00", warningAt: 80, spent: "0.00" },
    ]);
    expect((await finance.getBudgetPlan(alice, previous.period)).summary.spent).toBe("30.00");
    expect(await mutateFinance({ ok: false, message: "" }, form)).toMatchObject({ ok: false, message: expect.stringContaining("Muat semula") });
    expect(await db.prisma.transaction.count()).toBe(2);
    expect(await db.prisma.budget.count({ where: { userId: bob } })).toBe(0);
  });

  it("rejects foreign, altered, duplicate and stale previews and rolls back the entire batch on a target conflict", async () => {
    const source = { period: "2026-11", limitAmount: "22.50", warningAt: 70 };
    const period = "2026-12";
    await signIn(bob);
    await finance.createBudget(bob, { ...source, categoryId: foreignCategory });
    const [foreign] = (await finance.getBudgetPlan(bob, period)).available;
    await signIn(alice);
    const other = await finance.createCategory(alice, { name: "Travel", transactionType: "EXPENSE" });
    const original = await finance.createBudget(alice, { ...source, categoryId: expense });
    await finance.createBudget(alice, { ...source, categoryId: other.id });
    const selections = (await finance.getBudgetPlan(alice, period)).available.map((row) => row.selection);
    expect(selections).toHaveLength(2);
    const copy = (rows: string[]) => finance.copyBudgets(alice, { period, selections: rows });
    for (const rows of [[], [selections[0], selections[0]], [selections[0], foreign.selection], [selections[0] + "x"]]) {
      await expect(copy(rows)).rejects.toThrow();
    }
    await finance.updateBudget(alice, original.id, original.version, { ...source, categoryId: expense, warningAt: 75 });
    await expect(copy(selections)).rejects.toMatchObject({ code: "BUDGET_CHANGED" });
    const current = (await finance.getBudgetPlan(alice, period)).available.map((row) => row.selection);
    await finance.updateCategory(alice, other.id, { name: "Renamed", transactionType: "EXPENSE" });
    await expect(copy(current)).rejects.toMatchObject({ code: "BUDGET_CHANGED" });
    const reviewed = (await finance.getBudgetPlan(alice, period)).available.map((row) => row.selection);
    expect(await finance.listBudgets(alice, period)).toHaveLength(0);
    const conflict = await finance.createBudget(alice, { ...source, period, categoryId: other.id, limitAmount: "10" });
    await expect(copy(reviewed)).rejects.toMatchObject({ code: "BUDGET_CHANGED" });
    expect(await finance.listBudgets(alice, period)).toMatchObject([{ id: conflict.id, limitAmount: "10.00" }]);
    await finance.deleteBudget(alice, conflict.id, conflict.version);
    const attempts = await Promise.allSettled([copy(reviewed), copy(reviewed)]);
    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toEqual([{ status: "fulfilled", value: 2 }]);
    expect(await finance.listBudgets(alice, period)).toHaveLength(2);
  });

  it("keeps real session checks working after repeated constraint-error connection replacements", async () => {
    const input = { categoryId: expense, period: "2026-11", limitAmount: "100", warningAt: 80 };
    await finance.createBudget(alice, input);
    // pg discards a pooled connection after a SQL error. The replacement must
    // authenticate against the persisted session while its old socket drains.
    for (let attempt = 0; attempt < 20; attempt++) {
      await expect(finance.createBudget(alice, input)).rejects.toMatchObject({ code: "P2002" });
      expect(await finance.listBudgets(alice, "2026-11")).toMatchObject([{ limitAmount: "100.00" }]);
      await expect(finance.listBudgets(bob, "2026-11")).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(await db.prisma.budget.count({ where: { userId: alice } })).toBe(1);
    await db.prisma.session.deleteMany({ where: { userId: alice } });
    await expect(finance.listBudgets(alice, "2026-11")).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });

  it("actions derive identity from the session, validate input and return safe failures", async () => {
    const form = new FormData();
    Object.entries({ operation: "createTransaction", ...transaction(expense), userId: bob, source: "TELEGRAM" }).forEach(([key, value]) => form.set(key, value));
    expect(await mutateFinance({ message: "", ok: false }, form)).toMatchObject({ ok: true });
    const saved = await db.prisma.transaction.findFirstOrThrow();
    expect(saved.userId).toBe(alice);
    expect(saved.source).toBe("WEB");
    form.set("amount", "1.234");
    expect(await mutateFinance({ message: "", ok: false }, form)).toMatchObject({ ok: false });
    context.requestHeaders = new Headers();
    expect(await mutateFinance({ message: "", ok: false }, form)).toMatchObject({ ok: false });
    expect(await db.prisma.transaction.count()).toBe(1);
  });
});

describe("finance workflow regressions", () => {
  const day = "2024-03-14",
    month = "2024-03",
    now = new Date(day + "T00:00:00Z");
  const dash = async () => (await finance.getDashboard(alice, month, now)).integrated!;
  const draft = (salary = "", amount = "300", billId?: string) => ({
    integrated: true,
    salary,
    groups: [
      looseItems([
        {
          id: crypto.randomUUID(),
          name: "Rent",
          amount,
          paid: false,
          ...(billId ? { link: { kind: "bill" as const, id: billId } } : {}),
        },
      ]),
    ],
  });
  const blank = async (label = month) =>
    projectMonth({ integrated: true, salary: "", groups: [] }, (await getMonthlyPlan(alice, label)).activity);
  const saveDraft = async (salary = "3000", amount = "300", billId?: string) =>
    saveMonthlyPlan(alice, { month, revision: null, draft: draft(salary, amount, billId) });
  const initWallet = async () => {
    await changeWallet(alice, plan("toggle", { version: "0", enabled: "on" }));
    await changeWallet(
      alice,
      plan("create", { version: "1", name: "Bank A", kind: "BANK", basis: "current", opening: "3000" }),
    );
    return { walletId: (await getWalletOptions(alice)).choices[0].id, walletVersion: "2" };
  };
  it("opening plus salary and external deposit", async () => {
    const wallet = await initWallet();
    await finance.createTransaction(alice, {
      ...transaction(income, "3000", todayInMalaysia(), "INCOME"),
      inOpening: true,
      ...wallet,
    });
    expect((await getWalletBook(alice)).total).toBe("3000.00");
    await savePlanning(alice, plan("addGoal", { ...wallet, name: "Test fund", target: "1200" }));
    const goal = (await getGoals(alice)).rows[0];
    await savePlanning(
      alice,
      plan("deposit", {
        id: goal.id,
        version: "0",
        amount: "500",
        savingFrom: wallet.walletId,
        savingVersion: "2",
        savingTo: "external",
      }),
    );
    expect((await getGoals(alice)).saved).toBe("500.00");
    expect((await getWalletBook(alice)).total).toBe("2500.00");
    expect((await finance.listTransactions(alice)).expense).toBe("0.00");
    const { id } = await db.prisma.savingEntry.findFirstOrThrow({ where: { userId: alice } });
    await savePlanning(alice, plan("reverseSaving", { id }));
    expect((await getWalletBook(alice)).total).toBe("3000.00");
    expect((await getGoals(alice)).saved).toBe("0.00");
  });
  it("deleted transactions and budget with and without salary defaults", async () => {
    expect((await blank()).projected).toBe("0.00");
    await savePlanning(alice, plan("salary", { salary: "3000", payday: "1" }));
    const tx = await finance.createTransaction(alice, transaction(income, "3000", day, "INCOME"));
    await saveDraft("");
    await finance.deleteTransaction(alice, tx.id, tx.updatedAt);
    await removeMonthlyPlan(alice, { month, revision: (await getMonthlyPlan(alice, month)).revision });
    expect((await finance.listTransactions(alice)).total).toBe(0);
    expect((await getMonthlyPlan(alice, month)).draft).toBeNull();
    expect(await blank()).toMatchObject({ projected: "0.00", safe: "0.00" });
    await savePlanning(alice, plan("deleteSalary", { version: "0" }));
    expect((await blank()).projected).toBe("0.00");
  });
  it("goal history after deletion in an otherwise empty budget", async () => {
    await savePlanning(alice, plan("addGoal", { name: "Test fund", target: "1200" }));
    const goal = (await getGoals(alice)).rows[0];
    await savePlanning(alice, plan("deposit", { id: goal.id, version: "0", amount: "500" }));
    await savePlanning(alice, plan("deleteGoal", { id: goal.id, version: "1" }));
    expect((await getGoals(alice)).rows.length).toBe(0);
    expect(await blank(todayInMalaysia().slice(0, 7))).toMatchObject({ deposits: "500.00", projected: "-500.00" });
  });
  it("same funded daily amount with salary still unreceived", async () => {
    await saveDraft();
    const report = await dash();
    expect(report).toMatchObject({ safe: "0.00", projected: "2700.00", days: 18, daily: "0.00" });
    expect(dailyAmount(new Decimal(report.safe), report.days)).toBe("0.00");
    expect(monthlyMessage(report)).not.toContain("150.00");
  });
  it("future salary does not count towards safe cash today", async () => {
    await saveDraft();
    await finance.createTransaction(alice, transaction(income, "3000", "2024-03-29", "INCOME"));
    expect(await dash()).toMatchObject({ safe: "0.00", income: "0.00" });
  });
  it("the projected balance reserves the full bill before and after a partial payment", async () => {
    const b = await finance.createBill(alice, bill(expense, day, "240"));
    await saveDraft("3000", "100", b.id);
    await finance.createTransaction(alice, transaction(income, "3000", day, "INCOME"));
    expect(await dash()).toMatchObject({ safe: "2760.00", unpaid: "240.00", upcomingExcess: "140.00" });
    await finance.recordBillPayment(alice, b.id, "0", {
      amount: "20",
      description: "Test",
      occurredOn: day,
      settlement: "partial",
    });
    expect(await dash()).toMatchObject({ safe: "2760.00", unpaid: "220.00", upcomingExcess: "140.00" });
  });
  it("one-off bill amount can differ without changing the next bill", async () => {
    const b = await finance.createBill(alice, bill(expense, day, "180"));
    await finance.recordBillPayment(alice, b.id, "0", {
      amount: "93",
      description: "Test",
      occurredOn: day,
      settlement: "other",
    });
    expect(await finance.getBill(alice, b.id)).toMatchObject({ nextDueOn: "2024-04-14", amount: "180.00" });
    expect((await finance.listTransactions(alice)).expense).toBe("93.00");
  });
  it("21 rows paginate as 20 and 1, deleting last row leaves the ledger page empty", async () => {
    for (let n = 0; n < 21; n++)
      await finance.createTransaction(alice, { ...transaction(expense, "1", day), description: "Test " + n });
    const p1 = await finance.listTransactions(alice),
      p2 = await finance.listTransactions(alice, { page: 2 });
    expect(p1.rows.length).toBe(20);
    expect(p2.rows.length).toBe(1);
    expect(p2.expense).toBe("21.00");
    const last = p2.rows[0];
    await finance.deleteTransaction(alice, last.id, last.updatedAt);
    expect(await finance.listTransactions(alice, { page: 2 })).toMatchObject({ total: 20, rows: [], page: 2 });
  });
  it("two monthly due dates in one long cycle keep the row open after the first receipt", async () => {
    const b = await finance.createBill(alice, bill(expense, "2024-03-02", "100"));
    const long = { ...draft("1000", "200", b.id), cycle: { start: "2024-03-01", end: "2024-04-04" } };
    await saveMonthlyPlan(alice, { month, revision: null, draft: long });
    await finance.createTransaction(alice, transaction(income, "1000", "2024-03-01", "INCOME"));
    await finance.recordBillPayment(alice, b.id, "0", { amount: "100", description: "Test", occurredOn: "2024-03-02" });
    expect(await finance.getBill(alice, b.id)).toMatchObject({ nextDueOn: "2024-04-02", outstanding: "100.00" });
    const view = await getMonthlyPlan(alice, month);
    expect(view.projection).toMatchObject({ paid: "100.00", unpaid: "100.00", released: "0.00", safe: "800.00" });
    await postMonthlyPayment(alice, {
      month,
      revision: view.revision,
      itemId: long.groups[0].items[0].id,
      operation: "source",
      sourceVersion: 1,
      amount: "100",
      occurredOn: "2024-04-02",
    });
    expect((await getMonthlyPlan(alice, month)).projection).toMatchObject({ paid: "200.00", unpaid: "0.00" });
  });
  it("a bill with no link limits everyday spending", async () => {
    await finance.createBill(alice, bill(expense, day, "240"));
    await saveDraft();
    await finance.createTransaction(alice, transaction(income, "3000", day, "INCOME"));
    expect(await dash()).toMatchObject({ unpaid: "300.00", safe: "2700.00", unlinked: "240.00", everyday: "2460.00" });
  });
  it("group category fills rows in display order after deducting the linked bill", async () => {
    const b = await finance.createBill(alice, bill(expense, day, "80"));
    const items = [
      ...draft("", "100").groups[0].items,
      ...draft("", "150").groups[0].items,
      ...draft("", "80", b.id).groups[0].items,
    ];
    const grouped = {
      integrated: true,
      salary: "3000",
      groups: [{ name: "Utilities", saving: false, categoryId: expense, items }],
    };
    await saveMonthlyPlan(alice, { month, revision: null, draft: grouped });
    await finance.createTransaction(alice, transaction(expense, "125", day));
    await finance.recordBillPayment(alice, b.id, "0", { amount: "80", description: "Test", occurredOn: day });
    expect((await dash()).groups[0].items.map((i) => i.actual)).toEqual(["100.00", "25.00", "80.00"]);
  });
  it("applies variable statements by due date, skips a month and ends a series", async () => {
    const b = await finance.createBill(alice, { ...bill(expense, day, "90"), variable: true });
    const change = (version: string, date: string, action: string, amount?: string) =>
      finance.changeStatement(alice, { id: b.id, version, date, action, amount });
    await change("0", "2024-04-14", "set", "128.35");
    await change("1", day, "set", "42");
    await expect(change("1", day, "skip")).rejects.toThrow();
    expect(await finance.getBill(alice, b.id)).toMatchObject({ outstanding: "42.00" });
    await finance.recordBillPayment(alice, b.id, "2", { amount: "42", description: "First", occurredOn: day });
    expect(await finance.getBill(alice, b.id)).toMatchObject({ nextDueOn: "2024-04-14", outstanding: "128.35" });
    await change("3", "2024-04-14", "skip");
    expect(await finance.getBill(alice, b.id)).toMatchObject({ nextDueOn: "2024-05-14", outstanding: "90.00" });
    await change("4", "2024-05-14", "end");
    expect(await finance.getBill(alice, b.id)).toMatchObject({ active: false });
    expect((await finance.listTransactions(alice)).total).toBe(1);
  });
  it("requires a fresh matching review and resets only the owner, restoring seeded categories", async () => {
    const wallet = await initWallet();
    await saveAlerts(alice, "hidden", "collapsed");
    expect(await accountReview(alice)).toMatchObject({ alerts: "hidden", display: "collapsed" });
    const pending = await db.prisma.pendingTelegramAction.create({
      data: {
        userId: alice,
        kind: "PROPOSAL",
        telegramUserId: "987654321",
        payload: { proposed: true },
        expiresAt: new Date(Date.now() + 120000),
      },
    });
    const first = await accountReview(alice);
    await expect(accountReview(bob)).rejects.toThrow();
    await finance.createTransaction(alice, { ...transaction(income, "1", day, "INCOME"), ...wallet });
    await savePlanning(
      alice,
      plan("newSaving", {
        label: "Fund",
        amount: "120",
        day: todayInMalaysia(),
        savingFrom: wallet.walletId,
        savingVersion: "2",
        savingId: crypto.randomUUID(),
      }),
    );
    await saveDraft();
    const reset = (token: string, confirmation = "RESET") =>
      clearAccountData(alice, { kind: "RESET", token, confirmation });
    await expect(reset(first.token)).rejects.toThrow();
    const review = await accountReview(alice);
    expect(review).toMatchObject({ fresh: true, alerts: "hidden", counts: { transactions: 1, contributions: 1 } });
    await expect(reset(review.token, "DELETE")).rejects.toThrow();
    expect((await getWalletBook(alice)).total).toBe("2880.00");
    expect(await reset(review.token)).toBe("RESET");
    expect(await db.prisma.pendingTelegramAction.findUnique({ where: { id: pending.id } })).toMatchObject({
      payload: null,
      consumedAt: expect.any(Date),
    });
    await expect(reset(review.token)).rejects.toThrow();
    await signIn(alice);
    expect(await accountReview(alice)).toMatchObject({
      alerts: "all", display: "expanded",
      counts: { transactions: 0, contributions: 0, plans: 0, categories: 10, wallets: 0 },
    });
    expect((await getWalletOptions(alice)).enabled).toBe(false);
    const { token } = await accountReview(alice);
    expect(await clearAccountData(alice, { kind: "DELETE", confirmation: "DELETE", token })).toBe("DELETE");
    expect(await db.prisma.user.findUnique({ where: { id: alice } })).toBeNull();
    await signIn(bob);
    expect(await finance.listCategories(bob)).toHaveLength(10);
  });
  it("refuses old sessions even when the typed confirmation matches", async () => {
    await db.prisma.session.updateMany({
      where: { userId: alice },
      data: { createdAt: new Date(Date.now() - 360000) },
    });
    const { fresh, token } = await accountReview(alice);
    expect(fresh).toBe(false);
    await expect(clearAccountData(alice, { kind: "DELETE", confirmation: "DELETE", token })).rejects.toThrow("STALE");
    expect(await finance.listCategories(alice)).toHaveLength(10);
  });

  it("links a previous transfer once and reverses only the savings entry", async () => {
    const { walletId } = await initWallet();
    await changeWallet(
      alice,
      plan("create", { version: "2", name: "Reserve", kind: "BANK", purpose: "savings", opening: "0" }),
    );
    const other = (await getWalletBook(alice)).rows.find((w) => w.savingsOnly)!;
    const preview = await changeWallet(
      alice,
      plan("transfer", { id: walletId, destination: other.id, amount: "100", version: "3" }),
    );
    await changeWallet(alice, plan("confirm", { review: JSON.stringify(preview), version: "3" }));
    const transferId = (await getWalletPage(alice, 1)).history[0].id;
    const id = crypto.randomUUID();
    const link = (savingId: string) =>
      savePlanning(
        alice,
        plan("newSaving", {
          savingId,
          label: "Reserve",
          amount: "100",
          day: todayInMalaysia(),
          savingFrom: "existing",
          transferId,
          savingVersion: "3",
        }),
      );
    await link(id);
    await expect(link(crypto.randomUUID())).rejects.toThrow();
    await expect(changeWallet(alice, plan("reverse", { id: transferId, version: "3" }))).rejects.toThrow();
    expect(await getWalletBook(alice)).toMatchObject({ spending: "2900.00", total: "3000.00" });
    await savePlanning(alice, plan("reverseSaving", { id }));
    expect((await getWalletPage(alice, 1)).history).toHaveLength(1);
    expect(await getWalletBook(alice)).toMatchObject({ spending: "2900.00", total: "3000.00" });
  });

  it("excludes earlier records from a snapshot and preserves report-only income through undo", async () => {
    const options = await initWallet();
    await finance.createTransaction(alice, { ...transaction(expense, "100", day), ...options });
    const row = await finance.createTransaction(alice, {
      ...transaction(income, "3000", todayInMalaysia(), "INCOME"),
      ...options,
      inOpening: true,
    });
    const removed = await finance.deleteTransaction(alice, row.id, row.updatedAt);
    await finance.undoTransactionDelete(alice, removed.token);
    expect((await getWalletBook(alice)).total).toBe("3000.00");
    expect(await finance.listTransactions(alice)).toMatchObject({ income: "3000.00", expense: "100.00" });
  });

  it("keeps selected icons and colours on rename and rejects an unknown icon", async () => {
    const fields = { name: "Cinema", transactionType: "EXPENSE", icon: "ticket", colour: "peach" };
    const { id } = await finance.createCategory(alice, fields);
    await finance.updateCategory(alice, id, { name: "Films", transactionType: "EXPENSE" });
    const row = await finance.createTransaction(alice, transaction(id));
    expect(await finance.getTransaction(alice, row.id)).toMatchObject({
      icon: "ticket",
      colour: "peach",
      categoryName: "Films",
    });
    await expect(finance.createCategory(alice, { ...fields, name: "Other test", icon: "invalid" })).rejects.toThrow();
  });

  it("rolls back revocation and financial deletion together if reset fails at the last step", async () => {
    await finance.createTransaction(alice, transaction(expense));
    const { token } = await accountReview(alice);
    // Synthetic database only. Reject the category re-seed after clearing the owner.
    await db.prisma.$executeRaw`ALTER TABLE "Category" ADD CONSTRAINT synthetic_reseed_failure CHECK (false) NOT VALID`;
    try {
      await expect(clearAccountData(alice, { token, kind: "RESET", confirmation: "RESET" })).rejects.toThrow();
    } finally {
      await db.prisma.$executeRaw`ALTER TABLE "Category" DROP CONSTRAINT synthetic_reseed_failure`;
    }
    expect((await accountReview(alice)).counts).toMatchObject({ transactions: 1, categories: 10 });
    expect((await finance.listTransactions(alice)).expense).toBe("12.50");
  });
});
