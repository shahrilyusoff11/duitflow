import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { getDatabase } from "@/lib/db";
import { payWindow } from "@/lib/telegram/forecast";
import { funds, reservedSavings, withFunds } from "@/lib/telegram/funds";
import { fundSchema, planningSchema, type Fund } from "@/lib/telegram/schemas";
import { sensitiveInput } from "@/lib/telegram/text";
import { billsDueBetween } from "./bill-schedule";
import { authorize } from "./dal";
import { parseDate, todayInMalaysia } from "./dates";
import { balance, createDebt, debtInput, recordRepayment, shortName, splitShares } from "./debts";
import { formWallet, selectWallet, WalletError } from "./wallet-core";
import { Decimal } from "./money";
import { billVersionSchema, dateSchema, idSchema, moneySchema, paymentDateSchema, tagSchema } from "./validation";

type Tx = Prisma.TransactionClient;
const iso = (date: Date) => date.toISOString().slice(0, 10);
const total = (values: Decimal[]) => values.reduce((a, b) => a.plus(b), new Decimal(0));
const isoOrEmpty = (date: Date | null) => date ? iso(date) : "";
const parsedFund = fundSchema.extend({ name: shortName.refine(name => !sensitiveInput.test(name)) });

export async function reminderConnection(userId: string) {
  await authorize(userId);
  return getDatabase().telegramConnection.findUnique({ where: { userId }, select: { id: true } });
}

export async function getDebts(userId: string) {
  await authorize(userId);
  return getDatabase().$transaction(async tx => {
    const rows = await tx.debt.findMany({
      where: { userId }, orderBy: [{ dueOn: "asc" }, { createdAt: "desc" }],
      include: { payments: { where: { userId }, orderBy: [{ paidOn: "desc" }, { createdAt: "desc" }] } },
    });
    const connected = await tx.telegramConnection.findUnique({ where: { userId }, select: { id: true } });
    const debts = rows.map(d => ({
      id: d.id, walletId: d.financialAccountId, version: d.version, person: d.person, note: d.note, receivable: d.receivable,
      amount: d.amount.toFixed(2), remaining: balance(d).toFixed(2), openedOn: iso(d.openedOn),
      dueOn: isoOrEmpty(d.dueOn), reminder: !!connected && d.reminderConnectionId === connected.id,
      payments: d.payments.map(p => ({ id: p.id, walletId: p.financialAccountId, amount: p.amount.toFixed(2), date: iso(p.paidOn) })),
    }));
    const outstanding = (incoming: boolean) => total(debts.filter(d => d.receivable === incoming).map(d => new Decimal(d.remaining))).toFixed(2);
    return { debts, connection: connected?.id, incoming: outstanding(true), outgoing: outstanding(false) };
  }, { isolationLevel: "RepeatableRead" });
}

async function readGoals(tx: Tx, userId: string) {
  const link = await tx.telegramConnection.findUnique({
    where: { userId }, select: { id: true, planningVersion: true, planningMemory: true },
  });
  const memory = planningSchema.parse(link?.planningMemory ?? {});
  const web = await tx.savingsGoal.findMany({ where: { userId }, orderBy: { name: "asc" } });
  const goals = [
    ...web.map(g => ({ id: g.id, walletId: g.financialAccountId, version: g.version, name: g.name, target: g.target.toFixed(2),
      saved: g.saved?.toFixed(2), monthly: g.monthly?.toFixed(2), telegram: false })),
    ...funds(memory).map((g, i) => ({ ...g, walletId: null, version: link!.planningVersion, id: String(i), telegram: true })),
  ];
  return { goals, memory, link };
}

export async function getGoals(userId: string) {
  await authorize(userId);
  return getDatabase().$transaction(async tx => {
    const { goals, link } = await readGoals(tx, userId);
    const rows = goals.map(g => {
      const remaining = Decimal.max(0, new Decimal(g.target).minus(g.saved ?? 0));
      return { ...g, remaining: remaining.toFixed(2),
        months: g.monthly ? remaining.div(g.monthly).ceil().toFixed(0) : null,
        percent: new Decimal(g.saved ?? 0).mul(100).div(g.target).clamp(0, 100).floor().toFixed(0) };
    });
    return { rows, saved: total(goals.map(g => new Decimal(g.saved ?? 0))).toFixed(2),
      remaining: total(rows.map(g => new Decimal(g.remaining))).toFixed(2),
      connection: link?.id, revision: link?.planningVersion };
  }, { isolationLevel: "RepeatableRead" });
}

