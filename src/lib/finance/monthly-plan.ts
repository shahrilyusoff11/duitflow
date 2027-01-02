import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { getDatabase } from "@/lib/db";
import { savingFields } from "./saving-entry";
import { linkKey, projectMonth } from "./monthly-projection";
import { creditGoal, monthlyGoals, monthlyTargets, postSource } from "./monthly-sources";
import { expenses, monthlyActivity, readIntegrated, readPlan } from "./monthly-read";
import { authorize } from "./dal";
import { monthRange, parseDate, shiftMonth, todayInMalaysia } from "./dates";
import { Decimal } from "./money";
import { literalMatch } from "./duplicates";
import { maxGroups, maxItems, summarizePlan } from "./monthly-draft";
import { dateSchema, idSchema, moneySchema, monthSchema, paymentDateSchema, settlementFields } from "./validation";
import { lockWalletOwner, selectWallet, walletFields } from "./wallet-core";
import { lockLedgerRecord } from "./bill-payments";
import { createDraftSources, newSource } from "./monthly-create";
import { pendingPayday } from "./payday-balance";
import { activeBudgetMonth, alignCycle, cycleContext, cycleFields } from "./budget-cycles";
import { calendarPeriod, inPeriod, isoDay, storedCycle, validCycle } from "./budget-period";

type Tx = Prisma.TransactionClient;
const name = (length: number) => z.string().trim().min(1).max(length).regex(/^[^\p{Cc}]+$/u);
const cycleSchema = z.strictObject({ start: dateSchema, end: dateSchema });
const reviewed = z.strictObject({ before: z.uuid().optional(), after: z.uuid().optional(), opening: z.uuid().optional() }).optional();
const draftSchema = z.strictObject({
  cycle: cycleSchema.optional(),
  integrated: z.boolean().default(false),
  salary: z.union([z.literal(""), moneySchema]),
  groups: z.array(z.strictObject({
    name: z.string().trim().max(100), saving: z.boolean(), categoryId: idSchema.nullable(), ungrouped: z.literal(true).optional(),
    items: z.array(z.strictObject({
      spendingType: z.enum(["fixed","flexible"]).optional(),
      saving: z.boolean().optional(), create: newSource.optional(),
      link: z.strictObject({ kind: z.enum(["category", "bill", "debt", "goal"]), id: idSchema }).optional(),
      id: z.uuid().toLowerCase(), name: name(120), amount: moneySchema, paid: z.boolean(),
    })).min(1).max(maxItems),
  })).min(1).max(maxGroups + 1),
}).refine(({ groups }) => {
  const ids = groups.flatMap(g => g.items.map(i => i.id));
  const categories = groups.flatMap(g => g.categoryId ? [g.categoryId] : []);
  return groups.filter(g => !g.ungrouped).length <= maxGroups &&
    groups.every((g, index) => g.ungrouped ? index === 0 && !g.name && !g.saving && !g.categoryId : name(100).safeParse(g.name).success)
    && ids.length <= maxItems && new Set(ids).size === ids.length
    && new Set(categories).size === categories.length && groups.every(g => !g.saving || !g.categoryId);
});
const identity = { month: monthSchema, revision: z.uuid() };
const saveSchema = z.strictObject({ ...identity, revision: z.uuid().nullable(), draft: draftSchema,
  copiedRevision: z.uuid().optional(), reviewed });
const itemKey = z.strictObject({ ...identity, itemId: z.uuid() });
const postSchema = z.discriminatedUnion("operation", [
  itemKey.extend({ operation: z.literal("source"), ...settlementFields, ...savingFields, amount: moneySchema, occurredOn: paymentDateSchema,
    sourceVersion: z.number().int().nonnegative(), ...walletFields }),
  itemKey.extend({ operation: z.literal("create"), categoryId: idSchema, occurredOn: paymentDateSchema, ...walletFields }),
  itemKey.extend({ operation: z.literal("link"), transactionId: idSchema, updatedAt: z.iso.datetime() }),
  itemKey.extend({ operation: z.literal("unlink") }),
]);
const stale = () => { throw new Error("STALE"); };
const key = (userId: string, month: string) => ({ userId, period: monthRange(month).start });

