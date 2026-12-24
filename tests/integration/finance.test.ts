import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDatabase } from "../helpers/database";
import { fixtureSessionCookie } from "../helpers/session-cookie";
import { createAuth, type DuitFlowAuth } from "../../src/lib/auth/create-auth";
import type { PrismaClient } from "../../src/generated/prisma/client";

const context = vi.hoisted(() => ({ requestHeaders: new Headers(), auth: undefined as DuitFlowAuth | undefined, database: undefined as PrismaClient | undefined }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => context.requestHeaders, cookies: async () => new Map() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getAuth: () => context.auth }));
vi.mock("@/lib/db", () => ({ getDatabase: () => context.database }));

import * as finance from "../../src/lib/finance/dal";
import { todayInMalaysia } from "../../src/lib/finance/dates";
import { runTelegramNotifications } from "../../src/lib/telegram/notifications";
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

describe("finance CRUD through real sessions and Prisma", () => {
  it("fills a single scoped draft without writing, guessing a category or accepting multiple prices", async () => {
    const draft = await draftTransaction("Makan nasi ayam RM12 tadi");
    expect(draft.draft).toMatchObject({ type: "EXPENSE", amount: "12.00", categoryId: alice + ":default:food",
      occurredOn: todayInMalaysia(), description: "Makan nasi ayam" });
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
    expect(summary.reachedGoal).toBe(true);
    expect(summary.categories.find(c => c.id === expense)?.frequency).toBe(4);
    expect(JSON.stringify(summary)).not.toContain("Test fund");
    expect((await finance.getDashboard(alice, "2026-11", new Date("2027-01-01"))).change).toMatchObject({ increased: false, percent: "44.4" });
    expect((await finance.getDashboard(alice, "2026-10", date)).change).toBeNull();
  });

  it("shows the exact 30-day bill total using Malaysian dates, including month-end occurrences", async () => {
    const recurring = await finance.createBill(alice, bill(expense, "2026-01-31"));
    const overdue = await finance.createBill(alice, { ...bill(expense, "2025-02-01", "0.10"), cadence: "YEARLY" });
    await finance.createBill(alice, bill(expense, "2026-03-02", "50"));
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
    expect(await finance.listCategories(alice)).toContainEqual({ id: category.id, name: "Renamed", transactionType: "EXPENSE" });
    expect(await finance.listEntryCategories(alice)).toContainEqual({ id: category.id, name: "Renamed", transactionType: "EXPENSE", frequency: 0 });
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