export async function getSalary(userId: string, today = todayInMalaysia()) {
  await authorize(userId);
  return getDatabase().$transaction(async tx => {
    const plan = await tx.salaryPlan.findUnique({ where: { userId },
      include: { allocations: { where: { userId }, orderBy: { name: "asc" } } } });
    const { memory, goals } = await readGoals(tx, userId);
    const payday = plan?.payday ?? memory.payday ?? 1;
    const { start, end, days } = payWindow(today, payday);
    const expenses = await tx.transaction.groupBy({ by: ["type"], where: { userId,
      occurredOn: { gte: start, lte: parseDate(today) } }, _sum: { amount: true } });
    const actual = (type: "INCOME" | "EXPENSE") => expenses.find(r => r.type === type)?._sum.amount ?? new Decimal(0);
    const bills = await tx.recurringBill.findMany({ where: { userId, active: true, completed: false, nextDueOn: { lt: end } } });
    const due = total(bills.map(b => b.amount.mul(billsDueBetween(b, b.nextDueOn, end).length)));
    const savings = total(goals.filter(g => !g.telegram).map(g => Decimal.max(0,
      Decimal.min(g.monthly ?? 0, new Decimal(g.target).minus(g.saved ?? 0))))).plus(reservedSavings(memory).total);
    const reserved = total(plan?.allocations.map(a => a.amount) ?? []);
    const salary = plan?.salary ?? actual("INCOME");
    const remaining = salary.minus(actual("EXPENSE")).minus(due).minus(savings).minus(reserved);
    return { today, payday, start: iso(start), end: iso(end), days, salary: salary.toFixed(2), version: plan?.version,
      income: actual("INCOME").toFixed(2), spent: actual("EXPENSE").toFixed(2), due: due.toFixed(2), savings: savings.toFixed(2),
      allocations: plan?.allocations.map(a => ({ name: a.name, walletId: a.financialAccountId, amount: a.amount.toFixed(2) })) ?? [],
      reserved: reserved.toFixed(2), remaining: remaining.toFixed(2), daily: Decimal.max(0, remaining).div(days).toFixed(2, Decimal.ROUND_DOWN) };
  }, { isolationLevel: "RepeatableRead" });
}

function changed(count: number) {
  if (count !== 1) throw new Error("STALE");
}

async function editGoal(tx: Tx, userId: string, form: FormData, operation: string) {
  const telegram = form.get("source") === "telegram";
  const id = form.get("id");
  const { goals, memory, link } = await readGoals(tx, userId);
  const current = goals.find(g => g.id === id && g.telegram === telegram);
  if (operation !== "addGoal" && (!current || current.version !== billVersionSchema.parse(form.get("version")))) throw new Error("STALE");
  const optional = (key: string) => form.get(key) || undefined;
  const next: Fund | undefined = operation === "deleteGoal" ? undefined : operation === "deposit"
    ? parsedFund.parse({ name: current!.name, target: current!.target, monthly: current!.monthly,
      saved: new Decimal(current!.saved ?? 0).plus(moneySchema.parse(form.get("amount"))).toFixed(2) })
    : parsedFund.parse({ name: form.get("name"), target: form.get("target"), saved: optional("saved"), monthly: optional("monthly") });
  // Names identify goals within a source. A deposit only needs the reviewed ID and revision.
  if (next && operation !== "deposit" && goals.some(g => g.telegram === telegram &&
    (operation === "addGoal" || g !== current) && g.name.toLowerCase() === next.name.toLowerCase())) throw new Error("DUPLICATE");
  if (!telegram) {
    const financialAccountId = await selectWallet(tx, userId, formWallet(form));
    const where = { userId, id: current?.id, version: current?.version };
    if (!next) changed((await tx.savingsGoal.deleteMany({ where })).count);
    else if (operation === "addGoal") await tx.savingsGoal.create({ data: { userId, financialAccountId, ...next } });
    else changed((await tx.savingsGoal.updateMany({ where, data: { ...next, financialAccountId, monthly: next.monthly ?? null, saved: next.saved ?? null, version: { increment: 1 } } })).count);
    return;
  }
  if (form.get("walletId")) throw new WalletError();
  if (!link || link.id !== form.get("connection") || link.planningVersion !== billVersionSchema.parse(form.get("revision"))) throw new Error("STALE");
  const list = funds(memory);
  if (next && operation === "addGoal") {
    if (!memory.goal && (memory.saved || memory.monthly)) throw new Error("UNNAMED");
    if (list.length >= 8) throw new Error("LIMIT");
    list.push(next);
  } else if (next) list[Number(current!.id)] = next;
  else list.splice(Number(current!.id), 1);
  const profile = withFunds(memory, list);
  changed((await tx.telegramConnection.updateMany({
    where: { id: link.id, userId, planningVersion: link.planningVersion },
    data: { planningMemory: Object.keys(profile).length ? planningSchema.parse(profile) : Prisma.DbNull, planningVersion: { increment: 1 } },
  })).count);
}