export async function getMonthlyPlan(userId: string, period: string, activeDay?: string, preview?: unknown) {
  await authorize(userId);
  const label = monthSchema.parse(period);
  const override = cycleSchema.nullable().optional().parse(preview);
  if (override && !validCycle(label, override)) throw new Error("CYCLE_DATES");
  return getDatabase().$transaction(async tx => {
    const month = activeDay ? await activeBudgetMonth(tx, userId, activeDay) ?? label : label;
    const plan = await readPlan(tx, userId, month);
    const context = await cycleContext(tx, userId, month);
    const previous = !plan && month > "2000-01" ? await readPlan(tx, userId, shiftMonth(month, -1)) : null;
    const categories = await tx.category.findMany({ where: { userId, transactionType: "EXPENSE" },
      select: { id: true, name: true }, orderBy: { name: "asc" } });
    const cycle = override === undefined ? (plan?.draft.integrated ? plan.draft.cycle : undefined) : override;
    const activity = await monthlyActivity(tx, userId, month, plan?.receipts ?? [], plan, cycle);
    const { receipts } = activity;
    const sum = new Map<string, string>();
    let total = new Decimal(0);
    for (const row of activity.expenses) {
      sum.set(row.categoryId, new Decimal(sum.get(row.categoryId) ?? 0).plus(row.amount).toFixed(2));
      total = total.plus(row.amount);
    }
    const totalSpent = activity.cashExpenses ?? receipts.reduce((n, r) => n.plus(r.amount ?? 0), total).toFixed(2);
    const targets = await monthlyTargets(tx, userId, month, cycle ?? undefined);
    const spending = { categories: categories.map(c => ({ ...c, spent: sum.get(c.id) ?? "0.00" })), receipts };
    return { month, activity, targets, context, projection: plan?.draft.integrated ? projectMonth(plan.draft, activity) : null,
      revision: plan?.revision ?? null, draft: plan?.draft ?? null,
      summary: plan ? summarizePlan(plan.draft, spending) : null,
      previous: previous ? { revision: previous.revision, draft: { integrated: previous.draft.integrated, salary: previous.draft.salary,
        groups: previous.draft.groups.map(g => ({ ...g, items: g.items.map(i => ({ ...i, id: crypto.randomUUID(), paid: false })) })) } } : null,
      ...spending, totalSpent };
  }, { timeout: 15000, isolationLevel: "RepeatableRead" });
}

export type MonthlyView = Awaited<ReturnType<typeof getMonthlyPlan>>;

export async function monthlyHistory(userId: string) {
  await authorize(userId);
  const plans = await getDatabase().monthlyPlan.findMany({
    where: { userId }, orderBy: { period: "desc" },
    select: { period: true, cycleStart: true, cycleEnd: true, integrated: true, closeChoice: true, _count: { select: { items: { where: { userId } } } } },
  });
  return plans.map(p => ({ month: p.period.toISOString().slice(0, 7), integrated: p.integrated,
    cycle: p.integrated ? storedCycle(p) : undefined, closed: !!p.closeChoice, count: p._count.items }));
}

export async function removeMonthlyPlan(userId: string, input: unknown) {
  await authorize(userId, true);
  const { month, revision } = z.strictObject(identity).parse(input);
  const result = await getDatabase().monthlyPlan.deleteMany({ where: { ...key(userId, month), revision, closeChoice: null } });
  if (!result.count) stale();
}

const paydayReview = { revision: z.uuid(), amount: z.string().regex(/^\d{1,10}\.\d{2}$/) };
const paydayChoice = z.discriminatedUnion("choice", [
  z.strictObject({ ...paydayReview, choice: z.literal("wallet") }),
  z.strictObject({ ...paydayReview, choice: z.literal("budget"), budgetRevision: z.uuid() }),
  z.strictObject({ ...paydayReview, choice: z.literal("goal"), goalId: idSchema, version: z.number().int().nonnegative() }),
]);

