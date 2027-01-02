import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { getDatabase } from "@/lib/db";
import { readGoalProgress, readGoals, readSalary } from "./insights";
import { funds, withFunds } from "@/lib/telegram/funds";
import { fundSchema, planningSchema, type Fund } from "@/lib/telegram/schemas";
import { sensitiveInput } from "@/lib/telegram/text";
import { authorize } from "./dal";
import { chatGoalId, recordSaving, reverseSaving, readSavingChoice } from "./saving-entry";
import { readIntegrated } from "./monthly-read";
import { activeBudgetMonth } from "./budget-cycles";
import { parseDate, todayInMalaysia } from "./dates";
import { balance, createDebt, debtInput, recordRepayment, shortName, splitShares } from "./debts";
import { formWallet, selectWallet, WalletError, zeroOrMoney } from "./wallet-core";
import { isPartialStart, pendingPayday, readBalanceWindow } from "./payday-balance";
import { Decimal } from "./money";
import { billVersionSchema, dateSchema, idSchema, moneySchema, monthSchema, paymentDateSchema, tagSchema } from "./validation";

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

export async function getGoals(userId: string) {
  await authorize(userId);
  return getDatabase().$transaction(async tx => {
    const goals = await readGoalProgress(tx, userId);
    const select = { revision: true, goalId: true, amount: true, createdAt: true };
    const monthly = await tx.surplusContribution.findMany({ where: { userId }, select: { ...select, period: true } });
    const payday = await tx.paydayDecision.findMany({ where: { userId, choice: "goal" }, select: { ...select, payday: true } });
    const history = [
      ...monthly.map(row => ({ ...row, month: iso(row.period).slice(0, 7), payday: false })),
      ...payday.map(row => ({ ...row, month: iso(row.payday).slice(0, 7), payday: true })),
    ].sort((a,b) => b.month.localeCompare(a.month) || b.createdAt.getTime() - a.createdAt.getTime());
    const names = new Map(goals.rows.map(g => [
      g.telegram ? chatGoalId(goals.connection!, g.name) : g.id, g.name,
    ]));
    const entries=await tx.savingEntry.findMany({where:{userId},orderBy:[{day:"desc"},{createdAt:"desc"}],take:100});
    const transfers=await tx.walletMovement.findMany({where:{userId,fromId:{not:null},toId:{not:null},saving:null,
      user:{walletsEnabled:true}},orderBy:{createdAt:"desc"},take:50,include:{from:{select:{name:true}},to:{select:{name:true}}}});
    return { ...goals, entries:entries.map(e=>({id:e.id,label:e.goalId?names.get(e.goalId)??e.label:e.label,
      amount:e.amount.toFixed(2),day:iso(e.day),wallet:!!e.movementId,reused:e.reused})),
      transfers:transfers.map(m=>({id:m.id,label:m.from!.name+" → "+m.to!.name,day:iso(m.occurredOn),amount:m.amount.toFixed(2)})), surplusHistory: history.map(row => ({
      id: row.revision, month: row.month, payday: row.payday, name: row.goalId ? names.get(row.goalId) : undefined,
      telegram: !!row.goalId?.startsWith("tg:"), amount: row.amount.toFixed(2),
    })) };
  }, { isolationLevel: "RepeatableRead" });
}

export async function getSalary(userId: string, today = todayInMalaysia(), month?: string) {
  await authorize(userId);
  return getDatabase().$transaction(async tx => {
    const { estimate, expiredRevision, partial, expired } = await readBalanceWindow(tx, userId, today);
    const active = month ? monthSchema.parse(month) : await activeBudgetMonth(tx, userId, today);
    return { ...await readSalary(tx, userId, today), paydayBalance: estimate,
      pendingSurplus: !!expired && !!await pendingPayday(tx, userId, today),
      integrated: active ? await readIntegrated(tx, userId, active, today) : null,
      afterPayday: expiredRevision && partial ? { revision: expiredRevision, ...partial } : null };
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
  if (operation === "deposit" && current) {
    const goalId = telegram ? chatGoalId(link!.id, current.name) : current.id;
    await recordSaving(tx,userId,goalId,current.name,moneySchema.parse(form.get("amount")),
      todayInMalaysia(),readSavingChoice(form));
  }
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
    "addGoal", "editGoal", "deposit", "deleteGoal", "salary", "deleteSalary", "paydayBalance", "deletePaydayBalance",
    "newSaving","reverseSaving","renameTag", "removeTag"]).parse(field("operation"));
  return getDatabase().$transaction(async tx => {
    // Serialize this owner's web edits with Telegram's approval and unlink flow.
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
    if(operation==="newSaving"){
      const id=z.uuid().parse(field("savingId"));
      await recordSaving(tx,userId,null,shortName.parse(field("label")),moneySchema.parse(field("amount")),
        paymentDateSchema.parse(field("day")),{...readSavingChoice(form),savingId:id});
      return;
    }
    if(operation==="reverseSaving"){
      await reverseSaving(tx,userId,z.uuid().parse(field("id")));
      return;
    }
    if (["addGoal", "editGoal", "deleteGoal", "deposit"].includes(operation)) {
      await editGoal(tx, userId, form, operation);
      return;
    }
    if (operation === "paydayBalance" || operation === "deletePaydayBalance") {
      const today = todayInMalaysia();
      if (field("today") !== today) throw new Error("STALE");
      const startsOn = parseDate(today);
      const current = await tx.paydayBalance.findUnique({ where: { userId } });
      if (current && current.payday <= startsOn && await pendingPayday(tx, userId, today)) throw new Error("PENDING_PAYDAY");
      const active = current && (current.payday > startsOn || isPartialStart(current.startsOn, today));
      if ((active ? current.revision : null) !== field("id")) throw new Error("STALE");
      if (operation === "deletePaydayBalance" && !active) throw new Error("STALE");
      // Replacing the snapshot resets its timestamp and revision in the same transaction.
      if (current) changed((await tx.paydayBalance.deleteMany({ where: { userId, revision: current.revision } })).count);
      if (operation === "deletePaydayBalance") return;
      const payday = parseDate(dateSchema.parse(field("nextPayday")));
      if (payday <= startsOn) throw new Error("PAYDAY");
      const opening = zeroOrMoney.parse(field("opening"));
      const reserved = zeroOrMoney.parse(field("reserved") || "0");
      await tx.paydayBalance.create({ data: { userId, startsOn, payday,
        opening: opening === "0.00" ? null : opening, reserved: reserved === "0.00" ? null : reserved } });
      return;
    }
    if (operation === "salary" || operation === "deleteSalary") {
      const revision = field("version");
      const salary = operation === "deleteSalary" ? null : moneySchema.parse(field("salary"));
      // Legacy plans once followed the template implicitly. Preserve their
      // previous projection when replacing or deleting the regular salary.
      const old = await tx.salaryPlan.findUnique({ where: { userId }, select: { salary: true } });
      if (salary === null || !old || !old.salary.eq(salary)) {
        await tx.$executeRaw`UPDATE "MonthlyPlan"
          SET "salary" = ${old?.salary.toFixed(2) ?? null}::decimal, "inheritSalary" = false, "revision" = gen_random_uuid()
          WHERE "userId" = ${userId} AND "inheritSalary" AND "salary" IS NULL`;
      }
      if (salary === null) {
        changed((await tx.salaryPlan.deleteMany({ where: { userId, version: billVersionSchema.parse(revision) } })).count);
        return;
      }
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
