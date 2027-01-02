import "server-only";
import { literalMatch } from "./duplicates";
import { cache } from "react";
import { requireUser, AccessError } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db";
import type { Prisma, Transaction } from "@/generated/prisma/client";
import {
  billPaymentSchema, billSchema, billVersionSchema, budgetCopySchema, budgetSchema, budgetVersionSchema,
  dateSchema, moneySchema, categorySchema, filterSchema, idSchema, monthSchema, paymentDateSchema, webTransactionSchema,
} from "./validation";
import { matchedMonthRanges, monthRange, parseDate, shiftMonth, todayInMalaysia } from "./dates";
import { readDashboardPlanning } from "./insights";
import { calendarDeposits, readDashboardMonth, readIntegrated, type IntegratedReport } from "./monthly-read";
import { activeBudgetMonth } from "./budget-cycles";
import { isoDay } from "./budget-period";
import { writeMonthlyLimit } from "./monthly-limits";
import { budgetPercent, budgetProgress, Decimal } from "./money";
import { billAfterPayment, billDueDate, billForecastWindow, billsDueBetween } from "./bill-schedule";
import { amountsDue, activeBillNameTaken, lockLedgerRecord, nextLedgerTimestamp, restoreBillPayment, saveBillPayment } from "./bill-payments";
import { z } from "zod";
import { lockWalletOwner, selectWallet, walletFields } from "./wallet-core";

const transactionSchema = webTransactionSchema.extend({...walletFields,inOpening:z.boolean().optional()});

export class FinanceError extends Error {
  constructor(public readonly code: "NOT_FOUND" | "CATEGORY_MISMATCH" | "DEMO_READ_ONLY" | "BILL_CHANGED" | "BILL_NAME_IN_USE" | "TRANSACTION_CHANGED" | "BUDGET_CHANGED" | "UNDO_EXPIRED") { super(code); }
}

export async function authorize(userId: string, write = false) {
  await requireUser(userId);
  idSchema.parse(userId);
  if (write) {
    const user = await getDatabase().user.findUnique({ where: { id: userId }, select: { isDemo: true } });
    if (!user) throw new AccessError("UNAUTHENTICATED");
    if (user.isDemo) throw new FinanceError("DEMO_READ_ONLY");
  }
}

async function checkCategory(db: Prisma.TransactionClient, userId: string, id: string, type: "INCOME" | "EXPENSE") {
  const category = await db.category.findFirst({ where: { id, userId, transactionType: type }, select: { id: true } });
  if (!category) throw new FinanceError("CATEGORY_MISMATCH");
}

function found(count: number) { if (count !== 1) throw new FinanceError("NOT_FOUND"); }

export async function listCategories(userId: string) {
  await authorize(userId);
  return getDatabase().category.findMany({ where: { userId }, select: { id: true, name: true, transactionType: true, icon:true, colour:true }, orderBy: [{ transactionType: "asc" }, { name: "asc" }] });
}

// The workspace and the ledger can request the same choices in one render.
// React only shares this read within that server request.
export const listEntryCategories = cache(async (userId: string) => {
  await authorize(userId);
  return entryCategories(getDatabase(), userId);
});

async function entryCategories(tx: Prisma.TransactionClient, userId: string) {
  const rows = await tx.category.findMany({
    where: { userId }, orderBy: [{ transactionType: "asc" }, { name: "asc" }],
    select: { id: true, name: true, transactionType: true, icon:true, colour:true, _count: { select: { transactions: { where: { userId } } } } },
  });
  return rows.map(({ _count, ...row }) => ({ ...row, frequency: _count.transactions }));
}

export async function createCategory(userId: string, input: unknown) {
  await authorize(userId, true);
  const data = categorySchema.parse(input);
  return getDatabase().category.create({ data: { ...data, userId }, select: { id: true } });
}

export async function updateCategory(userId: string, categoryId: string, input: unknown) {
  await authorize(userId, true);
  const id = idSchema.parse(categoryId);
  const data = categorySchema.parse(input);
  found((await getDatabase().category.updateMany({ where: { id, userId }, data })).count);
}

export async function deleteCategory(userId: string, categoryId: string) {
  await authorize(userId, true);
  const id = idSchema.parse(categoryId);
  // The reviewed FK restricts deletion/type changes while used. Never cascade finance records.
  found((await getDatabase().category.deleteMany({ where: { id, userId } })).count);
}