export async function decidePayday(userId: string, input: unknown) {
  await authorize(userId, true);
  const decision = paydayChoice.parse(input);
  await getDatabase().$transaction(async tx => {
    await lockWalletOwner(tx, userId);
    const pending = await pendingPayday(tx, userId, todayInMalaysia());
    if (!pending || decision.revision !== pending.revision || decision.amount !== pending.amount) throw new Error("STALE");
    const { revision, amount, payday } = pending;
    if (decision.choice === "budget") {
      // Bind the allocation to the payday month, even if reviewed next month.
      const label = await activeBudgetMonth(tx, userId, payday);
      if (!label) throw new Error("STALE");
      const result = await tx.monthlyPlan.updateMany({
        where: { ...key(userId, label), integrated: true, closeChoice: null, revision: decision.budgetRevision },
        data: { revision: crypto.randomUUID() },
      });
      if (!result.count) stale();
    } else if (decision.choice === "goal") {
      const goal = (await monthlyGoals(tx, userId)).find(g => g.id === decision.goalId);
      if (!goal || goal.version !== decision.version) throw new Error("STALE");
      if (new Decimal(amount).gt(goal.available)) throw new Error("GOAL_LIMIT");
      // These funds predate the salary. Keep the regular monthly savings target intact.
      await creditGoal(tx, userId, goal, amount);
    }
    await tx.paydayDecision.create({ data: {
      userId, revision, amount, payday: parseDate(payday), choice: decision.choice,
      includedIncome: decision.choice === "budget" && pending.includedIncome !== "0.00" ? pending.includedIncome : null,
      goalId: decision.choice === "goal" ? decision.goalId : null,
    } });
  }, { isolationLevel: "Serializable", timeout: 15000 });
}

export async function closeMonth(userId: string, input: unknown) {
  await authorize(userId, true);
  const { month, revision, choice, amount, deposit } = z.strictObject({
    ...identity,
    choice: z.enum(["carry","save","free","reopen"]),
    amount: z.string().regex(/^\d{1,10}\.\d{2}$/),
    deposit: z.strictObject({
      goalId: idSchema, version: z.number().int().nonnegative(), amount: moneySchema,
    }).optional(),
  }).parse(input);
  if (deposit && choice !== "free" && choice !== "carry") stale();
  await getDatabase().$transaction(async tx => {
    await lockWalletOwner(tx, userId);
    const current = await tx.monthlyPlan.findFirst({ where: { ...key(userId,month), revision, integrated: true } });
    if (!current || !!current.closeChoice !== (choice === "reopen")) stale();
    if ((current?.cycleEnd ? isoDay(current.cycleEnd) : calendarPeriod(month).end) > todayInMalaysia()) stale();
    if (month < "2100-12" && await tx.monthlyPlan.findFirst({ where: {
      ...key(userId,shiftMonth(month,1)), closeChoice: { not: null } } })) throw new Error("CLOSED");
    const snapshot = await readIntegrated(tx,userId,month);
    if (!snapshot || snapshot.closable !== amount) throw new Error("STALE");
    const remaining = new Decimal(snapshot.closable).minus(deposit?.amount ?? 0);
    if (remaining.lt(0)) throw new Error("SURPLUS_LIMIT");
    if (deposit) {
      const goal = (await monthlyGoals(tx, userId)).find(g => g.id === deposit.goalId);
      if (!goal || goal.version !== deposit.version) throw new Error("STALE");
      if (new Decimal(deposit.amount).gt(goal.available)) throw new Error("GOAL_LIMIT");
      await creditGoal(tx, userId, goal, deposit.amount);
      await tx.surplusContribution.create({ data: {
        ...key(userId, month), revision, goalId: goal.id, amount: new Decimal(deposit.amount),
      } });
    }
    const result = await tx.monthlyPlan.updateMany({ where: { ...key(userId,month), revision },
      data: { revision: crypto.randomUUID(), closeChoice: choice === "reopen" ? null : remaining.isZero() ? "free" : choice,
        closeAmount: choice === "reopen" ? null : remaining } });
    if (!result.count) stale();
  }, { isolationLevel: "Serializable", timeout: 15000 });
}

