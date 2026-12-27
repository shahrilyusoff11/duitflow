import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { getDatabase } from "@/lib/db";
import { authorize } from "./dal";
import { monthRange, parseDate, shiftMonth } from "./dates";
import { Decimal } from "./money";
import { literalMatch } from "./duplicates";
import { maxGroups, maxItems, summarizePlan, type MonthlyDraft } from "./monthly-draft";
import { idSchema, moneySchema, monthSchema, paymentDateSchema } from "./validation";
import { lockWalletOwner, selectWallet, walletFields } from "./wallet-core";
import { lockLedgerRecord } from "./bill-payments";

type Tx = Prisma.TransactionClient;
const name = (length: number) => z.string().trim().min(1).max(length).regex(/^[^\p{Cc}]+$/u);
const draftSchema = z.strictObject({
  salary: z.union([z.literal(""), moneySchema]),
  groups: z.array(z.strictObject({
    name: name(100), saving: z.boolean(), categoryId: idSchema.nullable(),
    items: z.array(z.strictObject({
      id: z.uuid().toLowerCase(), name: name(120), amount: moneySchema, paid: z.boolean(),
    })).min(1).max(maxItems),
  })).min(1).max(maxGroups),
}).refine(({ groups }) => {
  const ids = groups.flatMap(g => g.items.map(i => i.id));
  const categories = groups.flatMap(g => g.categoryId ? [g.categoryId] : []);
  return ids.length <= maxItems && new Set(ids).size === ids.length
    && new Set(categories).size === categories.length && groups.every(g => !g.saving || !g.categoryId);
});
const identity = { month: monthSchema, revision: z.uuid() };
const saveSchema = z.strictObject({ ...identity, revision: z.uuid().nullable(), draft: draftSchema,
  copiedRevision: z.uuid().optional() });
const itemKey = z.strictObject({ ...identity, itemId: z.uuid() });
const postSchema = z.discriminatedUnion("operation", [
  itemKey.extend({ operation: z.literal("create"), categoryId: idSchema, occurredOn: paymentDateSchema, ...walletFields }),
  itemKey.extend({ operation: z.literal("link"), transactionId: idSchema, updatedAt: z.iso.datetime() }),
  itemKey.extend({ operation: z.literal("unlink") }),
]);
const stale = () => { throw new Error("STALE"); };
const key = (userId: string, month: string) => ({ userId, period: monthRange(month).start });

async function readPlan(tx: Tx, userId: string, month: string) {
  const where = key(userId, month);
  const plan = await tx.monthlyPlan.findUnique({
    where: { userId_period: where },
    include: { groups: { where, orderBy: { position: "asc" },
      include: { items: { where, orderBy: { position: "asc" } } } } },
  });
  if (!plan) return null;
  const draft: MonthlyDraft = { salary: plan.salary?.toFixed(2) ?? "",
    groups: plan.groups.map(g => ({ name: g.name, saving: g.saving, categoryId: g.categoryId,
      items: g.items.map(i => ({ id: i.id, name: i.name, amount: i.amount.toFixed(2), paid: i.paid })) })) };
  const receipts = plan.groups.flatMap(g => g.items.flatMap(i => i.receiptId ? [{ itemId: i.id, id: i.receiptId }] : []));
  return { draft, receipts, revision: plan.revision };
}

function expenses(userId: string, month: string) {
  const { start, end } = monthRange(month);
  return { userId, type: "EXPENSE" as const, occurredOn: { gte: start, lt: end } };
}

export async function getMonthlyPlan(userId: string, period: string) {
  await authorize(userId);
  const month = monthSchema.parse(period);
  return getDatabase().$transaction(async tx => {
    const plan = await readPlan(tx, userId, month);
    const previous = !plan && month > "2000-01" ? await readPlan(tx, userId, shiftMonth(month, -1)) : null;
    const categories = await tx.category.findMany({ where: { userId, transactionType: "EXPENSE" },
      select: { id: true, name: true }, orderBy: { name: "asc" } });
    // Count a linked payment in its line's group, never again via a category.
    const ids = plan?.receipts.map(r => r.id) ?? [];
    const where = expenses(userId, month);
    const totals = await tx.transaction.groupBy({ by: ["categoryId"], where: { ...where, id: { notIn: ids } },
      _sum: { amount: true } });
    const linked = ids.length ? await tx.transaction.findMany({ where: { ...where, id: { in: ids } },
      select: { id: true, amount: true } }) : [];
    const sum = new Map(totals.map(t => [t.categoryId, t._sum.amount!.toFixed(2)]));
    const receipts = (plan?.receipts ?? []).map(r => ({ ...r,
      amount: linked.find(l => l.id === r.id)?.amount.toFixed(2) ?? null }));
    const totalSpent = [...sum.values(), ...linked.map(l => l.amount.toFixed(2))]
      .reduce((a, b) => a.plus(b), new Decimal(0)).toFixed(2);
    const spending = { categories: categories.map(c => ({ ...c, spent: sum.get(c.id) ?? "0.00" })), receipts };
    return { month, revision: plan?.revision ?? null, draft: plan?.draft ?? null,
      summary: plan ? summarizePlan(plan.draft, spending) : null,
      previous: previous ? { revision: previous.revision, draft: { salary: previous.draft.salary,
        groups: previous.draft.groups.map(g => ({ ...g, items: g.items.map(i => ({ ...i, id: crypto.randomUUID(), paid: false })) })) } } : null,
      ...spending, totalSpent };
  }, { isolationLevel: "RepeatableRead" });
}