export async function savePlanning(userId: string, form: FormData) {
  await authorize(userId, true);
  const field = (key: string) => form.get(key);
  const operation = z.enum(["addDebt", "editDebt", "split", "pay", "removePayment", "deleteDebt",
    "addGoal", "editGoal", "deposit", "deleteGoal", "salary", "deleteSalary", "renameTag", "removeTag"]).parse(field("operation"));
  return getDatabase().$transaction(async tx => {
    // Serialize this owner's web edits with Telegram's approval and unlink flow.
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
    if (["addGoal", "editGoal", "deleteGoal", "deposit"].includes(operation)) {
      await editGoal(tx, userId, form, operation);
      return;
    }
    if (operation === "salary" || operation === "deleteSalary") {
      const revision = field("version");
      if (operation === "deleteSalary") {
        changed((await tx.salaryPlan.deleteMany({ where: { userId, version: billVersionSchema.parse(revision) } })).count);
        return;
      }
      const salary = moneySchema.parse(field("salary"));
      const payday = z.coerce.number().int().min(1).max(31).parse(field("payday"));
      const amounts = form.getAll("reserve");
      const names = form.getAll("label");
      if (amounts.length !== names.length || names.length > 20) throw new Error("INVALID");
      const wallets = form.getAll("allocationWallet");
      const existing = await tx.salaryAllocation.findMany({ where: { userId } });
      // The original name is the owner's allocation key in this plan revision.
      // Carry it with the row through renames and removals, never by position or new name.
      const originals = form.getAll("originalLabel");
      if ((originals.length || existing.length) && originals.length !== names.length) throw new Error("STALE");
      const previous = new Map(existing.map(row => [row.name, row.financialAccountId]));
      const retained = originals.map(value => {
        if (value === "") return null;
        const key = shortName.parse(value);
        const id = previous.get(key);
        if (!previous.delete(key)) throw new Error("STALE");
        return id;
      });
      if (wallets.length && wallets.length !== names.length) throw new WalletError();
      const selected = await Promise.all(wallets.map(walletId =>
        selectWallet(tx, userId, { walletId: z.string().parse(walletId), walletVersion: billVersionSchema.parse(field("walletVersion")) })));
      const rows = names.flatMap((name, i) => name || amounts[i] ? [{
        userId, name: shortName.parse(name), amount: moneySchema.parse(amounts[i]),
        financialAccountId: selected.length ? selected[i] : retained[i],
      }] : []);
      if (revision === null) await tx.salaryPlan.create({ data: { userId, payday, salary } });
      else changed((await tx.salaryPlan.updateMany({ where: { userId, version: billVersionSchema.parse(revision) },
        data: { salary, payday, version: { increment: 1 } } })).count);
      await tx.salaryAllocation.deleteMany({ where: { userId } });
      if (rows.length) await tx.salaryAllocation.createMany({ data: rows });
      return;
    }
    if (operation === "renameTag" || operation === "removeTag") {
      const tag = tagSchema.parse(field("tag"));
      const next = operation === "renameTag" ? tagSchema.parse(field("name")) : null;
      const count = next
        ? await tx.$executeRaw`UPDATE "Transaction" SET "tags" = CASE WHEN ${next} = ANY("tags")
          THEN array_remove("tags", ${tag}::varchar) ELSE array_replace("tags", ${tag}::varchar, ${next}::varchar) END,
          "updatedAt" = GREATEST(now(), "updatedAt" + interval '1 millisecond') WHERE "userId" = ${userId} AND ${tag} = ANY("tags")`
        : await tx.$executeRaw`UPDATE "Transaction" SET "tags" = array_remove("tags", ${tag}::varchar),
          "updatedAt" = GREATEST(now(), "updatedAt" + interval '1 millisecond') WHERE "userId" = ${userId} AND ${tag} = ANY("tags")`;
      if (!count || next === tag || String(count) !== field("count")) throw new Error("STALE");
      return;
    }
    const financialAccountId = await selectWallet(tx, userId, formWallet(form), operation === "split" || operation === "pay" || operation === "addDebt");
    if (operation === "addDebt" || operation === "split" || operation === "editDebt") {
      const dueOn = field("dueOn") ? dateSchema.parse(field("dueOn")) : undefined;
      const openedOn = paymentDateSchema.parse(field("openedOn"));
      const note = z.string().trim().max(120).parse(field("note") ?? "");
      const reminder = field("reminder") === "on";
      const connection = reminder ? await tx.telegramConnection.findUnique({ where: { userId }, select: { id: true } }) : null;
      if (reminder && (!dueOn || !connection || connection.id !== field("connection"))) throw new Error("REMINDER");
      if (operation === "split") {
        const splitId = z.uuidv4().parse(field("splitId"));
        const guests = z.string().max(1300).parse(field("guests")).split(",").map(name => name.trim());
        const shares = splitShares(moneySchema.parse(field("amount")), guests);
        if (!note) throw new Error("INVALID");
        const categoryId = field("categoryId");
        if (categoryId) {
          const category = await tx.category.findFirstOrThrow({ where: { id: idSchema.parse(categoryId), userId, transactionType: "EXPENSE" } });
          await tx.transaction.create({ data: { userId, financialAccountId, type: "EXPENSE", amount: shares.own, description: note,
            categoryId: category.id, occurredOn: parseDate(openedOn) } });
        }
        const rows = shares.others.map(guest => debtInput.parse({ ...guest, receivable: true, openedOn, dueOn, note }));
        // Every guest ID uses the same preview UUID. A retry hits the primary key
        // and rolls back the entire split, including the optional expense.
        await tx.debt.createMany({ data: rows.map((row, index) => ({ ...row, id: `${splitId}-${index}`, userId, financialAccountId, reminderConnectionId: connection?.id,
          openedOn: parseDate(openedOn), dueOn: dueOn ? parseDate(dueOn) : null })) });
        return shares;
      }
      const row = debtInput.parse({ amount: field("amount"), person: field("person"), openedOn, dueOn, note,
        receivable: z.enum(["in", "out"]).parse(field("direction")) === "in" });
      if (operation === "addDebt") await createDebt(tx, userId, row, connection?.id, financialAccountId);
      else {
        const where = { id: idSchema.parse(field("id")), userId, version: billVersionSchema.parse(field("version")) };
        const original = await tx.debt.findFirstOrThrow({ where, include: { payments: { where: { userId } } } });
        if (original.payments.length && (row.receivable !== original.receivable || original.payments.some(p => iso(p.paidOn) < openedOn)
          || balance(original).plus(row.amount).lt(original.amount))) throw new Error("PAYMENTS");
        changed((await tx.debt.updateMany({ where, data: { ...row, financialAccountId, openedOn: parseDate(openedOn),
          dueOn: dueOn ? parseDate(dueOn) : null, reminderConnectionId: connection?.id ?? null, version: { increment: 1 } } })).count);
      }
      return;
    }
    const id = idSchema.parse(field("id"));
    const version = billVersionSchema.parse(field("version"));
    const where = { id, version, userId };
    if (operation === "deleteDebt") changed((await tx.debt.deleteMany({ where })).count);
    else if (operation === "removePayment") {
      changed((await tx.debt.updateMany({ where, data: { version: { increment: 1 } } })).count);
      changed((await tx.debtPayment.deleteMany({ where: { userId, debtId: id, id: idSchema.parse(field("paymentId")) } })).count);
    } else if (!await recordRepayment(tx, userId, id, version, moneySchema.parse(field("amount")), paymentDateSchema.parse(field("paidOn")), financialAccountId)) {
      throw new Error("PAYMENTS");
    }
  });
}