async function claim(tx: Tx, userId: string, month: string, revision: string) {
  const changed = await tx.monthlyPlan.updateMany({ where: { ...key(userId, month), revision },
    data: { revision: crypto.randomUUID() } });
  if (!changed.count) stale();
}

// Date-only changes never rewrite items, receipt links or source records.
export async function updateCycle(userId: string, input: unknown) {
  await authorize(userId, true);
  const data = z.strictObject({ ...identity, cycle: cycleSchema.nullable(), reviewed }).parse(input);
  await getDatabase().$transaction(async tx => {
    await lockWalletOwner(tx, userId);
    const where = { ...key(userId, data.month), revision: data.revision, integrated: true, closeChoice: null };
    const current = await tx.monthlyPlan.findFirst({ where });
    if (!current) throw new Error("STALE");
    const next = data.cycle ?? undefined;
    await alignCycle(tx, userId, data.month, storedCycle(current), next, data.reviewed);
    const changed = await tx.monthlyPlan.updateMany({ where, data: { ...cycleFields(next), revision: crypto.randomUUID() } });
    if (!changed.count) stale();
  }, { timeout: 15000 });
}

export async function saveMonthlyPlan(userId: string, input: unknown) {
  await authorize(userId, true);
  const { month, revision, draft, copiedRevision, reviewed } = saveSchema.parse(input);
  if (draft.cycle && !validCycle(month, draft.cycle)) throw new Error("CYCLE_DATES");
  const where = key(userId, month);
  const salary = draft.salary ? new Decimal(draft.salary) : null;
  return getDatabase().$transaction(async tx => {
    await lockWalletOwner(tx, userId);
    if (copiedRevision && (revision || month === "2000-01" || !await tx.monthlyPlan.findFirst({
      where: { ...key(userId, shiftMonth(month, -1)), revision: copiedRevision },
    }))) stale();
    const existing = await tx.monthlyPlan.findFirst({ where });
    if (existing?.closeChoice) throw new Error("CLOSED");
    if ((existing?.revision ?? null) !== revision) stale();
    const old = existing?.integrated ? storedCycle(existing) : undefined;
    if (draft.integrated && (!existing?.integrated || old?.start !== draft.cycle?.start || old?.end !== draft.cycle?.end)) {
      await alignCycle(tx, userId, month, old, draft.cycle, reviewed);
    }
    const fields = { salary, inheritSalary: !salary && !!existing?.inheritSalary, integrated: draft.integrated, ...cycleFields(draft.cycle) };
    if (revision) {
      await claim(tx, userId, month, revision);
      await tx.monthlyPlan.updateMany({ where, data: fields });
    } else {
      await tx.monthlyPlan.create({ data: { ...where, ...fields, revision: crypto.randomUUID() } });
    }
    await createDraftSources(tx, userId, month, draft);
    const links = draft.groups.flatMap(g => g.items.flatMap(i => i.link ? [i.link] : []));
    const sources = links.filter(l => l.kind !== "category");
    const keys = sources.map(linkKey);
    if (keys.length !== new Set(keys).size) throw new Error("LINK_CONFLICT");
    const categories = new Set([
      ...draft.groups.flatMap(g => g.categoryId ? [g.categoryId] : []),
      ...links.flatMap(l => l.kind === "category" ? [l.id] : []),
    ]);
    const targets = sources.length ? await monthlyTargets(tx, userId) : [];
    if (sources.some(l => !targets.some(o => linkKey(o) === linkKey(l)))) stale();
    if (categories.size && await tx.category.count({ where: {
      userId, id: { in: [...categories] }, transactionType: "EXPENSE",
    } }) !== categories.size) stale();
    const linked = await tx.monthlyItem.findMany({ where: { ...where, receiptId: { not: null } } });
    const receipts = new Map(linked.map(i => [i.id, i.receiptId]));
    const bills = links.filter(l => l.kind === "bill").map(l => l.id);
    if (bills.length && linked.length && await tx.transaction.findFirst({ where: {
      userId, id: { in: linked.map(i => i.receiptId!) }, billId: { in: bills },
    } })) throw new Error("LINK_CONFLICT");
    const named = draft.groups.filter(g => !g.ungrouped);
    const lines = draft.groups.flatMap(g => g.items.map((i, position) => {
      const receiptId = receipts.get(i.id) ?? null;
      const saving = i.saving ?? g.saving;
      if (receiptId && (saving || !i.paid)) stale();
      const link = i.link;
      if (link && ((link.kind === "goal") !== saving || (receiptId && link.kind !== "category"))) stale();
      return { ...where, id: i.id, name: i.name, paid: i.paid, saving, spendingType: i.spendingType,
        groupIndex: g.ungrouped ? null : named.indexOf(g), position, receiptId, amount: new Decimal(i.amount),
        linkKind: link?.kind ?? null, linkId: link?.id ?? null };
    }));
    if (lines.filter(i => i.receiptId).length !== receipts.size) throw new Error("LINKED");
    await tx.monthlyItem.deleteMany({ where });
    await tx.monthlyGroup.deleteMany({ where });
    if (named.length) await tx.monthlyGroup.createMany({ data: named.map(({ name, saving, categoryId }, position) =>
      ({ ...where, name, saving, categoryId, position })) });
    await tx.monthlyItem.createMany({ data: lines });
    if (existing) await tx.monthlyCategoryLimit.deleteMany({
      where: { ...where, ...(categories.size && { categoryId: { notIn: [...categories] } }) },
    });
  }, { timeout: 15000 });
}