export type MonthlyView = Awaited<ReturnType<typeof getMonthlyPlan>>;

export async function removeMonthlyPlan(userId: string, input: unknown) {
  await authorize(userId, true);
  const { month, revision } = z.strictObject(identity).parse(input);
  const result = await getDatabase().monthlyPlan.deleteMany({ where: { ...key(userId, month), revision } });
  if (!result.count) stale();
}

async function claim(tx: Tx, userId: string, month: string, revision: string) {
  const changed = await tx.monthlyPlan.updateMany({ where: { ...key(userId, month), revision },
    data: { revision: crypto.randomUUID() } });
  if (!changed.count) stale();
}

export async function saveMonthlyPlan(userId: string, input: unknown) {
  await authorize(userId, true);
  const { month, revision, draft, copiedRevision } = saveSchema.parse(input);
  const where = key(userId, month);
  const salary = draft.salary ? new Decimal(draft.salary) : null;
  return getDatabase().$transaction(async tx => {
    await lockWalletOwner(tx, userId);
    if (copiedRevision && (revision || month === "2000-01" || !await tx.monthlyPlan.findFirst({
      where: { ...key(userId, shiftMonth(month, -1)), revision: copiedRevision },
    }))) stale();
    if (revision) {
      await claim(tx, userId, month, revision);
      await tx.monthlyPlan.updateMany({ where, data: { salary } });
    } else {
      if (await tx.monthlyPlan.findFirst({ where })) stale();
      await tx.monthlyPlan.create({ data: { ...where, salary, revision: crypto.randomUUID() } });
    }
    const categories = draft.groups.flatMap(g => g.categoryId ? [g.categoryId] : []);
    if (categories.length && await tx.category.count({ where: {
      userId, id: { in: categories }, transactionType: "EXPENSE",
    } }) !== categories.length) stale();
    const linked = await tx.monthlyItem.findMany({ where: { ...where, receiptId: { not: null } } });
    const receipts = new Map(linked.map(i => [i.id, i.receiptId]));
    const lines = draft.groups.flatMap((g, groupIndex) => g.items.map((i, position) => {
      const receiptId = receipts.get(i.id) ?? null;
      if (receiptId && (g.saving || !i.paid)) stale();
      return { ...where, ...i, groupIndex, position, receiptId, amount: new Decimal(i.amount) };
    }));
    if (lines.filter(i => i.receiptId).length !== receipts.size) throw new Error("LINKED");
    await tx.monthlyGroup.deleteMany({ where });
    await tx.monthlyGroup.createMany({ data: draft.groups.map(({ name, saving, categoryId }, position) =>
      ({ ...where, name, saving, categoryId, position })) });
    await tx.monthlyItem.createMany({ data: lines });
  });
}

async function paymentItem(tx: Tx, userId: string, data: z.output<typeof itemKey>) {
  const item = await tx.monthlyItem.findFirst({ where: { ...key(userId, data.month), id: data.itemId,
    group: { saving: false, userId, plan: { userId, revision: data.revision } } } });
  if (!item) throw new Error("STALE");
  return item;
}

// Same-amount expenses are offered for review before making a new ledger entry.
export async function monthlyMatches(userId: string, input: unknown) {
  await authorize(userId);
  const data = itemKey.parse(input);
  return getDatabase().$transaction(async tx => {
    const item = await paymentItem(tx, userId, data);
    if (item.receiptId) stale();
    const rows = await tx.transaction.findMany({ where: { ...expenses(userId, data.month), amount: item.amount },
      orderBy: [{ occurredOn: "desc" }, { id: "desc" }], take: 50,
      select: { id: true, description: true, occurredOn: true, updatedAt: true } });
    const used = await tx.monthlyItem.findMany({ where: { userId, receiptId: { in: rows.map(r => r.id) } },
      select: { receiptId: true } });
    return rows.filter(r => !used.some(i => i.receiptId === r.id)).map(r => ({ id: r.id,
      description: r.description, date: r.occurredOn.toISOString().slice(0, 10), updatedAt: r.updatedAt.toISOString() }));
  });
}

export async function postMonthlyPayment(userId: string, input: unknown) {
  await authorize(userId, true);
  const data = postSchema.parse(input);
  await getDatabase().$transaction(async tx => {
    await lockWalletOwner(tx, userId);
    const item = await paymentItem(tx, userId, data);
    await claim(tx, userId, data.month, data.revision);
    if (!!item.receiptId !== (data.operation === "unlink")) stale();
    let receiptId: string | null = null;
    if (data.operation === "link") {
      const row = await lockLedgerRecord(tx, userId, data.transactionId);
      if (!row || row.type !== "EXPENSE" || !row.amount.eq(item.amount) || row.updatedAt.toISOString() !== data.updatedAt
        || row.occurredOn.toISOString().slice(0, 7) !== data.month) throw new Error("STALE");
      receiptId = row.id;
    } else if (data.operation === "create") {
      if (!data.occurredOn.startsWith(data.month + "-")) stale();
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