function serializeTransaction(row: Transaction & { category: { name: string; icon?:string|null; colour?:string|null } }) {
  return { id: row.id, inOpening:row.inOpening, categoryId: row.categoryId, categoryName: row.category.name, icon:row.category.icon, colour:row.category.colour, type: row.type,
    amount: row.amount.toFixed(2), description: row.description, occurredOn: row.occurredOn.toISOString().slice(0, 10),
    financialAccountId: row.financialAccountId, tags: row.tags, source: row.source, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}

export class BillCandidate extends Error {
  constructor(public id: string) { super("BILL_CANDIDATE"); }
}

export async function createTransaction(userId: string, input: unknown, reviewedBill?: string) {
  await authorize(userId, true);
  const data = transactionSchema.parse(input);
  return getDatabase().$transaction(async tx => {
    if (data.type === "EXPENSE") {
      const bill = await tx.recurringBill.findFirst({ where: { userId, active: true, name: literalMatch(data.description) }, select: { id: true } });
      if (bill && reviewedBill !== bill.id) throw new BillCandidate(bill.id);
    }
    return insertWebTransaction(tx,userId,data);
  });
}

async function insertWebTransaction(tx: Prisma.TransactionClient, userId: string, { walletId, walletVersion, ...data }: z.output<typeof transactionSchema>) {
  const financialAccountId = await selectWallet(tx, userId, { walletId, walletVersion }, true);
  if (data.inOpening && (!financialAccountId || data.occurredOn>todayInMalaysia())) throw new FinanceError("TRANSACTION_CHANGED");
  await checkCategory(tx, userId, data.categoryId, data.type);
  const row = await tx.transaction.create({ data: { ...data, userId, financialAccountId, amount: new Decimal(data.amount), occurredOn: parseDate(data.occurredOn), source: "WEB" }, include: { category: { select: { name: true,icon:true,colour:true } } } });
  return serializeTransaction(row);
}

async function lockWebTransaction(tx: Prisma.TransactionClient, userId: string, id: string, version: unknown) {
  const record = await lockLedgerRecord(tx, userId, id);
  if (!record) throw new FinanceError("NOT_FOUND");
  if (record.updatedAt.toISOString() !== version) throw new FinanceError("TRANSACTION_CHANGED");
  return record;
}

export async function updateTransaction(userId: string, transactionId: string, version: unknown, input: unknown) {
  await authorize(userId, true);
  const id = idSchema.parse(transactionId);
  const { walletId, walletVersion, ...data } = transactionSchema.parse(input);
  await getDatabase().$transaction(async (tx) => {
    const financialAccountId = await selectWallet(tx, userId, { walletId, walletVersion });
    const existing = await lockWebTransaction(tx, userId, id, version);
    if (data.inOpening && (existing.billId || !financialAccountId || data.occurredOn>todayInMalaysia())) throw new FinanceError("TRANSACTION_CHANGED");
    if ((existing.billSettlement === "partial" || existing.billSettlement === "permanent")
      && !existing.amount.eq(data.amount)) throw new FinanceError("BILL_CHANGED");
    if (existing.billId && data.type !== "EXPENSE") throw new FinanceError("BILL_CHANGED");
    if (existing.billId) paymentDateSchema.parse(data.occurredOn);
    await checkCategory(tx, userId, data.categoryId, data.type);
    found((await tx.transaction.updateMany({ where: { id, userId }, data: {
      ...data, financialAccountId, amount: new Decimal(data.amount), occurredOn: parseDate(data.occurredOn), updatedAt: nextLedgerTimestamp(existing.updatedAt),
    } })).count);
  });
}

export async function deleteTransaction(userId: string, transactionId: string, version: unknown) {
  await authorize(userId, true);
  const id = idSchema.parse(transactionId);
  return getDatabase().$transaction(async (tx) => {
    await lockWalletOwner(tx, userId);
    const record = await lockWebTransaction(tx, userId, id, version);
    if (record.billSettlement === "partial" && record.billId && record.billDueOn) {
      const bill = await tx.recurringBill.findFirst({ where: { userId, id: record.billId, nextDueOn: record.billDueOn } });
      if (!bill) throw new FinanceError("BILL_CHANGED");
      record.billPaidVersion = bill.version;
    }
    const snapshot = { ...record, token: crypto.randomUUID(), expiresAt: new Date(Date.now() + 60_000) };
    const undo = await tx.transactionUndo.upsert({
      where: { userId }, create: snapshot, update: snapshot, select: { token: true },
    });
    if (record.billId) {
      const status = await restoreBillPayment(tx, userId, record);
      if (status !== "OK") throw new FinanceError(status);
    }
    found((await tx.transaction.deleteMany({ where: { id, userId } })).count);
    return undo;
  });
}

export async function undoTransactionDelete(userId: string, token: unknown) {
  await authorize(userId, true);
  const key = { userId, token: z.uuid().parse(token) };
  return getDatabase().$transaction(async (tx) => {
    await lockWalletOwner(tx, userId);
    // Claim once. On a category or schedule conflict the entire claim rolls back.
    const record = await tx.transactionUndo.findFirst({ where: key, omit: { token: true, expiresAt: true } });
    if (!record || !(await tx.transactionUndo.deleteMany({
      where: { ...key, expiresAt: { gt: new Date() } },
    })).count) throw new FinanceError("UNDO_EXPIRED");
    await checkCategory(tx, userId, record.categoryId, record.type);
    if (record.billId) {
      if (record.billPaidVersion === null || !record.billDueOn) throw new FinanceError("BILL_CHANGED");
      const where = {
        id: record.billId, userId, active: true, nextDueOn: record.billDueOn,
        version: record.billPaidVersion + 1,
      };
      const bill = await tx.recurringBill.findFirst({ where });
      if (!bill || !(await tx.recurringBill.updateMany({
        where, data: { ...(record.billSettlement === "partial" ? {} : billAfterPayment(bill)),
          ...(record.billPreviousAmount ? { amount: record.amount } : {}), version: { increment: 1 } },
      })).count) throw new FinanceError("BILL_CHANGED");
      record.billPaidVersion = bill.version + 1;
    }
    return tx.transaction.create({
      data: { ...record, updatedAt: nextLedgerTimestamp(record.updatedAt) }, select: { id: true },
    });
  });
}

export async function getTransaction(userId: string, transactionId: string) {
  await authorize(userId);
  const id = idSchema.parse(transactionId);
  const row = await getDatabase().transaction.findFirst({ where: { id, userId }, include: { category: { select: { name: true,icon:true,colour:true } } } });
  if (!row) throw new FinanceError("NOT_FOUND");
  return { ...serializeTransaction(row), isBillPayment: row.billId !== null };
}

export async function listTransactions(userId: string, input: unknown = {}) {
  await authorize(userId);
  const filters = filterSchema.parse(input);
  if (filters.walletId && !await getDatabase().financialAccount.findFirst({
    where: { userId, id: filters.walletId, user: { walletsEnabled: true } }, select: { id: true },
  })) throw new FinanceError("NOT_FOUND");
  const where: Prisma.TransactionWhereInput = {
    userId, financialAccountId: filters.walletId, categoryId: filters.categoryId, type: filters.type, tags: filters.tag ? { has: filters.tag } : undefined,
    occurredOn: { ...(filters.from ? { gte: parseDate(filters.from) } : {}), ...(filters.to ? { lte: parseDate(filters.to) } : {}) },
    // PostgreSQL LIKE treats these characters as patterns, even with contains.
    ...(filters.search ? { description: { contains: filters.search.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } } : {}),
  };
  const db = getDatabase();
  const totals = db.transaction.groupBy({ by: ["type"], where, _sum: { amount: true }, _count: { _all: true } });
  const [rows, groups, undo] = await db.$transaction([
    db.transaction.findMany({ where, include: { category: { select: { name: true,icon:true,colour:true } } }, orderBy: [{ occurredOn: "desc" }, { id: "desc" }], skip: (filters.page - 1) * filters.pageSize, take: filters.pageSize }),
    totals,
    db.transactionUndo.findFirst({ where: { userId, expiresAt: { gt: new Date() } }, select: { token: true, expiresAt: true } }),
  ], { isolationLevel: "RepeatableRead" });
  const total = groups.reduce((count, group) => count + group._count._all, 0);
  const income = groups.find((row) => row.type === "INCOME")?._sum.amount ?? new Decimal(0);
  const expense = groups.find((row) => row.type === "EXPENSE")?._sum.amount ?? new Decimal(0);
  return {
    rows: rows.map(serializeTransaction), total, page: filters.page, pageSize: filters.pageSize,
    undo: undo && { token: undo.token, expiresAt: undo.expiresAt.getTime() },
    income: income.toFixed(2), expense: expense.toFixed(2), net: income.minus(expense).toFixed(2),
  };
}

function budgetMonth(period: string) {
  const { start } = monthRange(period);
  return { year: start.getUTCFullYear(), month: start.getUTCMonth() + 1 };
}

export async function updateMonthlyLimit(userId: string, input: unknown) {
  await authorize(userId, true);
  const data = budgetSchema.extend({ limitAmount: moneySchema.nullable(), revision: z.uuid() }).parse(input);
  return getDatabase().$transaction(async tx => {
    await lockWalletOwner(tx, userId);
    if (!await writeMonthlyLimit(tx, userId, data)) throw new FinanceError("BUDGET_CHANGED");
  }, { timeout: 15000 });
}

export async function createBudget(userId: string, input: unknown) {
  await authorize(userId, true);
  const data = budgetSchema.parse(input);
  return getDatabase().$transaction(async (tx) => {
    await checkCategory(tx, userId, data.categoryId, "EXPENSE");
    const row = await tx.budget.create({
      data: { userId, categoryId: data.categoryId, ...budgetMonth(data.period), limitAmount: new Decimal(data.limitAmount), warningAt: data.warningAt },
      select: { id: true, updatedAt: true },
    });
    return { id: row.id, version: row.updatedAt.toISOString(), period: data.period };
  });
}

async function readBudgetLimits(tx: Prisma.TransactionClient, userId: string, period: string, categoryNames?: Map<string, string>) {
  if (categoryNames) {
    const rows = await tx.budget.findMany({
      where: { userId, ...budgetMonth(period), categoryType: "EXPENSE" },
      select: { id: true, categoryId: true, limitAmount: true, warningAt: true, updatedAt: true },
      orderBy: { category: { name: "asc" } },
    });
    return rows.map(({ limitAmount, updatedAt, ...row }) => ({
      ...row, categoryName: categoryNames.get(row.categoryId)!, limitAmount: limitAmount.toFixed(2), version: updatedAt.toISOString(),
    }));
  }
  const rows = await tx.budget.findMany({
    where: { userId, ...budgetMonth(period), categoryType: "EXPENSE" },
    select: { id: true, categoryId: true, category: { select: { name: true,icon:true,colour:true } }, limitAmount: true, warningAt: true, updatedAt: true },
    orderBy: { category: { name: "asc" } },
  });
  return rows.map(({ category, limitAmount, updatedAt, ...row }) => ({
    ...row, categoryName: category.name, limitAmount: limitAmount.toFixed(2), version: updatedAt.toISOString(),
  }));
}

async function previousBudgets(tx: Prisma.TransactionClient, userId: string, period: string) {
  if (period === "2000-01") return [];
  const limits = await readBudgetLimits(tx, userId, shiftMonth(period, -1));
  // An exact comparison key for the reviewed values. Never parse a submitted key into a write.
  return limits.map((row) => ({
    ...row, selection: JSON.stringify([period, row.id, row.version, row.categoryId, row.categoryName, row.limitAmount, row.warningAt]),
  }));
}

export async function copyBudgets(userId: string, input: unknown) {
  await authorize(userId, true);
  const { period, selections } = budgetCopySchema.parse(input);
  const selected = new Set(selections);
  const target = budgetMonth(period);
  return getDatabase().$transaction(async (tx) => {
    const sources = await previousBudgets(tx, userId, period);
    const data = sources.filter((row) => selected.has(row.selection)).map((row) => ({
      userId, ...target, categoryId: row.categoryId, limitAmount: new Decimal(row.limitAmount), warningAt: row.warningAt,
    }));
    if (data.length !== selected.size) throw new FinanceError("BUDGET_CHANGED");
    // The unique key arbitrates concurrent inserts. Roll back even the successful rows on a conflict.
    const { count } = await tx.budget.createMany({ data, skipDuplicates: true });
    if (count !== data.length) throw new FinanceError("BUDGET_CHANGED");
    return count;
  }, { isolationLevel: "RepeatableRead" });
}

export async function updateBudget(userId: string, budgetId: string, version: unknown, input: unknown) {
  await authorize(userId, true);
  const where = { userId, id: idSchema.parse(budgetId), updatedAt: budgetVersionSchema.parse(version) };
  const data = budgetSchema.parse(input);
  await getDatabase().$transaction(async (tx) => {
    await checkCategory(tx, userId, data.categoryId, "EXPENSE");
    const { count } = await tx.budget.updateMany({ where, data: {
      categoryId: data.categoryId, ...budgetMonth(data.period), limitAmount: new Decimal(data.limitAmount),
      warningAt: data.warningAt, updatedAt: nextLedgerTimestamp(where.updatedAt),
    } });
    if (count !== 1) throw new FinanceError("BUDGET_CHANGED");
  });
  return { id: where.id, period: data.period };
}

export async function deleteBudget(userId: string, budgetId: string, version: unknown) {
  await authorize(userId, true);
  const where = { userId, id: idSchema.parse(budgetId), updatedAt: budgetVersionSchema.parse(version) };
  const { count } = await getDatabase().budget.deleteMany({ where });
  if (count !== 1) throw new FinanceError("BUDGET_CHANGED");
}

export async function changeStatement(userId: string, input: unknown) {
  await authorize(userId,true);
  const data = z.object({ id: idSchema, version: billVersionSchema, date: dateSchema,
    action: z.enum(["set","skip","end","clear"]), amount: z.string().optional() }).parse(input);
  await getDatabase().$transaction(async tx => {
    await lockWalletOwner(tx,userId);
    const where = { userId, id: data.id, version: data.version, active: true };
    const bill = await tx.recurringBill.findFirst({ where });
    if (!bill) throw new FinanceError("BILL_CHANGED");
    const dueOn = parseDate(data.date);
    const end = new Date(dueOn.getTime()+86400000);
    const current = dueOn.getTime() === bill.nextDueOn.getTime();
    if (!billsDueBetween(bill,dueOn,end).length || await tx.transaction.count({
      where: { userId, billId: bill.id, billDueOn: dueOn, billSettlement: "partial" },
    })) throw new FinanceError("BILL_CHANGED");
    const key = {userId,billId: bill.id,dueOn};
    let change: Prisma.RecurringBillUpdateManyMutationInput = {};
    if (data.action === "set" || data.action === "clear") {
      if (!bill.variable) throw new FinanceError("BILL_CHANGED");
      if (data.action === "clear") await tx.billStatement.deleteMany({where:key});
      else {
        const amount = moneySchema.parse(data.amount);
        await tx.billStatement.upsert({where:{userId_billId_dueOn:key},update:{amount},create:{...key,amount}});
      }
    } else {
      if (!current) throw new FinanceError("BILL_CHANGED");
      if (data.action === "end") change = { active:false,completed:true };
      else {
        const nextDueOn = billDueDate(bill,1);
        change = nextDueOn.getUTCFullYear()>2100 || (bill.endsOn && nextDueOn>bill.endsOn)
          ? {active:false,completed:true} : {nextDueOn};
      }
    }
    const updated = await tx.recurringBill.updateMany({ where, data: {...change,version:{increment:1}} });
    if (!updated.count) throw new FinanceError("BILL_CHANGED");
  });
}

const billSelect = {
  financialAccountId: true,
  id: true, name: true, amount: true, categoryId: true, cadence: true, nextDueOn: true,
  dayOfMonth:true, variable: true, active: true, version: true, paymentLimit: true, endsOn: true, paymentsMade: true, completed: true,
  category: { select: { name: true,icon:true,colour:true } },
} satisfies Prisma.RecurringBillSelect;

function serializeBill(row: Prisma.RecurringBillGetPayload<{ select: typeof billSelect }>) {
  const { category, ...bill } = row;
  return { ...bill, categoryName: category.name,icon:category.icon,colour:category.colour, amount: bill.amount.toFixed(2), nextDueOn: bill.nextDueOn.toISOString().slice(0, 10),
    endsOn: bill.endsOn?.toISOString().slice(0, 10) ?? null };
}

export async function listBills(userId: string) {
  await authorize(userId);
  const rows = await getDatabase().recurringBill.findMany({ where: { userId }, select: billSelect, orderBy: [{ active: "desc" }, { nextDueOn: "asc" }, { id: "asc" }] });
  const due = await amountsDue(getDatabase(),userId,rows);
  return rows.map(row => ({
    ...serializeBill(row), statement: due.price(row,row.nextDueOn)?.toFixed(2), outstanding: due.get(row.id)!.toFixed(2),
    dates: row.active && row.variable ? billsDueBetween(row, row.nextDueOn, billDueDate(row,24)).map(day=>({
      day: day.toISOString().slice(0,10), amount: due.price(row,day)?.toFixed(2),
    })) : [],
  }));
}

export async function getBill(userId: string, billId: string) {
  await authorize(userId);
  const row = await getDatabase().recurringBill.findFirst({ where: { id: idSchema.parse(billId), userId }, select: billSelect });
  if (!row) return null;
  const due=await amountsDue(getDatabase(),userId,[row]);
  return { ...serializeBill(row), statement: due.price(row,row.nextDueOn)?.toFixed(2), outstanding: due.get(row.id)!.toFixed(2) };
}

export async function getUpcomingBills(userId: string, now = new Date()) {
  await authorize(userId);
  const { start, end } = billForecastWindow(todayInMalaysia(now));
  const rows = await getDatabase().recurringBill.findMany({
    where: { userId, active: true, nextDueOn: { lt: end } },
    select: { id: true, name: true, variable:true, amount: true, cadence: true, nextDueOn: true, dayOfMonth: true, paymentLimit: true, endsOn: true, paymentsMade: true },
    orderBy: [{ nextDueOn: "asc" }, { id: "asc" }],
  });
  let total = new Decimal(0);
  let overdue = 0;
  const dueAmounts = await amountsDue(getDatabase(),userId,rows);
  const occurrences = rows.flatMap((bill) => {
    if (bill.nextDueOn < start) overdue++;
    return billsDueBetween(bill, start, end).map((due) => {
      const amount = dueAmounts.atDate(bill,due);
      total = total.plus(amount);
      return {
        id: bill.id, name: bill.name, amount: amount.toFixed(2),
        ...(bill.variable && !dueAmounts.price(bill,due) ? {estimated:true} : {}),
        dueOn: due.toISOString().slice(0, 10), canPay: due.getTime() === bill.nextDueOn.getTime(),
      };
    });
  });
  occurrences.sort((first, second) => first.dueOn.localeCompare(second.dueOn));
  return { occurrences, overdue, total: total.toFixed(2) };
}

export async function createBill(userId: string, input: unknown) {
  await authorize(userId, true);
  const { walletId, walletVersion, ...data } = billSchema.extend(walletFields).parse(input);
  const nextDueOn = parseDate(data.nextDueOn);
  return getDatabase().$transaction(async (tx) => {
    const financialAccountId = await selectWallet(tx, userId, { walletId, walletVersion });
    await checkCategory(tx, userId, data.categoryId, "EXPENSE");
    if (data.active && await activeBillNameTaken(tx, userId, data.name)) throw new FinanceError("BILL_NAME_IN_USE");
    return tx.recurringBill.create({
      data: { ...data, financialAccountId, userId, amount: new Decimal(data.amount), nextDueOn, dayOfMonth: nextDueOn.getUTCDate() }, select: { id: true },
    });
  });
}

export async function updateBill(userId: string, billId: string, expectedVersion: unknown, input: unknown) {
  await authorize(userId, true);
  const where = { id: idSchema.parse(billId), userId, version: billVersionSchema.parse(expectedVersion) };
  const { walletId, walletVersion, ...data } = billSchema.extend(walletFields).parse(input);
  const nextDueOn = parseDate(data.nextDueOn);
  await getDatabase().$transaction(async (tx) => {
    const financialAccountId = await selectWallet(tx, userId, { walletId, walletVersion });
    const current = await tx.recurringBill.findFirst({ where, select: {
      name: true, active: true, nextDueOn: true, dayOfMonth: true, endsOn: true, paymentLimit: true, paymentsMade: true, cadence: true, completed: true,
    } });
    if (!current || current.completed || (current.endsOn && nextDueOn > current.endsOn) ||
      ((current.endsOn || current.paymentLimit) && current.cadence !== data.cadence)) throw new FinanceError("BILL_CHANGED");
    if (await tx.transaction.findFirst({ where: { userId,billId: where.id, billDueOn: current.nextDueOn, billSettlement: "partial" },
      select: { id: true } })) throw new FinanceError("BILL_CHANGED");
    const dayOfMonth = nextDueOn.getTime() === current.nextDueOn.getTime() ? current.dayOfMonth : nextDueOn.getUTCDate();
    if (current.paymentLimit && billDueDate({ cadence: data.cadence, nextDueOn, dayOfMonth }, current.paymentLimit - current.paymentsMade - 1).getUTCFullYear() > 2100) {
      throw new FinanceError("BILL_CHANGED");
    }
    await checkCategory(tx, userId, data.categoryId, "EXPENSE");
    if (data.active && (!current.active || current.name !== data.name) && await activeBillNameTaken(tx, userId, data.name, where.id)) {
      throw new FinanceError("BILL_NAME_IN_USE");
    }
    const { count } = await tx.recurringBill.updateMany({ where, data: { ...data, financialAccountId, amount: new Decimal(data.amount), nextDueOn, dayOfMonth, version: { increment: 1 } } });
    if (count !== 1) throw new FinanceError("BILL_CHANGED");
  });
}

export async function deleteBill(userId: string, billId: string, expectedVersion: unknown) {
  await authorize(userId, true);
  const where = { id: idSchema.parse(billId), userId, version: billVersionSchema.parse(expectedVersion) };
  const { count } = await getDatabase().$transaction(async tx => {
    await lockWalletOwner(tx, userId);
    const current = await tx.recurringBill.findFirst({ where });
    if (!current || await tx.transaction.findFirst({ where: { userId, billId: current.id,
      billDueOn: current.nextDueOn, billSettlement: "partial" }, select: { id: true } })) throw new FinanceError("BILL_CHANGED");
    return tx.recurringBill.deleteMany({ where });
  });
  if (count !== 1) throw new FinanceError("BILL_CHANGED");
}

export async function recordBillPayment(userId: string, billId: string, expectedVersion: unknown, input: unknown) {
  await authorize(userId, true);
  const id = idSchema.parse(billId);
  const version = billVersionSchema.parse(expectedVersion);
  const { walletId, walletVersion, ...payment } = billPaymentSchema.extend(walletFields).parse(input);
  return getDatabase().$transaction(async (tx) => {
    const accountId = await selectWallet(tx, userId, { walletId, walletVersion }, true);
    const result = await saveBillPayment(tx, userId, id, version, payment, "WEB", undefined, accountId);
    if (!result) throw new FinanceError("BILL_CHANGED");
    return serializeTransaction(result.record);
  });
}

async function categoryExpenses(tx: Prisma.TransactionClient, userId: string, start: Date, end: Date) {
  const groups = await tx.transaction.groupBy({
    by: ["categoryId"], where: { userId, type: "EXPENSE", occurredOn: { gte: start, lt: end } },
    _sum: { amount: true }, orderBy: { _sum: { amount: "desc" } },
  });
  return new Map(groups.map((row) => [row.categoryId, row._sum.amount!.toFixed(2)]));
}

async function readBudgetProgress(tx: Prisma.TransactionClient, userId: string, period: string, categoryTotals?: Map<string, string>,
  categoryNames?: Map<string, string>, integrated?: IntegratedReport | null) {
  const { start, end } = monthRange(period);
  const budgets = await readBudgetLimits(tx, userId, period, categoryNames);
  const spent = categoryTotals ?? await categoryExpenses(tx, userId, start, end);
  const rank = (status: string) => status === "EXCEEDED" ? 2 : status === "WARNING" ? 1 : 0;
  const explicit = budgets.map((row) => {
    const amount = spent.get(row.categoryId) ?? "0.00";
    return { ...row, period, fromPlan: false as const, spent: amount, ...budgetProgress(amount, row.limitAmount, row.warningAt) };
  });
  // A saved category limit overrides the combined allocation in the monthly plan.
  const fallback = integrated ? integrated.limits.flatMap(row => {
    const categoryName = categoryNames?.get(row.id);
    if (!categoryName || budgets.some(b => b.categoryId === row.id)) return [];
    return [{ id: "monthly-" + row.id, categoryId: row.id, categoryName, limitAmount: row.limit,
      period: integrated.month, warningAt: row.warningAt, allocation: row.allocation, follows: row.follows,
      version: integrated.revision, fromPlan: true as const, spent: row.spent, ...budgetProgress(row.spent, row.limit, row.warningAt) }];
  }) : [];
  return [...explicit, ...fallback].sort((a, b) => rank(b.status) - rank(a.status) || new Decimal(b.percent).cmp(a.percent));
}

export async function listBudgets(userId: string, month: string) {
  await authorize(userId);
  const period = monthSchema.parse(month);
  return getDatabase().$transaction((tx) => readBudgetProgress(tx, userId, period), { isolationLevel: "RepeatableRead" });
}

export async function getBudgetPlan(userId: string, month: string) {
  await authorize(userId);
  const period = monthSchema.parse(month);
  const { start, end } = monthRange(period);
  return getDatabase().$transaction(async (tx) => {
    const categories = await tx.category.findMany({
      where: { userId, transactionType: "EXPENSE" }, orderBy: { name: "asc" },
      select: { id: true, name: true, transactionType: true, icon:true, colour:true },
    });
    const totals = await categoryExpenses(tx, userId, start, end);
    const names = new Map(categories.map((row) => [row.id, row.name]));
    const integrated = await readIntegrated(tx, userId, period);
    const budgets = await readBudgetProgress(tx, userId, period, totals, names, integrated);
    const covered = new Set(budgets.map((row) => row.categoryId));
    const available = (await previousBudgets(tx, userId, period)).filter((row) => !covered.has(row.categoryId));
    const unbudgeted = Array.from(totals, ([categoryId, amount]) => ({ categoryId, name: names.get(categoryId)!, amount }))
      .filter((row) => !covered.has(row.categoryId));
    const outside = unbudgeted.reduce((sum, row) => sum.plus(row.amount), new Decimal(0));
    const limit = budgets.reduce((sum, row) => sum.plus(row.limitAmount), new Decimal(0));
    const spent = budgets.reduce((sum, row) => sum.plus(row.spent), new Decimal(0));
    const summary = {
      limit: limit.toFixed(2), spent: spent.toFixed(2), remaining: limit.minus(spent).toFixed(2),
      outside: outside.toFixed(2), warnings: budgets.filter((row) => row.status !== "OK").length,
      percent: limit.isZero() ? null : budgetPercent(spent.div(limit).mul(100)),
    };
    return { categories, budgets, available, unbudgeted, summary, integrated };
  }, { isolationLevel: "RepeatableRead", timeout: 15000 });
}

async function spendingInsights(tx: Prisma.TransactionClient, userId: string, period: string, spent: Map<string, string>, today: string) {
  const empty = { comparison: null, change: null };
  if (period <= "2000-01" || period > today.slice(0, 7) || !spent.size) return empty;
  const matched = period === today.slice(0, 7) ? matchedMonthRanges(today) : null;
  const prior = matched?.previous ?? monthRange(shiftMonth(period, -1));
  const previous = await categoryExpenses(tx, userId, prior.start, prior.end);
  const current = matched ? await categoryExpenses(tx, userId, matched.current.start, matched.current.end) : spent;
  // Count every category in the total, including newly used and discontinued ones.
  // Missing records on either side aren't evidence of a change in spending.
  if (!current.size || !previous.size) return empty;
  const sum = (rows: Map<string, string>) => Array.from(rows.values()).reduce((n, value) => n.plus(value), new Decimal(0));
  const now = sum(current);
  const then = sum(previous);
  const delta = now.minus(then);
  const comparison = {
    current: now.toFixed(2), previous: then.toFixed(2), difference: delta.toFixed(2),
    percent: delta.abs().mul(100).div(then).toFixed(1), days: matched?.days,
  };
  // Compare only recorded categories with a real baseline. Rank by the absolute MYR change.
  const changes = Array.from(current, ([id, amount]) => {
    const before = new Decimal(previous.get(id) ?? 0);
    return { id, before, difference: new Decimal(amount).minus(before) };
  }).filter(item => item.before.gt(0) && !item.difference.isZero());
  const top = changes.sort((a, b) => b.difference.abs().cmp(a.difference.abs()) || a.id.localeCompare(b.id))[0];
  if (!top) return { comparison, change: null };
  const percent = top.difference.abs().times(100).div(top.before).toFixed(1);
  const change = percent === "0.0" ? null : { categoryId: top.id, increased: top.difference.gt(0), percent, days: matched?.days };
  return { comparison, change };
}

export async function getDashboard(userId: string, month: string, now = new Date(), byLabel = false) {
  await authorize(userId);
  const period = monthSchema.parse(month);
  const { start, end } = monthRange(period);
  // Bounded six-month trend, including months without records. SQL aggregates
  // transfer totals rather than unbounded transaction history to the server.
  const months = Array.from({ length: 6 }, (_, index) => shiftMonth(period, index - 5));
  const trendStart = new Date(`${months[0]}-01T00:00:00.000Z`);
  return getDatabase().$transaction(async (tx) => {
    const { categoryAlerts, categoryDisplay } = await tx.user.findUniqueOrThrow({
      where: { id: userId }, select: { categoryAlerts: true, categoryDisplay: true },
    });
    const spent = await categoryExpenses(tx, userId, start, end);
    const categories = await entryCategories(tx, userId);
    const today = todayInMalaysia(now);
    const { change, comparison } = await spendingInsights(tx, userId, period, spent, today);
    const planning = today.startsWith(period) ? await readDashboardPlanning(tx, userId, today) : null;
    const categoryNames = new Map(categories.map(({ id, name }) => [id, name]));
    const daily = await tx.transaction.groupBy({ by: ["occurredOn", "type"], where: { userId, occurredOn: { gte: trendStart, lt: end } }, _sum: { amount: true }, _count: { _all: true } });
    const trend = months.map((month) => {
      const sum = (type: "INCOME" | "EXPENSE") => daily.filter((row) => row.type === type && row.occurredOn.toISOString().startsWith(month)).reduce((total, row) => total.plus(row._sum.amount ?? 0), new Decimal(0));
      return { month, income: sum("INCOME").toFixed(2), expense: sum("EXPENSE").toFixed(2) };
    });
    const { income, expense } = trend[trend.length - 1];
    const spendingDays = daily.filter((row) => row.type === "EXPENSE" && row.occurredOn >= start)
      .map((row) => ({ date: row.occurredOn.toISOString().slice(0, 10), amount: row._sum.amount!.toFixed(2), count: row._count._all }))
      .sort((a, b) => a.date.localeCompare(b.date));
    const recent = await tx.transaction.findMany({ where: { userId, occurredOn: { gte: start, lt: end } }, orderBy: [{ occurredOn: "desc" }, { id: "desc" }], take: 5 });
    const recordCount = daily.reduce((count, row) => row.occurredOn >= start ? count + row._count._all : count, 0);
    // Keep ledger reports on the selected calendar month. Only the budget
    // follows the active cycle when it extends into a different month.
    const current = !!planning && !byLabel;
    const active = current ? await activeBudgetMonth(tx, userId, today) : null;
    const { integrated, budgetActions } = await readDashboardMonth(tx, userId, active ?? period, today);
    const previous = current && await tx.monthlyPlan.findFirst({
      where: { userId, integrated: true, cycleEnd: { lte: parseDate(today) }, closeChoice: null },
      orderBy: { cycleEnd: "desc" }, select: { period: true, cycleEnd: true },
    });
    return { categoryAlerts, categoryDisplay, income, expense, net: new Decimal(income).minus(expense).toFixed(2), spendingDays, categories, recordCount, change, comparison,
      reachedGoal: planning?.reachedGoal ?? false, planning, integrated, budgetActions,
      calendarDeposits: !integrated || integrated.cycle ? await calendarDeposits(tx, userId, period) : integrated?.deposits,
      endedCycle: previous && previous.cycleEnd ? { month: isoDay(previous.period).slice(0, 7), end: isoDay(previous.cycleEnd) } : null,
      breakdown: Array.from(spent, ([categoryId, amount]) => ({ categoryId, name: categoryNames.get(categoryId)!, amount })),
      trend, recent: recent.map((row) => serializeTransaction({ ...row, category: categories.find(c=>c.id===row.categoryId) ?? {name:categoryNames.get(row.categoryId)!} })),
      budgets: await readBudgetProgress(tx, userId, period, spent, categoryNames, current && !active ? null : integrated) };
  }, { isolationLevel: "RepeatableRead", timeout: 15000 });
}