async function paymentItem(tx: Tx, userId: string, data: z.output<typeof itemKey>) {
  const item = await tx.monthlyItem.findFirst({ where: { ...key(userId, data.month), id: data.itemId,
    plan: { userId, revision: data.revision, closeChoice: null } },
    include: { group: { select: { categoryId: true, saving: true } }, plan: { select: { integrated: true, cycleStart: true, cycleEnd: true } } } });
  if (!item) throw new Error("STALE");
  return { ...item, saving: item.saving ?? item.group?.saving ?? false, cycle: item.plan.integrated ? storedCycle(item.plan) : undefined };
}

// Dashboard edits are deliberately narrow. Keep the existing source, position,
// checklist and any linked ledger entry intact.
export async function editMonthlyItem(userId: string, input: unknown) {
  await authorize(userId, true);
  const data = itemKey.extend({ name: name(120), amount: moneySchema }).parse(input);
  await getDatabase().$transaction(async tx => {
    await lockWalletOwner(tx, userId);
    const item = await paymentItem(tx, userId, data);
    if (!item.plan.integrated) stale();
    await claim(tx, userId, data.month, data.revision);
    const updated = await tx.monthlyItem.updateMany({
      where: { ...key(userId, data.month), id: data.itemId },
      data: { name: data.name, amount: new Decimal(data.amount) },
    });
    if (updated.count !== 1) stale();
  });
}

export async function monthlyPaymentSource(userId: string, input: unknown) {
  await authorize(userId);
  const data = itemKey.parse(input);
  return getDatabase().$transaction(async tx => {
    const item = await paymentItem(tx, userId, data);
    if (!item.plan.integrated || item.receiptId || !item.linkKind || item.linkKind === "category") stale();
    const target = (await monthlyTargets(tx, userId)).find(t => t.kind === item.linkKind && t.id === item.linkId);
    if (!target) throw new Error("STALE");
    return target;
  }, { isolationLevel: "RepeatableRead", timeout: 15000 });
}

// Same-amount expenses are offered for review before making a new ledger entry.
export async function monthlyMatches(userId: string, input: unknown) {
  await authorize(userId);
  const data = itemKey.parse(input);
  return getDatabase().$transaction(async tx => {
    const item = await paymentItem(tx, userId, data);
    if (item.receiptId || item.saving || item.linkKind && item.linkKind !== "category") stale();
    const bills = await tx.monthlyItem.findMany({ where: { ...key(userId, data.month), linkKind: "bill" }, select: { linkId: true } });
    const rows = await tx.transaction.findMany({ where: { ...expenses(userId, data.month, item.cycle), amount: item.amount },
      orderBy: [{ occurredOn: "desc" }, { id: "desc" }], take: 50,
      select: { id: true, billId: true, description: true, occurredOn: true, updatedAt: true } });
    const used = await tx.monthlyItem.findMany({ where: { userId, receiptId: { in: rows.map(r => r.id) } },
      select: { receiptId: true } });
    return rows.filter(r => !used.some(i => i.receiptId === r.id) && !bills.some(b => b.linkId === r.billId)).map(r => ({ id: r.id,
      description: r.description, date: r.occurredOn.toISOString().slice(0, 10), updatedAt: r.updatedAt.toISOString() }));
  });
}

export async function postMonthlyPayment(userId: string, input: unknown) {
  await authorize(userId, true);
  const data = postSchema.parse(input);
  await getDatabase().$transaction(async tx => {
    await lockWalletOwner(tx, userId);
    const item = await paymentItem(tx, userId, data);
    const range = item.cycle ?? calendarPeriod(data.month);
    if (data.operation === "source") {
      if (!item.plan.integrated || item.receiptId || (item.linkKind !== "bill" && !inPeriod(range, data.occurredOn))) stale();
      const target = (await monthlyTargets(tx, userId)).find(t => t.kind === item.linkKind && t.id === item.linkId);
      if (!target || (target.kind === "bill" && !inPeriod(range, target.due)) || target.version !== data.sourceVersion) throw new Error("STALE");
      const projection = await readIntegrated(tx, userId, data.month);
      const line = projection?.groups.flatMap(g => g.items).find(i => i.id === item.id);
      if (!line || line.checked || (target.kind !== "bill" && new Decimal(data.amount).gt(line.left))) stale();
      const wallet = target.kind === "goal" ? undefined : await selectWallet(tx, userId, data, true);
      await claim(tx, userId, data.month, data.revision);
      await postSource(tx, userId, target, data.occurredOn, data.amount, wallet, { settlement: data.settlement, reviewedMatch: data.reviewedMatch }, data);
      return;
    }
    if (item.saving || (item.linkKind && item.linkKind !== "category")) stale();
    if (data.operation !== "unlink" && item.plan.integrated && (item.linkKind || item.group?.categoryId)) stale();
    await claim(tx, userId, data.month, data.revision);
    if (!!item.receiptId !== (data.operation === "unlink")) stale();
    let receiptId: string | null = null;
    if (data.operation === "link") {
      const row = await lockLedgerRecord(tx, userId, data.transactionId);
      if (!row || row.type !== "EXPENSE" || !row.amount.eq(item.amount) || row.updatedAt.toISOString() !== data.updatedAt
        || !inPeriod(range, isoDay(row.occurredOn))) throw new Error("STALE");
      if (row.billId && await tx.monthlyItem.findFirst({ where: { ...key(userId, data.month),
        linkKind: "bill", linkId: row.billId } })) throw new Error("LINK_CONFLICT");
      receiptId = row.id;
    } else if (data.operation === "create") {
      if (!inPeriod(range, data.occurredOn)) stale();
      const financialAccountId = await selectWallet(tx, userId, data, true);
      const categoryId = data.categoryId;
      if (!await tx.category.findFirst({ where: { id: categoryId, userId, transactionType: "EXPENSE" } })) stale();
      const occurredOn = parseDate(data.occurredOn);
      const fields = { userId, type: "EXPENSE" as const, occurredOn, amount: item.amount };
      if (await tx.transaction.findFirst({ where: { ...fields, description: literalMatch(item.name),
        ...(financialAccountId ? { financialAccountId } : {}) } })) throw new Error("DUPLICATE");
      const record = await tx.transaction.create({ data: {
        ...fields, source: "WEB", description: item.name, categoryId, financialAccountId,
      }, select: { id: true } });
      receiptId = record.id;
    }
    const updated = await tx.monthlyItem.updateMany({ where: { ...key(userId, data.month), id: item.id },
      data: { receiptId, paid: receiptId !== null } });
    if (!updated.count) stale();
  });
}
