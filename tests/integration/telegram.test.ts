import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { createTestDatabase } from "../helpers/database";
import { fixtureSessionCookie } from "../helpers/session-cookie";
import { createAuth, type DuitFlowAuth } from "../../src/lib/auth/create-auth";
import { Prisma, type PrismaClient } from "../../src/generated/prisma/client";

const context = vi.hoisted(() => ({ requestHeaders: new Headers(), auth: undefined as DuitFlowAuth | undefined, database: undefined as PrismaClient | undefined }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => context.requestHeaders, cookies: async () => new Map([["duitflow-language",{value:"ms"}]]) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getAuth: () => context.auth }));
vi.mock("@/lib/db", () => ({ getDatabase: () => context.database }));
vi.mock("@/lib/telegram/transport", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../src/lib/telegram/transport")>(),
  sendPhoto: vi.fn(async () => undefined), sendMessage: vi.fn(async () => undefined), answerCallbackQuery: vi.fn(async () => undefined),
}));

import * as telegram from "../../src/lib/telegram/dal";
import { sendPhoto, sendMessage, answerCallbackQuery, TelegramTransportError } from "../../src/lib/telegram/transport";
import { POST } from "../../src/app/api/telegram/webhook/route";
import { GET as runCron } from "../../src/app/api/telegram/notifications/route";
import { mutateTelegram } from "../../src/app/(protected)/settings/actions";
import * as updateState from "../../src/lib/telegram/state";
import { getMonthlyPlan, saveMonthlyPlan } from "../../src/lib/finance/monthly-plan";
import { parseDate, shiftMonth, todayInMalaysia } from "../../src/lib/finance/dates";
import { listBills, recordBillPayment } from "../../src/lib/finance/dal";
import { runTelegramNotifications } from "../../src/lib/telegram/notifications";
import { buildReview } from "../../src/lib/telegram/review";

const environment = {
  BETTER_AUTH_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "synthetic-telegram-secret-at-least-32-characters",
  GITHUB_CLIENT_ID: "synthetic-client", GITHUB_CLIENT_SECRET: "synthetic-secret",
  TELEGRAM_BOT_TOKEN: "123456:synthetic-telegram-token-longer-than-twenty",
  TELEGRAM_WEBHOOK_SECRET: "synthetic-telegram-webhook-secret-longer-than32", TELEGRAM_BOT_USERNAME: "DuitFlowTestBot",
};
let db: Awaited<ReturnType<typeof createTestDatabase>>;
let alice: string, bob: string, food: string, income: string, foreignCategory: string;
const sender = "123456789";
const foreignSender = "987654321";
async function signIn(userId: string) {
  const session = await db.prisma.session.create({ data: { userId, token: crypto.randomUUID(), expiresAt: new Date(Date.now() + 3600000) } });
  context.requestHeaders = new Headers({ cookie: fixtureSessionCookie(session.token, environment.BETTER_AUTH_SECRET) });
}
const proposal = (categoryId: string, amount = "12.50") => ({ transactions: [{ categoryId, amount, occurredOn: "2026-11-01", type: "EXPENSE", description: "Synthetic meal" }] });
async function directTurns(userId = alice) {
  const { id: connectionId } = await db.prisma.telegramConnection.findUniqueOrThrow({ where: { userId } });
  let updateId = 0;
  return () => ({ connectionId, updateId: ++updateId });
}
async function connect() {
  const issued = await telegram.createLinkToken(alice);
  const challenge = await telegram.redeemLinkToken(issued.token, sender);
  if (typeof challenge === "string") throw new Error(challenge);
  expect(await telegram.confirmTelegramLink(alice, challenge.code)).toBe(true);
  expect((await telegram.resolveTelegramUser(sender))?.language).toBe("en");
  // The established conversation cases exercise Malay replies.
  await db.prisma.telegramConnection.update({where:{userId:alice},data:{planningMemory:Prisma.DbNull}});
}

beforeAll(async () => {
  db = await createTestDatabase();
  Object.entries(environment).forEach(([key, value]) => vi.stubEnv(key, value));
  vi.stubEnv("AI_PROVIDER", "deterministic");
  vi.stubEnv("DATABASE_URL", db.connectionString);
  context.database = db.prisma;
  context.auth = createAuth(db.prisma, environment);
});
beforeEach(async () => {
  await db.prisma.$executeRaw`TRUNCATE "User" CASCADE`;
  await db.prisma.telegramUpdate.deleteMany();
  await db.prisma.rateLimitEvent.deleteMany();
  alice = (await db.prisma.user.create({ data: { name: "Alice", email: "alice@example.test" } })).id;
  bob = (await db.prisma.user.create({ data: { name: "Bob", email: "bob@example.test" } })).id;
  food = (await db.prisma.category.findFirstOrThrow({ where: { userId: alice, name: "Makanan & Minuman" } })).id;
  income = (await db.prisma.category.findFirstOrThrow({ where: { userId: alice, name: "Gaji" } })).id;
  foreignCategory = (await db.prisma.category.findFirstOrThrow({ where: { userId: bob, transactionType: "EXPENSE" } })).id;
  await signIn(alice);
  vi.clearAllMocks();
  vi.mocked(sendMessage).mockReset().mockResolvedValue(undefined);
  vi.mocked(answerCallbackQuery).mockReset().mockResolvedValue(undefined);
});

const messageUpdate = (updateId: number, text: string, identity = Number(sender), chatType = "private") => ({ update_id: updateId, message: { message_id: updateId + 1, from: { id: identity, is_bot: false, language_code:"ms" }, chat: { id: identity, type: chatType }, text } });
const callbackUpdate = (updateId: number, id: string, identity = Number(sender), code = "a") => ({ update_id: updateId, callback_query: { id: `callback-${updateId}`, from: { id: identity, is_bot: false, language_code:"ms" }, message: { message_id: 10, chat: { id: identity, type: "private" } }, data: `${code}:${id}` } });
const deliver = (body: unknown) => POST(new Request("http://localhost/api/telegram/webhook", { method: "POST", headers: { "x-telegram-bot-api-secret-token": environment.TELEGRAM_WEBHOOK_SECRET }, body: JSON.stringify(body) }));

describe("long-lived Telegram planning, drafts and safeguards", () => {
  it("pauses ingress, linking and reminders, preserves unlink and never runs a paused message on replay", async () => {
    await connect();
    await db.prisma.telegramConnection.update({ where: { userId: alice }, data: { weeklyDigestDay: 1 } });
    const update = messageUpdate(56703, "Makan RM12");
    await db.prisma.systemSettings.update({ where: { id: 1 }, data: { telegramEnabled: false } });
    try {
      expect((await deliver(update)).status).toBe(200);
      expect(await telegram.resolveTelegramUser(sender)).toBeNull();
      expect(await runTelegramNotifications()).toMatchObject({ sent: 0 });
      expect(sendMessage).not.toHaveBeenCalled();
      await signIn(bob);
      await expect(telegram.createLinkToken(bob)).rejects.toThrow("FORBIDDEN");
      await signIn(alice);
      await telegram.unlinkTelegram(alice);
    } finally { await db.prisma.systemSettings.update({ where: { id: 1 }, data: { telegramEnabled: true } }); }
    await connect();
    expect((await deliver(update)).status).toBe(200);
    expect(sendMessage).not.toHaveBeenCalled();
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
  });
  let sequence = 6200;
  const send = async (text: string, identity = sender) => {
    const response = await deliver(messageUpdate(++sequence, text, Number(identity)));
    expect(response.status).toBe(200);
    return vi.mocked(sendMessage).mock.calls.at(-1)![1];
  };
  const pending = async () => (await telegram.getPendingAction(alice, sender))!;
  const duplicateButton = () => {
    const button = vi.mocked(sendMessage).mock.lastCall![2]!.inline_keyboard[0][0];
    expect(button.text).toBe("Sahkan juga");
    expect(Buffer.byteLength(button.callback_data)).toBeLessThanOrEqual(64);
    return button.callback_data.split(":")[0];
  };
  const press = async (id: string, code = "a", identity = sender) => {
    expect((await deliver(callbackUpdate(++sequence, id, Number(identity), code))).status).toBe(200);
  };
  it("uses the active pay cycle across calendar months for budgets, forecasts and the daily food allowance", async () => {
    await connect();
    const today = todayInMalaysia();
    const month = shiftMonth(today.slice(0, 7), -1);
    const next = parseDate(today);
    next.setUTCDate(next.getUTCDate() + 2);
    const cycle = { start: month + "-20", end: next.toISOString().slice(0, 10) };
    await saveMonthlyPlan(alice, { month, revision: null, draft: { integrated: true, salary: "300", cycle,
      groups: [{ name: "Food", categoryId: null, saving: false, items: [
        { id: crypto.randomUUID(), name: "Meal", amount: "100", paid: false, link: { kind: "category", id: food } },
      ] }] } });
    const budget = await send("/budget");
    expect(budget).toContain("Kitaran gaji · " + cycle.start);
    expect(budget).toContain("Baki fleksibel RM 100.00");
    expect(await send("/ramal")).toContain("Baki fleksibel RM 100.00");
    expect(await send("Berapa aku boleh makan sehari sampai hujung bulan?")).toContain("RM 50.00 sehari untuk 2 hari");
    const review = await send("Ubah bajet makan kepada RM80");
    expect(review).toContain(month);
    expect(review).toContain("Had lama: RM 100.00");
    expect(review).toContain("Peruntukan bulanan kekal");
    const proposal = (await pending()).id;
    expect(await db.prisma.monthlyCategoryLimit.count()).toBe(0);
    await press(proposal);
    await press(proposal);
    expect(await db.prisma.budget.count()).toBe(0);
    expect(await telegram.getTelegramBudgets(alice, sender, today.slice(0, 7), today))
      .toMatchObject([{ cycle: { month }, limitAmount: "80.00" }]);
    const stale = await send("Bajet makan RM60");
    expect(stale).toContain("Had lama: RM 80.00");
    const { updateMonthlyLimit } = await import("../../src/lib/finance/dal");
    await updateMonthlyLimit(alice, { categoryId: food, period: month, limitAmount: null, warningAt: 53,
      revision: (await getMonthlyPlan(alice, month)).revision });
    await press((await pending()).id);
    expect(await telegram.getTelegramBudgets(alice, sender, today.slice(0, 7), today))
      .toMatchObject([{ limitAmount: "100.00", warningAt: 53 }]);
  });

  it("applies a custom warning during a pay cycle and keeps the allocation unchanged", async () => {
    await connect();
    const today = todayInMalaysia();
    const month = today.slice(0, 7);
    const { updateMonthlyLimit, getBudgetPlan } = await import("../../src/lib/finance/dal");
    await saveMonthlyPlan(alice, { month, revision: null, draft: { integrated: true, salary: "300",
      groups: [{ name: "Cafe", categoryId: food, saving: false, items: [
        { id: crypto.randomUUID(), name: "Meals", amount: "111.10", paid: false },
      ] }] } });
    await updateMonthlyLimit(alice, { period: month, categoryId: food, revision: (await getMonthlyPlan(alice, month)).revision,
      limitAmount: "20", warningAt: 50 });
    await send("Makan RM10.10");
    await press((await pending()).id);
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("Amaran pada 50%");
    expect((await getBudgetPlan(alice, month)).budgets).toMatchObject([{ warningAt: 50, status: "WARNING", remaining: "9.90" }]);
    expect(await telegram.queryTelegramFinance(alice, sender, { operation: "analyze_for_period", period: month, focus: "OVERVIEW" }))
      .toMatchObject({ warnings: [{ spent: "10.10", limit: "20.00", remaining: "9.90" }] });
    await send("/language en");
    await press((await pending()).id);
    const limits = await send("/budget");
    expect(limits).toContain("Warning at 50%");
    expect(limits).toContain("RM 9.90");
    expect(limits).toContain("Flexible funds left RM 101.00");
    expect((await runTelegramNotifications()).sent).toBe(0);
    await db.prisma.telegramConnection.update({ where: { userId: alice }, data: { budgetReminderPercent: 80 } });
    expect((await runTelegramNotifications()).sent).toBe(1);
    expect((await runTelegramNotifications()).sent).toBe(0);
    expect(await telegram.queryTelegramFinance(alice, sender, { operation: "budget_status", period: month }))
      .toMatchObject({ rows: [{ warningAt: 50, limit: "20.00", remaining: "9.90" }] });
  });

  it("reports ungrouped rows by name and separates savings from unpaid expenses", async () => {
    await connect();
    const month = todayInMalaysia().slice(0, 7);
    const draft = { integrated: true, salary: "200", groups: [
      { ungrouped: true, name: "", categoryId: null, saving: false, items: [
        { id: crypto.randomUUID(), name: "Desk", amount: "50", paid: false },
        { id: crypto.randomUUID(), name: "Trip", amount: "30", paid: false, saving: true },
      ] },
    ] };
    await saveMonthlyPlan(alice, { month, revision: null, draft });
    const message = await send("/komitmen");
    expect(message).toContain("Belum dibayar RM 50.00");
    expect(message).toContain("Simpanan RM 30.00");
    expect(message).toContain("Baki bebas dijangka RM 120.00");
    expect(message.split("Bajet fleksibel")[0]).not.toContain("Trip");
    const report = await send("/report");
    expect(report).toContain("Desk · Rancang RM 50.00");
    expect(report).toContain("Trip · Rancang RM 30.00");
  });
  it("answers integrated commitments and reports category remaining after a single approved expense", async () => {
    await connect();
    const month = todayInMalaysia().slice(0, 7);
    const draft = { integrated: true, salary: "471.10", groups: [{ name: "Canteen", categoryId: null, saving: false, items: [
      { id: crypto.randomUUID(), name: "Meals", amount: "111.10", paid: false, link: { kind: "category", id: food } },
      { id: crypto.randomUUID(), name: "Studio", amount: "30", paid: false },
    ] }, { name: "Savings", categoryId: null, saving: true, items: [
      { id: crypto.randomUUID(), name: "Trip", amount: "20", paid: false },
    ] }] };
    await saveMonthlyPlan(alice, { month, revision: null, draft });
    const before = await send("Berapa lagi komitmen aku belum bayar bulan ni?");
    expect(before).toContain("Belum dibayar RM 30.00");
    expect(before).toContain("Bajet fleksibel RM 111.10");
    expect(before).toContain("Simpanan RM 20.00");
    await send("Makan RM10.10");
    const action = await pending();
    await press(action.id);
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("Baki RM 101.00");
    await press(action.id);
    expect(await db.prisma.transaction.count({ where: { userId: alice } })).toBe(1);
    const forecast = await send("/ramal");
    expect(forecast).toContain("Baki bebas dijangka RM 310.00");
    expect(forecast).toContain("Baki fleksibel RM 101.00");
    expect(forecast).toContain("Belum dibayar RM 30.00");
    expect(await send("/budget")).toContain("Baki fleksibel RM 101.00");
    const message = await send("/komitmen");
    const [fixed, rest] = message.split("Bajet fleksibel");
    expect(fixed).toContain("Komitmen tetap RM 30.00");
    expect(fixed).toContain("Studio · RM 30.00");
    expect(fixed).not.toMatch(/Meals|Trip/);
    expect(rest).toContain("Dibelanjakan RM 10.10 · Baki fleksibel RM 101.00");
    expect(rest).toContain("Meals · RM 101.00");
    expect(rest).toContain("Sudah disimpan RM 0.00 · Baki sasaran RM 20.00");
    expect(await send("Berapa baki fleksibel aku?")).toContain("Baki fleksibel RM 101.00");
    expect((await getMonthlyPlan(alice, month)).projection).toMatchObject({ paid: "0.00", unpaid: "30.00",
      flexibleSpent: "10.10", flexibleLeft: "101.00", savingsLeft: "20.00", actual: "10.10", projected: "310.00" });
    expect(await send("Berapa aku boleh makan sehari sampai hujung bulan?")).toMatch(/Baki RM 101\.00 .* sehari untuk \d+ hari/);
    const report = await send("/report");
    expect(report).toContain("Sebenar RM 10.10");
    expect(report).toContain("Baki fleksibel RM 101.00");
    expect(await telegram.getTelegramBudgets(alice, sender, month)).toMatchObject([{ remaining: "101.00" }]);
    expect(await telegram.queryTelegramFinance(alice, sender, { operation: "budget_status", period: month }))
      .toMatchObject({ rows: [{ spent: "10.10", remaining: "101.00" }] });
    expect(await telegram.queryTelegramFinance(alice, sender, { operation: "purchase_check", period: month,
      categoryName: "Makanan & Minuman", amount: "1.01" })).toMatchObject({ budget: { after: "99.99" } });
    await send("/language en");
    await press((await pending()).id);
    const english = await send("/monthly");
    expect(english).toContain("Fixed commitments RM 30.00");
    expect(english).toContain("Flexible funds left RM 101.00");
    expect(english).toContain("Still to save RM 20.00");
    await send("/bahasa ms");
    await press((await pending()).id);
    await saveMonthlyPlan(alice, { month, revision: (await getMonthlyPlan(alice, month)).revision,
      draft: { ...draft, integrated: false } });
    expect(await send("/monthly")).toContain("Tiada bajet bersepadu");
  });
  const tap = async (label: string | RegExp) => {
    const options = vi.mocked(sendMessage).mock.lastCall![2]!.inline_keyboard.flat();
    const button = options.find(row => typeof label === "string" ? row.text === label : label.test(row.text));
    expect(button, "Expected button " + label).toBeDefined();
    const [code, id] = button!.callback_data.split(":");
    expect(Buffer.byteLength(button!.callback_data)).toBeLessThanOrEqual(64);
    await press(id, code);
  };
  const remember = async (text: string) => {
    expect(await send(text)).toContain("Memori selepas pengesahan");
    await press((await pending()).id);
  };

  it("keeps a tagged draft through wallet disambiguation, corrections and replay", async () => {
    await connect();
    await db.prisma.user.update({ where: { id: alice }, data: { walletsEnabled: true } });
    const one = await db.prisma.financialAccount.create({ data: { userId: alice, name: "Travel Cash", kind: "CASH", isDefault: true, opening: "200" } });
    const two = await db.prisma.financialAccount.create({ data: { userId: alice, name: "Travel Card", kind: "BANK", opening: "31.06" } });
    expect(await send("kopi RM6.05 guna Travel #Trip")).toContain("Travel Card");
    expect((await pending()).kind).toBe("CLARIFICATION");
    const preview = await send("2");
    expect(preview).toContain("#Trip");
    expect(preview).toContain("Travel Card · RM 31.06 → RM 25.01");
    const first = await pending();
    const changed = await send("eh, guna Travel Cash instead");
    expect(changed).toContain("Travel Cash · RM 200.00 → RM 193.95");
    const next = await pending();
    expect(next.expiresAt).toEqual(first.expiresAt);
    await press(first.id);
    expect(await db.prisma.transaction.count()).toBe(0);
    await press(next.id);
    await press(next.id);
    const entries = await db.prisma.transaction.findMany({ where: { userId: alice } });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ financialAccountId: one.id, description: "kopi", tags: ["Trip"], categoryId: food });
    expect(await send("berapa spend #Trip bulan ni?")).toContain("RM 6.05");
    expect(await send("Makan RM27 guna Unknown")).toContain("/wallet");
    await db.prisma.financialAccount.delete({ where: { userId: alice, id: two.id } });
    await send("2");
    expect((await pending()).kind).toBe("CLARIFICATION");
    expect(await db.prisma.transaction.count()).toBe(1);
  });

  it("keeps choice IDs stable on rename and prevents expired wallet previews from being applied", async () => {
    await connect();
    await db.prisma.user.update({ where: { id: alice }, data: { walletsEnabled: true } });
    await db.prisma.financialAccount.create({ data: { userId: alice, name: "Pocket Cash", kind: "CASH", isDefault: true } });
    const wallet = await db.prisma.financialAccount.create({ data: { userId: alice, name: "Pocket Card", kind: "BANK" } });
    await send("makan RM11 guna Pocket");
    await db.prisma.financialAccount.update({ where: { id: wallet.id }, data: { name: "New Card" } });
    expect(await send("22")).toContain("2. New Card");
    expect(await send("2")).toContain("New Card");
    const draft = await pending();
    expect(draft.payload).toMatchObject({ wallet: { id: wallet.id } });
    await db.prisma.pendingTelegramAction.update({ where: { id: draft.id }, data: { expiresAt: new Date(0) } });
    await press(draft.id);
    expect(await db.prisma.transaction.count()).toBe(0);
    expect(await pending()).toBeNull();
    expect(await send("Baki New Card berapa?")).toContain("RM 0.00");
    expect(await send("RM10.20")).toContain("−RM 10.20");
    expect(await pending()).toBeNull();
  });

  it("binds numbered categories to the original list and learns unambiguous descriptions privately", async () => {
    await connect();
    const custom = await db.prisma.category.create({ data: { userId: alice, name: "Art class", transactionType: "EXPENSE" } });
    await db.prisma.transaction.create({ data: { userId: bob, categoryId: foreignCategory, amount: "999", occurredOn: parseDate(todayInMalaysia()), type: "EXPENSE", description: "Sketchpad" } });
    expect(await send("Sketchpad RM10")).toContain("1. Art class");
    await db.prisma.category.create({ data: { userId: alice, name: "AAA", transactionType: "EXPENSE" } });
    expect(await send("1")).toContain("Art class");
    await press((await pending()).id);
    expect(await send("sketchpad RM11.25")).toContain("Art class");
    await press((await pending()).id);
    expect(await db.prisma.transaction.count({ where: { userId: alice, categoryId: custom.id } })).toBe(2);
    await db.prisma.transaction.create({ data: { userId: alice, categoryId: food, amount: "11", occurredOn: parseDate(todayInMalaysia()), type: "EXPENSE", description: "Sketchpad" } });
    await send("Sketchpad RM12");
    expect((await pending()).kind).toBe("CLARIFICATION");
    expect(await send("bawah Art class")).toContain("RM 12.00 · Art class");
    expect(await send("art class materials RM9")).toContain("RM 9.00 · Art class");
  });

  it("keeps wallet, date, project and category together across comparison, drill-down and switch-off", async () => {
    await connect();
    await db.prisma.user.update({ where: { id: alice }, data: { walletsEnabled: true } });
    const wallet = await db.prisma.financialAccount.create({ data: { userId: alice, name: "Touch 'n Go eWallet", kind: "EWALLET", isDefault: true } });
    const row = { userId: alice, financialAccountId: wallet.id, tags: ["Trip"], type: "EXPENSE" as const, categoryId: food,
      amount: "18.35", occurredOn: parseDate("2024-02-29"), description: "Synthetic lunch" };
    await db.prisma.transaction.createMany({ data: [row, { ...row, amount: "12.96", occurredOn: parseDate("2024-01-31") },
      { ...row, tags: [], amount: "400" }, { ...row, financialAccountId: null, amount: "300" },
      { ...row, userId: bob, categoryId: foreignCategory, financialAccountId: null, amount: "500" }] });
    const answer = await send("compare makan via TNG #Trip 2024-02 vs 2024-01");
    expect(answer).toContain("+RM 5.39");
    expect(answer).not.toMatch(/400|300|500/);
    expect(await send("yang paling mahal?")).toContain("Synthetic lunch");
    expect(await send("2024-01 pula?")).toContain("12.96");
    await db.prisma.user.update({ where: { id: alice }, data: { walletsEnabled: false } });
    const disabled = await send("2024-02 pula?");
    expect(disabled).not.toMatch(/Synthetic lunch|Touch|18\.35/);
    expect(disabled).toContain("/wallet");
    expect(await db.prisma.transaction.count()).toBe(5);
  });

  it("reads calendar years, salary plans, projects and split shares using exact web calculations", async () => {
    await connect();
    await db.prisma.salaryPlan.create({ data: { userId: alice, salary: "3210.65", payday: 12 } });
    await db.prisma.transaction.createMany({ data: [
      { userId: alice, type: "EXPENSE", categoryId: food, amount: "81.57", occurredOn: parseDate("2024-12-31"), description: "Synthetic", tags: ["Trip"] },
      { userId: bob, type: "EXPENSE", categoryId: foreignCategory, amount: "999", occurredOn: parseDate("2024-12-31"), description: "Private", tags: ["Secret"] },
    ] });
    expect(await send("annual report 2024")).toContain("RM 81.57");
    const projects = await send("show my projects");
    expect(projects).toContain("#Trip");
    expect(projects).not.toContain("Secret");
    expect(await send("semak pelan gaji")).toContain("RM 3,210.65");
    const split = await send("Split RM10.01 antara 3 orang");
    expect(split).toContain("1. RM 3.34");
    expect(split).toContain("3. RM 3.33");
    expect(await pending()).toBeNull();
    expect(await db.prisma.debt.count()).toBe(0);
  });

  it("allows the bot to add a namesake after a web goal and applies each deposit to its own source", async () => {
    await connect();
    const { getGoals, savePlanning } = await import("../../src/lib/finance/planning");
    const create = new FormData();
    create.set("operation", "addGoal");
    create.set("name", "Kahwin");
    create.set("target", "3000");
    await savePlanning(alice, create);
    await remember("Aku nak kumpul RM5000 untuk kahwin");
    const goals = await getGoals(alice);
    expect(goals.rows).toHaveLength(2);
    for (const goal of goals.rows) {
      const deposit = new FormData();
      deposit.set("operation", "deposit");
      deposit.set("source", goal.telegram ? "telegram" : "web");
      deposit.set("id", goal.id);
      deposit.set("version", String(goal.version));
      deposit.set("connection", goals.connection!);
      deposit.set("revision", String(goals.revision));
      deposit.set("amount", goal.telegram ? "15" : "10");
      await savePlanning(alice, deposit);
    }
    expect((await getGoals(alice)).rows).toMatchObject([
      { telegram: false, saved: "10.00" }, { telegram: true, saved: "15.00" },
    ]);
  });

  it("never reports reaching a budget with one sen left in the dashboard, budget plan or chat", async () => {
    await connect();
    const { createBudget, createTransaction, getDashboard, getBudgetPlan } = await import("../../src/lib/finance/dal");
    const period = "2024-03";
    await createBudget(alice, { categoryId: food, period, limitAmount: "1000", warningAt: 80 });
    await createTransaction(alice, { categoryId: food, amount: "999.99", occurredOn: "2024-03-10", type: "EXPENSE", description: "Meal" });
    expect((await getDashboard(alice, period)).budgets[0]).toMatchObject({ status: "WARNING", percent: "99.9", remaining: "0.01" });
    expect((await getBudgetPlan(alice, period)).summary).toMatchObject({ percent: "99.9", remaining: "0.01" });
    expect(await telegram.queryTelegramFinance(alice, sender, { operation: "budget_status", period })).toMatchObject({
      rows: [{ percent: "99.99", remaining: "0.01" }],
    });
  });

  it("keeps monthly questions separate from wallet balances and uses the same 30 days as the dashboard", async () => {
    await connect();
    const question = "Baki bulan ni berapa?";
    const monthly = await send(question);
    expect(monthly).toMatch(/bersih|Pendapatan/i);
    const command = await send("/balance");
    await db.prisma.user.update({ where: { id: alice }, data: { walletsEnabled: true } });
    expect(await send(question)).toBe(monthly);
    await db.prisma.financialAccount.create({ data: { userId: alice, name: "Cash", kind: "CASH", isDefault: true, opening: "200" } });
    expect(await send(question)).toBe(monthly);
    expect(await send("/balance")).toBe(command);
    expect(await send("Baki Cash berapa?")).toContain("RM 200.00");
    await db.prisma.financialAccount.create({ data: { userId: alice, name: "Bulan ni", kind: "CASH", opening: "50" } });
    expect(await send(question)).toBe(monthly);
    expect(await send("/wallet Bulan ni")).toContain("RM 50.00");
    for (const offset of [0, 29, 30]) {
      const day = parseDate(todayInMalaysia());
      day.setUTCDate(day.getUTCDate() + offset);
      await db.prisma.recurringBill.create({ data: { name: "Bill" + offset, userId: alice, categoryId: food,
        cadence: "YEARLY", nextDueOn: day, dayOfMonth: day.getUTCDate(), amount: "17.23" } });
    }
    const { getUpcomingBills } = await import("../../src/lib/finance/dal");
    expect((await getUpcomingBills(alice)).total).toBe("34.46");
    const bills = await send("/bills");
    expect(bills).toContain("Bill0");
    expect(bills).toContain("Bill29");
    expect(bills).not.toContain("Bill30");
    expect(await send("Berapa duit yang belum diperuntukkan selepas tolak bil dan tabung?")).toContain("RM 215.54");
  });

  it("agrees with CSV on duplicates across wallets and still checks linked history with wallets off", async () => {
    await connect();
    await db.prisma.user.update({ where: { id: alice }, data: { walletsEnabled: true } });
    const cash = await db.prisma.financialAccount.create({ data: { userId: alice, name: "Cash", kind: "CASH", isDefault: true, opening: "200" } });
    const tng = await db.prisma.financialAccount.create({ data: { userId: alice, name: "TNG", kind: "EWALLET", opening: "100" } });
    await send("Makan RM12 guna Cash");
    await press((await pending()).id);
    const entry = await db.prisma.transaction.findFirstOrThrow({ where: { userId: alice, financialAccountId: cash.id } });
    const { reviewLedger } = await import("../../src/lib/finance/csv");
    const csv = "date,type,amount,category,description,tags,wallet\n" + todayInMalaysia() + ",EXPENSE,12,Makanan & Minuman," + entry.description + ",,TNG";
    expect((await reviewLedger(alice, csv)).preview[0]).toMatchObject({ duplicate: false, financialAccountId: tng.id });
    expect(await send("Makan RM12 guna TNG")).not.toContain("mungkin berganda");
    await press((await pending()).id);
    expect(await db.prisma.transaction.count({ where: { userId: alice } })).toBe(2);
    expect((await reviewLedger(alice, csv)).preview[0].duplicate).toBe(true);
    expect(await send("Makan RM12 guna TNG")).toContain("mungkin berganda");
    await press((await pending()).id, "c");
    await db.prisma.user.update({ where: { id: alice }, data: { walletsEnabled: false } });
    expect(await send("Makan RM12")).toContain("mungkin berganda");
    expect((await reviewLedger(alice, csv.replace(",wallet", "").replace(",TNG", ""))).preview[0].duplicate).toBe(true);
  });

  it("rechecks active names when a web bill is created before Telegram resume approval", async () => {
    await connect();
    const { createBill } = await import("../../src/lib/finance/dal");
    const base = { name: "Internet", categoryId: food, amount: "70", cadence: "MONTHLY", nextDueOn: todayInMalaysia() };
    const paused = await createBill(alice, { ...base, active: "no" });
    await send("Resume bill Internet");
    const action = await pending();
    await createBill(alice, { ...base, name: "INTERNET", active: "yes" });
    await press(action.id);
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("Nama bil aktif");
    expect(await db.prisma.recurringBill.findUnique({ where: { id: paused.id } })).toMatchObject({ active: false, version: 0 });
  });

  it("uses the bill wallet, permits an explicit override and keeps the choice across clarifications", async () => {
    await connect();
    await db.prisma.user.update({ where: { id: alice }, data: { walletsEnabled: true } });
    const primary = await db.prisma.financialAccount.create({ data: { userId: alice, name: "Cash", kind: "CASH", isDefault: true, opening: "200" } });
    const tng = await db.prisma.financialAccount.create({ data: { userId: alice, name: "TNG", kind: "EWALLET", opening: "100" } });
    const bill = await db.prisma.recurringBill.create({ data: { name: "Internet", amount: "80", userId: alice, categoryId: food,
      nextDueOn: parseDate(todayInMalaysia()), cadence: "MONTHLY", dayOfMonth: 1, financialAccountId: tng.id } });
    expect(await send("Dah bayar bil Internet")).toContain("TNG · RM 100.00 → RM 20.00");
    expect(await send("Dah bayar bil Internet RM80 guna Cash")).toContain("Cash · RM 200.00 → RM 120.00");
    await press((await pending()).id);
    expect(await db.prisma.transaction.findFirst({ where: { userId: alice } })).toMatchObject({ billId: bill.id, financialAccountId: primary.id });
    expect(await db.prisma.recurringBill.findFirst({ where: { userId: alice } })).toMatchObject({ paymentsMade: 1 });
    await send("Makan guna TNG");
    expect(await send("RM4")).toContain("TNG · RM 100.00 → RM 96.00");
    await press((await pending()).id);
    expect(await send("Gaji masuk TNG RM350")).toContain("TNG · RM 96.00 → RM 446.00");
    await press((await pending()).id);
    expect(await send("Berapa duit yang belum diperuntukkan selepas tolak bil dan tabung?")).toContain("RM 566.00");
  });

  it("keeps wallet queries read-only and binds approvals and edits to the reviewed balances", async () => {
    await connect();
    expect(await send("/wallet")).toContain("Tetapan");
    await db.prisma.user.update({ where: { id: alice }, data: { walletsEnabled: true } });
    await db.prisma.financialAccount.createMany({ data: [
      { userId: alice, name: "Maybank", kind: "BANK", isDefault: true, opening: "300" },
      { userId: alice, name: "TNG", kind: "EWALLET" },
      { userId: bob, name: "Foreign", kind: "BANK", opening: "88" },
    ] });
    expect(await send("Makan RM12 guna Foreign")).toContain("/wallet");
    expect(await send("Berapa duit aku semua sekali?")).toContain("RM 300.00");
    expect(await send("Topup TNG RM100 dari Maybank")).toContain("RM 300.00 → RM 200.00");
    expect(await db.prisma.walletMovement.count()).toBe(0);
    const topup = await pending();
    await press(topup.id);
    await press(topup.id);
    expect(await db.prisma.walletMovement.count()).toBe(1);
    expect(await send("Makan nasi ayam RM12 guna TNG")).toContain("TNG · RM 100.00 → RM 88.00");
    expect(await send("Edit RM15")).toContain("TNG · RM 100.00 → RM 85.00");
    await press((await pending()).id);
    expect(await send("Berapa aku spend guna TNG bulan ni?")).toContain("RM 15.00");
    expect(await send("Baki Maybank sekarang RM230")).toContain("RM 200.00 → RM 230.00");
    await press((await pending()).id);
    expect(await send("Baki Maybank berapa?")).toContain("RM 230.00");
    expect(await send("Kalau aku beli kasut RM30 guna Maybank, tinggal berapa?")).toContain("RM 200.00");
    expect(await send("Ali pinjam duit aku RM10")).toContain("Maybank · RM 230.00 → RM 220.00");
    await press((await pending()).id);
    expect(await send("Makan RM5")).toContain("Maybank · RM 220.00 → RM 215.00");
    const stale = await pending();
    await db.prisma.user.update({ where: { id: alice }, data: { walletsEnabled: false } });
    await press(stale.id);
    expect(await db.prisma.transaction.count()).toBe(1);
    expect(await db.prisma.walletMovement.count()).toBe(2);
  });

  it("confirms private loans and partial repayment once and deduplicates due reminders", async () => {
    await connect();
    expect(await send("Ali pinjam duit aku RM200 semalam")).toContain("Saya terima");
    expect(await db.prisma.debt.count()).toBe(0);
    const loan = await pending();
    await press(loan.id);
    await press(loan.id);
    expect(await db.prisma.debt.count()).toBe(1);
    expect(await send("Ali dah bayar RM50")).toContain("RM 150.00");
    const payment = await pending();
    expect(await db.prisma.debtPayment.count()).toBe(0);
    await press(payment.id);
    await press(payment.id);
    expect(await db.prisma.debtPayment.count()).toBe(1);
    expect(await send("/hutang")).toContain("RM 150.00");
    expect(await db.prisma.transaction.count()).toBe(0);
    const link = await db.prisma.telegramConnection.findUniqueOrThrow({ where: { userId: alice } });
    await db.prisma.debt.updateMany({ where: { userId: alice },
      data: { dueOn: parseDate(todayInMalaysia()), reminderConnectionId: link.id } });
    expect(await runTelegramNotifications()).toMatchObject({ sent: 1 });
    expect(await runTelegramNotifications()).toMatchObject({ sent: 0 });
    expect(await send("Aku hutang Mei RM20")).toContain("Saya bayar");
    await press((await pending()).id);
    expect(await send("Aku bayar hutang Mei RM21")).toContain("Tiada satu padanan");
    expect(await send("Aku bayar hutang Mei RM20")).toContain("RM 0.00");
    await press((await pending()).id);
    expect(await send("/debts")).not.toContain("Mei");
  });

  it("explains filtered answers and recalculates them without an AI service", async () => {
    await connect();
    const occurredOn = parseDate("2024-02-29");
    const market = { userId: alice, categoryId: food, type: "EXPENSE" as const, occurredOn };
    await db.prisma.transaction.createMany({ data: [
      { ...market, description: "Synthetic lunch", amount: "15.14" },
      { ...market, description: "Other month", amount: "200", occurredOn: parseDate("2024-03-01") },
      { ...market, description: "Other account", amount: "300", userId: bob, categoryId: foreignCategory },
    ] });
    expect(await send("Berapa belanja makan 2024-02?")).toContain("RM 15.14");
    await db.prisma.transaction.create({ data: { ...market, description: "Synthetic dinner", amount: "44.91" } });
    const why = await send("Why was that so high?");
    expect(why).toContain("Synthetic dinner");
    expect(why).toContain("RM 60.05");
    expect(await send("Macam mana nak kurangkan sikit?")).toContain("RM 6.01");
    const details = await send("Can you break that down?");
    expect(details).toContain("Synthetic lunch");
    expect(details).not.toContain("Other");
    expect(await send("Ringkaskan.")).toBe("2024-02 · Makanan & Minuman: RM 60.05");
    await send("/cancel");
    expect(await send("Kenapa macam tu?")).toContain("Semakan mana");
    expect(await pending()).toBeNull();
    expect(await db.prisma.transaction.count()).toBe(4);
  });

  it("asks for a category after a ranking and a price for a budget simulation", async () => {
    await connect();
    const current = parseDate(todayInMalaysia());
    await db.prisma.budget.create({ data: { userId: alice, categoryId: food, year: current.getUTCFullYear(),
      month: current.getUTCMonth() + 1, limitAmount: "100" } });
    await send("Where did my money go this month?");
    expect(await send("Why?")).toContain("Kategori mana");
    expect(await send("Makan pula?")).toContain("Makanan & Minuman");
    expect(await send("Can I spend on food?")).toContain("Berapa harga untuk kategori Makanan & Minuman");
    expect(await send("RM18.09")).toContain("baki bajet jadi RM 81.91");
    expect(await send("12 ringgit 50 sen")).toContain("baki bajet jadi RM 87.50");
    const link = await db.prisma.telegramConnection.findUniqueOrThrow({ where: { userId: alice } });
    expect(JSON.stringify(link.financeTopic)).not.toMatch(/18.09|12.50/);
    expect(await send("Can I afford rent?")).toContain("Berapa amaun");
    expect(await send("RM500")).toContain("kurang RM 500.00");
    expect(await pending()).toBeNull();
    await send("Makan nasi");
    await send("RM8");
    expect((await pending()).payload).toMatchObject({ transactions: [{ amount: "8.00" }] });
    expect(await db.prisma.transaction.count()).toBe(0);
  });

  it("follows short questions across dates, categories and commands within one private chat", async () => {
    await connect();
    const transport = await db.prisma.category.findFirstOrThrow({ where: { userId: alice, name: "Pengangkutan" } });
    const day = parseDate(todayInMalaysia());
    await db.prisma.transaction.createMany({ data: [
      { userId: alice, categoryId: food, type: "EXPENSE", amount: "12.50", description: "Synthetic meal", occurredOn: day },
      { userId: alice, categoryId: transport.id, type: "EXPENSE", amount: "4.25", description: "Synthetic train", occurredOn: day },
      { userId: bob, categoryId: foreignCategory, type: "EXPENSE", amount: "999", description: "Foreign", occurredOn: day },
    ] });
    expect(await send("weh brp aku dh spend bln ni")).toContain("RM 16.75");
    expect(await send("mkn pulak?")).toContain("Makanan & Minuman: RM 12.50");
    expect(await send("hari ni plak")).toContain("Synthetic meal");
    const ride = await send("how about transport?");
    expect(ride).toContain("Synthetic train");
    expect(ride).not.toMatch(/Foreign|meal/);
    expect(await send("details")).toContain("RM 4.25");
    expect(await send("/balance")).toContain("16.75");
    expect(await send("bln lps pulak")).toContain(shiftMonth(todayInMalaysia().slice(0, 7), -1));
    await send("/cancel");
    expect(await send("mkn pulak")).toContain("Sebut tempoh");
    expect(await pending()).toBeNull();
  });

  it("keeps the same purchase through small talk, a short category reply and two corrections", async () => {
    await connect();
    expect(await send("smlm beli Novel")).toContain("Berapa amaun");
    expect(await send("apa khabar")).toContain("Khabar baik");
    expect(await send("it was 10rm only")).toContain("Kategori untuk");
    expect(await send("under entertainment")).toContain("RM 10.00");
    const first = await pending();
    expect(await send("bukan RM10, RM12")).toContain("RM 12.00");
    expect(await send("actually it was RM15")).toContain("RM 15.00");
    const last = await pending();
    expect(last.expiresAt).toEqual(first.expiresAt);
    await press(first.id);
    await send("ya");
    expect(await db.prisma.transaction.count()).toBe(0);
    await press(last.id);
    await press(last.id);
    const saved = await db.prisma.transaction.findMany({ where: { userId: alice } });
    expect(saved).toHaveLength(1);
    expect(saved[0].description).toBe("Novel");
    expect(saved[0].amount.toFixed(2)).toBe("15.00");
  });

  it("separates a budget, bill lookup, reported payment and cancellation", async () => {
    await connect();
    expect(await send("set my food budget to RM400 next month")).toContain("RM 400.00");
    await press((await pending()).id);
    expect(await send("Bajet makan " + shiftMonth(todayInMalaysia().slice(0, 7), 1))).toContain("RM 400.00");
    await send("Bill Internet MYR90 every month due tomorrow");
    await press((await pending()).id);
    expect(await send("What bills are due?")).toContain("Internet");
    expect(await send("When is my Internet bill due?")).toContain("RM 90.00");
    expect(await send("dh byr bil Internet 88rm smlm")).toContain("Bayaran RM 88.00");
    await send("batal");
    expect(await pending()).toBeNull();
    expect(await db.prisma.transaction.count()).toBe(0);
    expect(await send("Kenapa langit biru?")).toContain("AI Telegram tidak tersedia");
    await db.prisma.systemSettings.update({ where: { id: 1 }, data: { aiMode: "ALL_USERS" } });
    try { expect(await send("Kenapa langit biru?")).toContain("Sembang bebas"); }
    finally { await db.prisma.systemSettings.update({ where: { id: 1 }, data: { aiMode: "SUPER_ADMIN_ONLY" } }); }
  });

  it("requires confirmation and isolates language across senders, replays and unlinking", async () => {
    await connect();
    await db.prisma.telegramConnection.create({ data: { userId: bob, telegramUserId: foreignSender } });
    await remember("Payday 25");
    expect(await send("/language fr")).toContain("/language en");
    expect(await send("/language en")).toContain("Switch this Telegram chat to English?");
    const request = await pending();
    expect(vi.mocked(sendMessage).mock.lastCall![2]!.inline_keyboard[0][0].text).toBe("Confirm");
    await press(request.id, "a", foreignSender);
    expect((await telegram.resolveTelegramUser(sender))?.language).toBe("ms");
    await press(request.id);
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("Language set to English");
    await press(request.id);
    expect(vi.mocked(answerCallbackQuery).mock.lastCall![1]).toContain("already been processed");
    expect(await send("/memory")).toContain("day 25 of the month");
    expect(await send("/balance", foreignSender)).toContain("Bersih direkod");
    expect(await send("/balance")).toContain("Recorded net");
    expect(await send("/bahasa ms")).toContain("Tukar bahasa");
    await press((await pending()).id, "c");
    expect(await send("/help")).toContain("Check your records");
    await telegram.unlinkTelegram(alice);
    await connect();
    expect(await send("/balance")).toContain("Bersih direkod");
  });

  it("localises confirmations, finance answers and scheduled digests without changing stored data", async () => {
    await connect();
    await send("/language en");
    await press((await pending()).id);
    expect(await send("Lunch")).toContain("How much");
    expect(await send("RM12.50")).toContain("Food & Drinks");
    const proposal = await pending();
    expect(await db.prisma.transaction.count()).toBe(0);
    await press(proposal.id);
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("Saved:");
    expect(await send("/report")).toContain("Food & Drinks: RM 12.50");
    expect(await send("How much did I spend this month?")).toContain("RM 12.50");
    expect(await send("Add bill Internet RM90 monthly due tomorrow")).toContain("Monthly · Bills & Utilities");
    await press((await pending()).id);
    expect(await send("/bills")).toContain("Internet");
    expect(await send("/weekly Monday")).toContain("Summary: Monday");
    await press((await pending()).id);
    expect((await runTelegramNotifications(new Date("2026-11-30T03:00:00Z"))).sent).toBe(1);
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("Weekly summary");
    await send("/bahasa ms");
    await press((await pending()).id);
    expect(await send("/report")).toContain("Makanan & Minuman: RM 12.50");
    expect(await db.prisma.transaction.findFirst()).toMatchObject({ description: "Lunch", categoryId: food });
  });

  it("carries a purchase through price, term and protected goals before a single confirmed save", async () => {
    await connect();
    await remember("Aku nak kumpul RM5000 untuk kahwin");
    await remember("Dah simpan RM800");
    await remember("Simpan RM300 sebulan");
    expect(await send("Bro aku rasa nak beli PS5 lah")).toContain("Berapa harga PS5");
    const preview = await send("Dalam 2.3k kot");
    expect(preview).toContain("Simulasi belian · RM 2,300.00");
    expect(preview).toContain("RM 300.00 untuk kahwin");
    expect(preview).toContain("RM 230.00 sebulan");
    expect(await send("Kalau 12 bulan pula?")).toContain("RM 191.67 sebulan");
    expect(await send("ha buatlah tapi jangan kacau duit kahwin aku")).toContain("Memori selepas pengesahan");
    const id = (await pending()).id;
    expect(await send("/tabung")).not.toContain("RM 191.67");
    await press(id);
    await press(id);
    expect(await send("/tabung")).toContain("RM 191.67/bulan");
    expect(await send("Dah simpan RM100")).toContain("Tabung mana");
    expect(await send("Tabung kahwin")).toContain("RM 800.00 / RM 5,000.00");
    expect(await db.prisma.transaction.count()).toBe(0);
  });

  it("updates individual savings exactly, combines monthly reserves and preserves the remaining goal on removal", async () => {
    await connect();
    await remember("Aku nak kumpul RM5000 untuk kahwin");
    await remember("Simpan RM300 sebulan");
    await remember("Dah simpan RM800");
    await remember("Aku nak kumpul RM2300 untuk PS5");
    await remember("Simpan RM191.67 sebulan untuk PS5");
    await remember("Tambah RM0.10 ke tabung PS5");
    await remember("Tambah RM229.90 ke tabung ps5");
    expect(await send("Bila boleh capai sasaran PS5?")).toContain("10%");
    expect(await send("Tabung kahwin")).toContain("RM 800.00 / RM 5,000.00");
    expect(await send("/ramal")).toContain("RM 491.67 untuk kahwin, PS5");
    await remember("Padam tabung kahwin");
    expect(await send("/tabung")).toContain("RM 230.00 / RM 2,300.00");
    expect(await db.prisma.transaction.count()).toBe(0);
  });

  it("sends a PNG for this account only and falls back to a report on permanent rejection", async () => {
    await connect();
    await db.prisma.transaction.createMany({ data: [
      { userId: alice, categoryId: food, type: "EXPENSE", amount: "37.90", description: "Meal", occurredOn: parseDate("2026-11-05") },
      { userId: bob, categoryId: foreignCategory, type: "EXPENSE", amount: "999.99", description: "Foreign", occurredOn: parseDate("2026-11-05") },
    ] });
    expect((await deliver(messageUpdate(++sequence, "/carta 2026-11"))).status).toBe(200);
    expect(sendPhoto).toHaveBeenCalledOnce();
    const [chat, png, caption] = vi.mocked(sendPhoto).mock.calls[0];
    expect(chat).toBe(sender);
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(caption).toContain("Makanan & Minuman · RM 37.90");
    expect(caption).not.toContain("999.99");
    vi.mocked(sendPhoto).mockRejectedValueOnce(new TelegramTransportError(false));
    expect(await send("Tunjuk graf belanja 2026-11")).toContain("37.90");
    expect(await send("/carta 2026-13")).toContain("Bulan tidak sah");
    expect(sendPhoto).toHaveBeenCalledTimes(2);
  });

  it("compares equal days in a short month and sends a confirmed spend alert at most once", async () => {
    await connect();
    const date = new Date("2026-03-31T01:00:00Z");
    async function record(day: string, amount: string) {
      await db.prisma.transaction.create({ data: { userId: alice, categoryId: food, type: "EXPENSE", amount,
        description: "Synthetic delivery", occurredOn: parseDate(day) } });
    }
    await record("2026-02-28", "100.00");
    await record("2026-03-28", "149.99");
    await record("2026-03-31", "500.00");
    expect(await send("/amaran on")).toContain("Amaran belanja: hidup");
    expect((await runTelegramNotifications(date)).sent).toBe(0);
    await press((await pending()).id);
    expect((await runTelegramNotifications(date)).sent).toBe(0);
    await record("2026-03-15", "0.01");
    expect((await runTelegramNotifications(date)).sent).toBe(1);
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("RM 100.00 → RM 150.00"));
    expect((await runTelegramNotifications(date)).sent).toBe(0);
    await send("/amaran off");
    await press((await pending()).id);
    await record("2026-04-15", "1500.00");
    expect((await runTelegramNotifications(new Date("2026-04-30T01:00:00Z"))).sent).toBe(0);
  });

  it("requires confirmation, survives /cancel, supports selective erasure and isolates links", async () => {
    await connect();
    await db.prisma.telegramConnection.create({ data: { userId: bob, telegramUserId: foreignSender } });
    await send("Aku nak kumpul RM5,000 untuk kahwin.");
    const id = (await pending()).id;
    await press(id, "a", foreignSender);
    expect(await send("/memori")).toContain("Tiada memori");
    await press(id);
    await send("/cancel");
    expect(await send("/memori")).toContain("Sasaran kahwin · RM 5,000.00");
    expect(await send("/memori", foreignSender)).toContain("Tiada memori");
    await remember("Gaji aku masuk setiap 25 hari bulan");
    await remember("Lupakan gaji");
    const view = await send("/memori");
    expect(view).not.toContain("Hari gaji · 25");
    expect(view).toContain("Sasaran kahwin");
    await send("Padam semua memori");
    await press((await pending()).id);
    expect(await send("/memori")).toContain("Tiada memori");
    expect(await db.prisma.transaction.count()).toBe(0);
  });

  it("projects a goal from the confirmed monthly amount and current savings", async () => {
    await connect();
    await remember("Sasaran simpanan RM5000 untuk kahwin");
    expect(await send("Bila boleh capai sasaran?")).toContain("Simpan RM300 sebulan");
    await remember("Dah simpan RM800");
    await remember("Simpan RM300 sebulan");
    const forecast = await send("Bila aku boleh capai sasaran?");
    expect(forecast).toContain("14 bulan");
    expect(forecast).toContain(shiftMonth(todayInMalaysia().slice(0, 7), 14));
    expect(await send("Bila boleh capai simpanan RM10,000?")).toContain("31 bulan");
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
    await telegram.unlinkTelegram(alice);
    await connect();
    expect(await send("/memori")).toContain("Tiada memori");
  });

  it("checks editable drafts and expires the old confirmation before saving the revision", async () => {
    await connect();
    await send("Tadi aku makan RM20");
    const id = (await pending()).id;
    const deadline = new Date(Date.now() + 60_000);
    await db.prisma.pendingTelegramAction.update({ where: { id }, data: { expiresAt: deadline } });
    await press(id, "e");
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("Apa yang nak diubah?");
    expect(vi.mocked(sendMessage).mock.lastCall![2]?.inline_keyboard.flat().map(b => b.text)).toEqual(["Amaun", "Tarikh", "Kategori", "Nama"]);
    expect(await send("Eh silap, RM25 sebenarnya.")).toContain("RM 25.00");
    const next = (await pending()).id;
    expect(next).not.toEqual(id);
    expect((await pending()).expiresAt).toEqual(deadline);
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("Luput dalam 1 minit");
    await press(id);
    expect(await db.prisma.transaction.count()).toBe(0);
    await press(next);
    await press(next);
    expect(await db.prisma.transaction.count({ where: { amount: "25", userId: alice } })).toBe(1);
    expect(await send("/undo")).toContain("Padam transaksi");
    await press((await pending()).id);
    expect(await db.prisma.transaction.count()).toBe(0);
  });

  it("edits a price without command syntax and keeps the original deadline, ownership and approval boundary", async () => {
    await connect();
    await db.prisma.telegramConnection.create({ data: { userId: bob, telegramUserId: foreignSender } });
    await send("Kopi RM7.80 #Pagi");
    const original = await pending();
    await tap("Edit");
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("RM 7.80");
    await press(original.id, "ea0", foreignSender);
    expect((await pending()).kind).toBe("PROPOSAL");
    await tap("Amaun");
    const question = await pending();
    expect(question.kind).toBe("CLARIFICATION");
    expect(question.expiresAt).toEqual(original.expiresAt);
    expect(await send("0")).toContain("Berapa amaun yang betul?");
    expect(await send("total untuk tahun ni")).toContain("Bersih direkod");
    await send("/balance");
    expect((await pending()).id).toBe(question.id);
    await press(original.id);
    await press(question.id);
    expect(await db.prisma.transaction.count()).toBe(0);
    expect(await send("8.23")).toContain("RM 8.23");
    const updated = await pending();
    expect(updated.expiresAt).toEqual(original.expiresAt);
    expect(updated.payload).toMatchObject({ tags: ["Pagi"], transactions: [{ amount: "8.23", categoryId: food }] });
    await press(original.id, "ea0");
    expect((await pending()).id).toBe(updated.id);
    await press(updated.id);
    await press(updated.id);
    expect(await db.prisma.transaction.count()).toBe(1);
    expect((await db.prisma.transaction.findFirstOrThrow()).amount.toFixed(2)).toBe("8.23");
  });

  it("selects the right batch item and preserves category button identities when the available choices change", async () => {
    await connect();
    await send("Makan RM20 dan minyak RM60");
    await tap("Edit");
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("item yang mana");
    await tap(/^2\./);
    await tap("Kategori");
    await db.prisma.category.create({ data: { name: "AAA", userId: alice, transactionType: "EXPENSE" } });
    await tap("Makanan & Minuman");
    expect((await pending()).payload).toMatchObject({ transactions: [{ amount: "20.00" }, { amount: "60.00", categoryId: food }] });
    await tap("Edit");
    await tap(/^2\./);
    await tap("Nama");
    expect(await send("Nasi campur")).toContain("2. Nasi campur");
    expect(await db.prisma.transaction.count()).toBe(0);
  });

  it("lets the user go back, change wallet and date, and refuse an expired edit", async () => {
    await connect();
    await db.prisma.user.update({ where: { id: alice }, data: { walletsEnabled: true } });
    await db.prisma.financialAccount.create({ data: { userId: alice, name: "Pocket", kind: "CASH", isDefault: true } });
    const card = await db.prisma.financialAccount.create({ data: { userId: alice, name: "Card", kind: "BANK" } });
    await send("Kopi RM6.80");
    await tap("Edit");
    await tap("Tarikh");
    await tap("Kembali ke draf");
    expect((await pending()).kind).toBe("PROPOSAL");
    await tap("Edit");
    await tap("Dompet");
    await tap("Card");
    await tap("Edit");
    await tap("Tarikh");
    await send("2024-02-30");
    expect((await pending()).kind).toBe("CLARIFICATION");
    expect(await send("29/02/2024")).toContain("2024-02-29");
    expect((await pending()).payload).toMatchObject({ wallet: { id: card.id } });
    await tap("Edit");
    await tap("Kategori");
    await db.prisma.pendingTelegramAction.update({ where: { id: (await pending()).id }, data: { expiresAt: new Date(0) } });
    await tap("Makanan & Minuman");
    expect(await pending()).toBeNull();
    expect(await db.prisma.transaction.count()).toBe(0);
  });

  it("asks just for an amount on an editable budget and recognises English field prompts", async () => {
    await connect();
    await send("/language en");
    await press((await pending()).id);
    await send("Bajet makan bulan depan RM300");
    await tap("Edit");
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("correct amount");
    expect(await send("310.15")).toContain("310.15");
    expect((await pending()).payload).toMatchObject({ operation: "set_budget", amount: "310.15" });
    expect(await db.prisma.budget.count()).toBe(0);
  });

  it("asks which draft item, supports field edits and never changes a different item", async () => {
    await connect();
    await send("Makan RM20 dan minyak RM60");
    const id = (await pending()).id;
    expect(await send("Eh silap RM25")).toContain("Item mana");
    expect((await pending()).id).toBe(id);
    await send("Edit 2 RM55.45");
    await send("Edit 2 nama Tambang");
    await send("Edit 1 kategori Pengangkutan");
    await send("Edit 2 tarikh semalam");
    expect((await pending()).payload).toMatchObject({ transactions: [{ amount: "20.00" }, { amount: "55.45", description: "Tambang" }] });
    await send("Buang item 1");
    await press((await pending()).id);
    expect(await db.prisma.transaction.count()).toBe(1);
    expect((await db.prisma.transaction.findFirstOrThrow()).description).toBe("Tambang");
  });

  it("requires explicit duplicate approval even for a match that appeared after preview", async () => {
    await connect();
    await send("Makan RM12");
    const id = (await pending()).id;
    const match = { categoryId: food, amount: "12", description: "makan", occurredOn: parseDate(todayInMalaysia()), type: "EXPENSE" as const, userId: alice };
    await db.prisma.transaction.create({ data: match });
    await press(id);
    const warning = vi.mocked(sendMessage).mock.calls.at(-1)!;
    expect(warning[1]).toContain("mungkin berganda");
    const code = duplicateButton();
    await press(id);
    await press(id, "d");
    expect(await db.prisma.transaction.count()).toBe(1);
    await press(id, code);
    await press(id, code);
    expect(await db.prisma.transaction.count()).toBe(2);
    expect(await send("Makan RM12")).toContain("mungkin berganda");
    expect(await send("Edit RM15")).not.toContain("mungkin berganda");
    await press((await pending()).id, code);
    expect(await db.prisma.transaction.count()).toBe(2);
  });

  it("replays a failed expanded duplicate warning without accepting the previous button", async () => {
    await connect();
    const record = { userId: alice, categoryId: food, occurredOn: parseDate(todayInMalaysia()), type: "EXPENSE" as const };
    await db.prisma.transaction.create({ data: { ...record, description: "Makan", amount: "12" } });
    expect(await send("Makan RM12 dan kopi RM5")).toContain("Item 1 mungkin berganda");
    const id = (await pending()).id;
    const original = duplicateButton();
    await db.prisma.transaction.create({ data: { ...record, description: "Kopi", amount: "5" } });
    const tap = callbackUpdate(++sequence, id, Number(sender), original);
    vi.mocked(sendMessage).mockRejectedValueOnce(new TelegramTransportError(true));
    expect((await deliver(tap)).status).toBe(503);
    expect((await deliver(tap)).status).toBe(200);
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("Item 1, 2 mungkin berganda");
    const revised = duplicateButton();
    expect(revised).not.toBe(original);
    await press(id, original);
    expect(await db.prisma.transaction.count()).toBe(2);
    await press(id, revised);
    await press(id, revised);
    expect(await db.prisma.transaction.count()).toBe(4);
  });

  it("detects duplicate entries in the same batch but ignores an identical foreign transaction", async () => {
    await connect();
    await db.prisma.transaction.create({ data: { categoryId: foreignCategory, amount: "12", description: "Makan", occurredOn: parseDate(todayInMalaysia()), type: "EXPENSE", userId: bob } });
    expect(await send("Makan RM12")).not.toContain("mungkin berganda");
    expect(await send("Makan RM12 dan makan RM12")).toContain("Item 2 mungkin berganda");
    await press((await pending()).id, duplicateButton());
    expect(await db.prisma.transaction.count({ where: { userId: alice } })).toBe(2);
  });

  it("corrects invalid month follow-ups without retries or losing the review topic", async () => {
    await connect();
    await send("Susun bajet ikut tiga bulan lepas");
    expect(await send("2026-13")).toContain("Bulan tidak sah");
    expect(await send("1999-11")).toContain("Bulan tidak sah");
    expect(await send("2026-11")).toContain("2026-11");
    expect(await db.prisma.telegramUpdate.count({ where: { status: "FAILED" } })).toBe(0);
  });

  it("treats a bill number as a reference, keeping an explicit payment amount separate", async () => {
    await connect();
    const today = parseDate(todayInMalaysia());
    for (const [name, amount] of [["Synthetic A", "40"], ["Synthetic B", "90"]]) {
      await db.prisma.recurringBill.create({ data: { userId: alice, categoryId: food, name, amount, cadence: "MONTHLY", nextDueOn: today, dayOfMonth: today.getUTCDate() } });
    }
    expect(await send("/bills")).toContain("2. Synthetic B");
    expect(await send("Dah bayar bil 2")).toContain("Bayaran RM 90.00");
    expect(await send("Dah bayar bil 2 RM85")).toContain("Bayaran RM 85.00");
    await send("/cancel");
    expect(await send("Dah bayar bil 2")).toContain("Bil mana");
    expect(await send("2")).toContain("Bayaran RM 90.00");
    await press((await pending()).id);
    expect(await send("Ubah tarikh transaksi 1 ke 2100-12-31")).toContain("Tarikh bayaran");
    expect((await db.prisma.transaction.findFirstOrThrow()).amount.toFixed(2)).toBe("90.00");
  });

  it("uses the web starting balance for private daily forecasts and updates only after approval", async () => {
    await connect();
    const { savePlanning, getSalary } = await import("../../src/lib/finance/planning");
    const today = todayInMalaysia();
    const next = parseDate(today);
    next.setUTCDate(next.getUTCDate() + 10);
    const form = new FormData();
    for (const [key, value] of Object.entries({ operation: "paydayBalance", today, opening: "800.09",
      reserved: "100", nextPayday: next.toISOString().slice(0, 10) })) form.set(key, value);
    await savePlanning(alice, form);
    await db.prisma.transaction.create({ data: { categoryId: foreignCategory, userId: bob,
      type: "EXPENSE", amount: "500", description: "Synthetic", occurredOn: parseDate(today) } });
    expect(await send("/ramal")).toContain("Tinggal RM 700.09 · sehingga RM 70.00 sehari");
    expect(await send("Kalau beli RM50 sampai gaji?")).toContain("RM 70.00 → RM 65.00");
    expect(await db.prisma.transaction.count({ where: { userId: alice } })).toBe(0);
    await send("Makan RM12");
    expect((await getSalary(alice)).paydayBalance?.daily).toBe("70.00");
    await press((await pending()).id);
    expect((await getSalary(alice)).paydayBalance?.daily).toBe("68.80");
    expect(await send("/ramal")).toContain("Tinggal RM 688.09 · sehingga RM 68.80 sehari");
    expect(await send("Kalau beli RM689 sampai gaji?")).toContain("Kekurangan RM 0.91");
  });

  it("uses only the linked owner's pay cycle and scheduled occurrences without posting a purchase", async () => {
    await connect();
    const today = parseDate(todayInMalaysia());
    await remember("Gaji masuk setiap " + today.getUTCDate() + " haribulan");
    await db.prisma.transaction.create({ data: { categoryId: income, userId: alice, type: "INCOME", amount: "1000.50", description: "Synthetic", occurredOn: today } });
    for (const [userId, categoryId] of [[alice, food], [bob, foreignCategory]]) {
      await db.prisma.recurringBill.create({ data: { userId, categoryId, name: "Synthetic TV", amount: "100.25", cadence: "MONTHLY", paymentLimit: 3, dayOfMonth: today.getUTCDate(), nextDueOn: today } });
    }
    expect(await send("/ramal")).toContain("Tinggal RM 900.25");
    expect(await send("Kalau aku beli iPhone RM300, cukup tak sampai gaji?")).toContain("Tinggal RM 600.25");
    expect(await send("Kalau beli RM901 sampai gaji?")).toContain("Kekurangan RM 0.75");
    expect(await send("Kalau aku berhenti langgan Synthetic TV, berapa boleh jimat setahun?")).toContain("RM 300.75");
    expect(await db.prisma.transaction.count()).toBe(1);
    expect(await db.prisma.recurringBill.count({ where: { active: true } })).toBe(2);
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
  });
});

describe("complete secret-authenticated webhook to Prisma flow", () => {
  it("links, clarifies an amount, rejects casual approval, saves once and handles redelivery", async () => {
    const issued = await telegram.createLinkToken(alice);
    expect((await deliver(messageUpdate(100, `/start ${issued.token}`))).status).toBe(200);
    expect(await telegram.resolveTelegramUser(sender)).toBeNull();
    const code = /Kod pengesahan DuitFlow: ([A-Za-z0-9_-]{16})/.exec(vi.mocked(sendMessage).mock.calls[0][1])?.[1];
    expect(await telegram.confirmTelegramLink(alice, code)).toBe(true);
    expect(await telegram.resolveTelegramUser(sender)).toMatchObject({ id: alice });
    expect((await deliver(messageUpdate(101, "Makan"))).status).toBe(200);
    expect((await telegram.getPendingAction(alice, sender))?.kind).toBe("CLARIFICATION");
    expect(await db.prisma.transaction.count()).toBe(0);
    expect((await deliver(messageUpdate(102, "RM12"))).status).toBe(200);
    const pending = await telegram.getPendingAction(alice, sender);
    expect(pending?.kind).toBe("PROPOSAL");
    const markup = vi.mocked(sendMessage).mock.calls.findLast((call) => call[2])?.[2];
    expect(markup?.inline_keyboard[0][0].callback_data).toBe(`a:${pending!.id}`);
    expect((await deliver(messageUpdate(103, "ya"))).status).toBe(200);
    expect(await db.prisma.transaction.count()).toBe(0);
    expect((await deliver(callbackUpdate(104, pending!.id))).status).toBe(200);
    expect(await db.prisma.transaction.count({ where: { userId: alice, source: "TELEGRAM" } })).toBe(1);
    const sent = vi.mocked(sendMessage).mock.calls.length;
    expect((await deliver(callbackUpdate(104, pending!.id))).status).toBe(200);
    expect(vi.mocked(sendMessage).mock.calls.length).toBe(sent);
    expect((await deliver(callbackUpdate(105, pending!.id))).status).toBe(200);
    expect(await db.prisma.transaction.count()).toBe(1);
    expect(answerCallbackQuery).toHaveBeenCalledWith("callback-105", expect.any(String));
    expect(await db.prisma.telegramUpdate.findMany({ where: { status: "DONE" } })).toHaveLength(6);
  });

  it("orders cancellations, proposals and callbacks even when delivery fails or messages arrive late", async () => {
    await connect();
    await deliver(messageUpdate(1, "Makan RM12"));
    const cancel = messageUpdate(2, "/cancel");
    vi.mocked(sendMessage).mockRejectedValueOnce(new TelegramTransportError(true));
    expect((await deliver(cancel)).status).toBe(503);
    await deliver(messageUpdate(3, "Makan RM20"));
    const newer = await telegram.getPendingAction(alice, sender);
    expect(newer).toBeTruthy();
    expect((await deliver(cancel)).status).toBe(200);
    expect((await telegram.getPendingAction(alice, sender))?.id).toBe(newer!.id);
    await deliver(messageUpdate(5, "/cancel"));
    await deliver(messageUpdate(4, "Makan RM30"));
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
    await deliver(messageUpdate(8, "Makan RM40"));
    const latest = await telegram.getPendingAction(alice, sender);
    await deliver(messageUpdate(6, "Makan RM50"));
    await deliver(callbackUpdate(7, latest!.id));
    expect((await telegram.getPendingAction(alice, sender))?.id).toBe(latest!.id);
    expect(await db.prisma.transaction.count()).toBe(0);
    await deliver(callbackUpdate(10, latest!.id));
    await deliver(messageUpdate(9, "Makan RM60"));
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
    expect((await db.prisma.transaction.findFirstOrThrow()).amount.toFixed(2)).toBe("40.00");
  });

  it("accepts a reseeded Telegram sequence after a week of inactivity", async () => {
    await connect();
    await deliver(messageUpdate(500, "/cancel"));
    await db.prisma.telegramConnection.update({ where: { userId: alice }, data: { pendingUpdatedAt: new Date(Date.now() - 8 * 86_400_000) } });
    await deliver(messageUpdate(10, "Makan RM12"));
    expect((await telegram.getPendingAction(alice, sender))?.kind).toBe("PROPOSAL");
  });

  it("clears only the temporary contexts that predate a delayed cancellation", async () => {
    await connect();
    await deliver(messageUpdate(35, "Makan RM12"));
    await deliver(messageUpdate(40, "Berapa baki hari ini?"));
    await deliver(messageUpdate(38, "/cancel"));
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
    const link = await db.prisma.telegramConnection.findUniqueOrThrow({ where: { userId: alice } });
    expect(link.financeTopic).toMatchObject({ updateId: 40, query: { view: "NET" } });
    expect(link.recordContextUpdateId).toBe(BigInt(40));
    expect(link.dialogueUpdateId).toBe(BigInt(38));
  });

  it("retries a network timeout without losing the intake and keeps a committed approval idempotent", async () => {
    await connect();
    vi.mocked(sendMessage).mockRejectedValueOnce(new TelegramTransportError(true));
    expect((await deliver(messageUpdate(200, "Makan RM12"))).status).toBe(503);
    expect((await db.prisma.telegramUpdate.findUniqueOrThrow({ where: { telegramUpdateId: BigInt(200) } })).status).toBe("FAILED");
    expect((await deliver(messageUpdate(200, "Makan RM12"))).status).toBe(200);
    const pending = await telegram.getPendingAction(alice, sender);
    expect(pending?.kind).toBe("PROPOSAL");
    expect((await db.prisma.telegramUpdate.findUniqueOrThrow({ where: { telegramUpdateId: BigInt(200) } })).attempts).toBe(2);
    vi.mocked(sendMessage).mockRejectedValueOnce(new TelegramTransportError(true));
    expect((await deliver(callbackUpdate(201, pending!.id))).status).toBe(503);
    expect(await db.prisma.transaction.count()).toBe(1);
    expect((await deliver(callbackUpdate(201, pending!.id))).status).toBe(200);
    expect(await db.prisma.transaction.count()).toBe(1);
  });

  it("reuses the original message action after a completion failure even if approval already committed", async () => {
    await connect();
    vi.spyOn(updateState, "finishTelegramUpdate").mockRejectedValueOnce(new Error("SYNTHETIC_STATE_TIMEOUT"));
    expect((await deliver(messageUpdate(250, "Makan RM12"))).status).toBe(503);
    const original = await telegram.getActionForUpdate(alice, sender, 250);
    expect(original?.kind).toBe("PROPOSAL");
    expect((await deliver(callbackUpdate(251, original!.id))).status).toBe(200);
    expect(await db.prisma.transaction.count()).toBe(1);
    expect((await deliver(messageUpdate(250, "Makan RM12"))).status).toBe(200);
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
    expect(await db.prisma.pendingTelegramAction.count({ where: { userId: alice } })).toBe(1);
    expect(await db.prisma.transaction.count()).toBe(1);
    expect(sendMessage).toHaveBeenCalledWith(sender, expect.stringContaining("sudah diproses"), undefined);
    vi.restoreAllMocks();
  });

  it("does not disclose financial data to unlinked senders or groups and answers invalid callbacks", async () => {
    expect((await deliver(messageUpdate(300, "/balance"))).status).toBe(200);
    expect(sendMessage).toHaveBeenCalledWith(sender, expect.stringContaining("belum disambungkan"), undefined);
    vi.mocked(sendMessage).mockClear();
    expect((await deliver(messageUpdate(301, "/report", Number(sender), "group"))).status).toBe(200);
    expect(sendMessage).not.toHaveBeenCalled();
    expect(await db.prisma.telegramUpdate.count()).toBe(1);
    expect((await deliver(callbackUpdate(302, crypto.randomUUID()))).status).toBe(200);
    expect(answerCallbackQuery).toHaveBeenCalled();
    expect(await db.prisma.transaction.count()).toBe(0);
  });

  it("queries only stored owner records and cancels an existing clarification on a command", async () => {
    await connect();
    const turn = await directTurns();
    const pending = await telegram.replacePendingAction(alice, sender, "PROPOSAL", proposal(food), turn());
    await telegram.approvePendingAction(alice, sender, turn(), pending!.id);
    await deliver(messageUpdate(400, "Makan"));
    expect((await telegram.getPendingAction(alice, sender))?.kind).toBe("CLARIFICATION");
    await deliver(messageUpdate(401, "/balance 2026-11"));
    expect(sendMessage).toHaveBeenCalledWith(sender, expect.stringContaining("RM 12.50"), undefined);
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
    await deliver(messageUpdate(404, "/report 2026-11"));
    expect(sendMessage).toHaveBeenCalledWith(sender, expect.stringContaining("Makanan & Minuman: RM 12.50"), undefined);
    await deliver(messageUpdate(405, "/budget 2026-11"));
    expect(sendMessage).toHaveBeenCalledWith(sender, expect.stringContaining("Tiada bajet"), undefined);
    await deliver(messageUpdate(406, "/help"));
    expect(sendMessage).toHaveBeenCalledWith(sender, expect.stringContaining("Hari ini saya isi minyak RM60 dan bayar tol RM8"), undefined);
    await deliver(messageUpdate(407, "/link"));
    expect(sendMessage).toHaveBeenCalledWith(sender, expect.stringContaining("masukkan kod"), undefined);
    await deliver(messageUpdate(402, "kopi RM8 lepas tu minyak RM40"));
    expect((await telegram.getPendingAction(alice, sender))?.kind).toBe("PROPOSAL");
    await deliver(messageUpdate(403, "/cancel"));
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
    expect(await db.prisma.transaction.count()).toBe(1);
  });

  it("replies to meal small talk without opening or interrupting a financial clarification", async () => {
    await connect();
    expect((await deliver(messageUpdate(690, "hello dah makan ke"))).status).toBe(200);
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith(sender, "Kalau bot boleh makan, saya dah pesan nasi lemak 😄", undefined);
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
    await deliver(messageUpdate(691, "Makan"));
    const clarification = await telegram.getPendingAction(alice, sender);
    expect(clarification?.kind).toBe("CLARIFICATION");
    await deliver(messageUpdate(692, "Awak dah makan?"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("nasi lemak"), undefined);
    expect((await telegram.getPendingAction(alice, sender))?.id).toBe(clarification?.id);
    await deliver(messageUpdate(693, "RM12"));
    expect(await telegram.getPendingAction(alice, sender)).toMatchObject({
      kind: "PROPOSAL", payload: { transactions: [{ amount: "12.00", categoryId: food }] },
    });
    expect(await db.prisma.transaction.count()).toBe(0);
  });

  it("handles greetings, a multi-purchase message, missing amounts and monthly totals in casual Malay", async () => {
    await connect();
    await deliver(messageUpdate(700, "hi"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Hai!"), undefined);
    await deliver(messageUpdate(701, "Harini aku beli KFC RM20 dan pergi karaoke 30"));
    const purchases = await telegram.getPendingAction(alice, sender);
    expect(purchases).toMatchObject({ kind: "PROPOSAL", payload: { transactions: [
      { description: "KFC", amount: "20.00", categoryId: food, type: "EXPENSE" },
      { description: "karaoke", amount: "30.00", type: "EXPENSE" },
    ] } });
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringMatching(/Makanan & Minuman[\s\S]*Hiburan/), expect.anything());
    expect(await db.prisma.transaction.count()).toBe(0);
    await deliver(callbackUpdate(702, purchases!.id));
    await db.prisma.transaction.create({ data: { userId: bob, categoryId: foreignCategory, amount: "999", description: "Synthetic foreign", occurredOn: parseDate(todayInMalaysia()), type: "EXPENSE", source: "WEB" } });
    await deliver(messageUpdate(703, "Hi, berapa aku spend bulan ni."));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringMatching(/Jumlah belanja.*RM 50\.00/), undefined);
    await deliver(messageUpdate(699, "bagi report perbenjaan ku bulan ni"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender,
      expect.stringContaining("Jumlah belanja: RM 50.00\nBelanja mengikut kategori\nHiburan: RM 30.00\nMakanan & Minuman: RM 20.00"), undefined);

    await deliver(messageUpdate(704, "aku belanja awek makan"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Berapa amaun"), undefined);
    await deliver(messageUpdate(705, "RM25 je"));
    expect((await telegram.getPendingAction(alice, sender))?.payload).toMatchObject({ transactions: [{ amount: "25.00", categoryId: food, type: "EXPENSE" }] });

    await deliver(messageUpdate(706, "aku dapat duit poket daripada abang"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Berapa amaun"), undefined);
    await deliver(messageUpdate(707, "RM50"));
    const pocketMoney = await telegram.getPendingAction(alice, sender);
    expect(pocketMoney).toMatchObject({ kind: "PROPOSAL", payload: { transactions: [{ amount: "50.00", type: "INCOME" }] } });
    await deliver(callbackUpdate(708, pocketMoney!.id));
    await deliver(messageUpdate(709, "berapa duit aku dapat bulan ni"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringMatching(/Jumlah pendapatan.*RM 50\.00/), undefined);
    expect(await db.prisma.transaction.count({ where: { userId: alice } })).toBe(3);
  });

  it("clarifies, lists, creates and records payment for a bill with separate approvals", async () => {
    await connect();
    await db.prisma.recurringBill.create({ data: { userId: bob, categoryId: foreignCategory, name: "ShopeePay", amount: "999.99", cadence: "MONTHLY", nextDueOn: parseDate(todayInMalaysia()), dayOfMonth: 1 } });
    await deliver(messageUpdate(709, "Ada bil kena bayar tak?"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Tiada bil"), undefined);
    await deliver(messageUpdate(710, "Aku ada bil kena bayar"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Bil apa"), undefined);
    await deliver(messageUpdate(711, "Bil ShopeePay kena bayar"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Berapa amaun bil ShopeePay"), undefined);
    await deliver(messageUpdate(712, "RM30"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Bila bil ShopeePay"), undefined);
    await deliver(messageUpdate(713, "2024-01-31"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("bulanan atau tahunan"), undefined);
    await deliver(messageUpdate(714, "setiap bulan"));
    const creation = await telegram.getPendingAction(alice, sender);
    expect(creation).toMatchObject({ kind: "PROPOSAL", payload: { operation: "create_bill", bill: { name: "ShopeePay", cadence: "MONTHLY", amount: "30.00" } } });
    expect(await db.prisma.recurringBill.count({ where: { userId: alice } })).toBe(0);
    await deliver(messageUpdate(715, "ya"));
    expect(await db.prisma.recurringBill.count({ where: { userId: alice } })).toBe(0);
    await deliver(callbackUpdate(716, creation!.id));
    await deliver(callbackUpdate(717, creation!.id));
    expect(await db.prisma.recurringBill.count({ where: { userId: alice } })).toBe(1);
    expect(await db.prisma.transaction.count()).toBe(0);
    await deliver(messageUpdate(718, "bila kena bayar bil shopeepay?"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("RM 30.00 pada 2024-01-31"), undefined);
    await deliver(messageUpdate(719, "/bills"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("2024-01-31 (tertunggak)"), undefined);
    await deliver(messageUpdate(720, "Aku dah bayar bil shopeepay RM32 semalam"));
    const payment = await telegram.getPendingAction(alice, sender);
    expect(payment).toMatchObject({ kind: "PROPOSAL", payload: { operation: "pay_bill", nextDueOn: "2024-01-31", payment: { amount: "32.00" } } });
    expect(await db.prisma.transaction.count()).toBe(0);
    await deliver(callbackUpdate(721, payment!.id, Number(sender), "es4"));
    const reviewed = await telegram.getPendingAction(alice, sender);
    expect(reviewed?.id).not.toBe(payment!.id);
    expect(await db.prisma.transaction.count()).toBe(0);
    await deliver(callbackUpdate(722, reviewed!.id));
    await deliver(callbackUpdate(723, reviewed!.id));
    const saved = await db.prisma.transaction.findMany();
    expect(saved.map((row) => [row.userId, row.amount.toFixed(2), row.type, row.source])).toEqual([[alice, "32.00", "EXPENSE", "TELEGRAM"]]);
    const bill = await db.prisma.recurringBill.findFirstOrThrow({ where: { userId: alice } });
    expect(bill.nextDueOn.toISOString().slice(0, 10)).toBe("2024-02-29");
    expect(bill.version).toBe(1);
  });

  it("keeps planned bills out of spent totals and rejects a stale payment after the web schedule changes", async () => {
    await connect();
    await deliver(messageUpdate(730, "Bil telefon RM80 setiap bulan, kena bayar esok"));
    const action = await telegram.getPendingAction(alice, sender);
    expect(action).toMatchObject({ kind: "PROPOSAL", payload: { operation: "create_bill", bill: { name: "telefon", amount: "80.00" } } });
    await deliver(callbackUpdate(731, action!.id));
    await deliver(messageUpdate(732, "berapa aku spend bulan ni?"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("RM 0.00"), undefined);
    await deliver(messageUpdate(733, "Dah bayar bil telefon"));
    const payment = await telegram.getPendingAction(alice, sender);
    expect(payment).toMatchObject({ kind: "PROPOSAL", payload: { operation: "pay_bill" } });
    await db.prisma.recurringBill.updateMany({ where: { userId: alice }, data: { version: { increment: 1 }, amount: "85" } });
    await deliver(callbackUpdate(734, payment!.id));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Butiran bil sudah berubah"), undefined);
    expect(await db.prisma.transaction.count()).toBe(0);
  });

  it("handles natural bill commands and asks which bill an unnamed payment refers to", async () => {
    await connect();
    const today = parseDate(todayInMalaysia());
    const daysFromToday = (days: number) => {
      const date = new Date(today);
      date.setUTCDate(date.getUTCDate() + days);
      return date;
    };
    const [first, later] = [daysFromToday(35), daysFromToday(40)];
    await db.prisma.recurringBill.createMany({ data: [
      { userId: alice, categoryId: food, name: "ShopeePay", amount: "25", cadence: "MONTHLY", nextDueOn: first, dayOfMonth: first.getUTCDate() },
      { userId: alice, categoryId: food, name: "Synthetic later", amount: "50", cadence: "MONTHLY", nextDueOn: later, dayOfMonth: later.getUTCDate() },
      { userId: alice, categoryId: food, name: "Synthetic overdue", amount: "50", cadence: "MONTHLY", nextDueOn: daysFromToday(-1), dayOfMonth: daysFromToday(-1).getUTCDate() },
      { userId: alice, categoryId: food, name: "Synthetic paused", amount: "50", cadence: "MONTHLY", nextDueOn: today, dayOfMonth: today.getUTCDate(), active: false },
      { userId: bob, categoryId: foreignCategory, name: "Synthetic foreign", amount: "999", cadence: "MONTHLY", nextDueOn: today, dayOfMonth: today.getUTCDate() },
    ] });
    await deliver(messageUpdate(750, "tambah bil"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Bil apa"), undefined);
    await deliver(messageUpdate(751, "bil terdekat apa"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining(`Bil terdekat\nBil ShopeePay perlu dibayar RM 25.00 pada ${first.toISOString().slice(0, 10)}`), undefined);
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();

    await deliver(messageUpdate(756, "kemas kini bil ShopeePay dah dibayar RM24 semalam"));
    expect(await telegram.getPendingAction(alice, sender)).toMatchObject({
      kind: "PROPOSAL", payload: { operation: "pay_bill", name: "ShopeePay", payment: { amount: "24.00", occurredOn: daysFromToday(-1).toISOString().slice(0, 10) } },
    });
    await deliver(messageUpdate(757, "Dah bayar bil"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Bil mana yang dah dibayar?"), undefined);
    const paymentQuestion = await telegram.getPendingAction(alice, sender);
    expect(paymentQuestion).toMatchObject({ kind: "CLARIFICATION", payload: { operation: "pay_bill" } });
    await deliver(messageUpdate(758, "Synthetic foreign"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("tak jumpa bil aktif"), undefined);
    expect((await telegram.getPendingAction(alice, sender))?.id).toBe(paymentQuestion?.id);

    await deliver(messageUpdate(759, "ShopeePay"));
    const proposal = await telegram.getPendingAction(alice, sender);
    expect(proposal).toMatchObject({ kind: "PROPOSAL", payload: { operation: "pay_bill", name: "ShopeePay", payment: { amount: "25.00" } } });
    expect(await db.prisma.transaction.count()).toBe(0);
    await deliver(callbackUpdate(760, proposal!.id));
    expect(await db.prisma.transaction.findFirst()).toMatchObject({ userId: alice, description: "ShopeePay", type: "EXPENSE", source: "TELEGRAM" });
    expect(await db.prisma.recurringBill.findFirst({ where: { userId: alice, name: "ShopeePay" } })).toMatchObject({ version: 1 });
  });
});

describe("Telegram record tools through the webhook", () => {
  async function say(id: number, text: string, identity = sender) {
    expect((await deliver(messageUpdate(id, text, Number(identity)))).status).toBe(200);
    return vi.mocked(sendMessage).mock.lastCall?.[1] ?? "";
  }

  async function confirm(updateId: number, pendingId: string, identity = sender) {
    expect((await deliver(callbackUpdate(updateId, pendingId, Number(identity)))).status).toBe(200);
  }

  async function pendingId() {
    const row = await telegram.getPendingAction(alice, sender);
    expect(row?.kind).toBe("PROPOSAL");
    return row!.id;
  }

  function expense(description: string, amount: string, occurredOn = todayInMalaysia(), userId = alice, categoryId = food) {
    return db.prisma.transaction.create({ data: { userId, categoryId, type: "EXPENSE", description, amount, occurredOn: parseDate(occurredOn) } });
  }

  it("separates daily net from monthly totals and supports a previous-day follow-up", async () => {
    await connect();
    const today = todayInMalaysia();
    const yesterday = parseDate(today);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    await expense("Today", "1", today);
    await expense("Yesterday", "80", yesterday.toISOString().slice(0, 10));
    await expense("Not mine", "125", today, bob, foreignCategory);
    const daily = await say(1000, "Berapa bersih hari ini?");
    expect(daily).toContain(today);
    expect(daily).toContain("−RM 1.00");
    expect(await say(1001, "Berapa baki hari ini?")).toBe(daily);
    expect(await say(1002, "Semalam pula?")).toContain("−RM 80.00");
    expect(await say(1003, "What's my net today?")).toBe(daily);
  });

  it("routes an explicit saved-record rename past a live draft and requires fresh approval", async () => {
    await connect();
    const row = await expense("Original", "15");
    await say(1010, "/report");
    await say(1011, "Makan RM20");
    const draft = await pendingId();
    await say(1012, "Edit nama transaksi 1 ke Tambang");
    const edit = await telegram.getPendingAction(alice, sender);
    expect(edit).toMatchObject({ payload: { operation: "change_transaction", record: { id: row.id }, change: { mode: "rename", description: "Tambang" } } });
    await confirm(1013, draft);
    expect((await db.prisma.transaction.findFirstOrThrow()).description).toBe("Original");
    await confirm(1014, edit!.id);
    expect(await db.prisma.transaction.count()).toBe(1);
    expect((await db.prisma.transaction.findFirstOrThrow()).description).toBe("Tambang");
  });

  it("answers a filtered history question, follows a new range and ranks all matches before editing by number", async () => {
    await connect();
    await db.prisma.telegramConnection.create({ data: { userId: bob, telegramUserId: foreignSender } });
    const first = await expense("Grab synthetic", "11.10", "2024-02-29");
    await expense("Grab foreign", "999.99", "2024-02-29", bob, foreignCategory);
    await expense("Different", "100", "2024-02-29");
    await expense("Grab March", "50", "2024-03-01");
    for (let i = 1; i <= 5; i++) await expense("Grab example", "0.10", "2024-02-29");
    const answer = await say(2000, "How much did I spend at Grab 2024-02-01 to 2024-02-29?");
    expect(answer).toContain("RM 11.60 · 6 rekod · purata RM 1.93");
    expect(answer).not.toMatch(/foreign|March|Different/);
    expect(await say(2001, "Yang paling mahal?")).toContain("1. Grab synthetic");
    expect(await say(2002, "Yang paling mahal?", foreignSender)).not.toContain("Grab synthetic");
    expect(await say(2003, "Ubah tarikh transaksi 1 ke 2024-02-28")).toContain("2024-02-29 → 2024-02-28");
    const action = await pendingId();
    await confirm(2004, action, foreignSender);
    expect((await db.prisma.transaction.findUniqueOrThrow({ where: { id: first.id } })).occurredOn).toEqual(parseDate("2024-02-29"));
    await confirm(2005, action);
    expect((await db.prisma.transaction.findUniqueOrThrow({ where: { id: first.id } })).occurredOn).toEqual(parseDate("2024-02-28"));
    expect(await say(2006, "2024-03 pula?")).toContain("Grab March");
    await say(2007, "/cancel");
    expect(await say(2008, "Yang paling mahal?")).not.toContain("Grab March");
    expect(await say(2009, "Cari transaksi Grab 2024-02-30")).toContain("Pilih satu tempoh");
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
  });

  it("renames and recategorizes a selected record only after approval and refuses a stale destination", async () => {
    await connect();
    const row = await expense("Synthetic ride", "10");
    expect(await say(2100, "Cari transaksi ride hari ini")).toContain("Synthetic ride");
    expect(await say(2101, "Tukar nama transaksi 1 kepada Synthetic taxi")).toContain("Synthetic ride → Synthetic taxi");
    expect((await db.prisma.transaction.findUniqueOrThrow({ where: { id: row.id } })).description).toBe("Synthetic ride");
    await confirm(2102, await pendingId());
    expect(await say(2103, "Ubah kategori transaksi tu ke Gaji")).toContain("jenis transaksi");
    expect(await say(2104, "Ubah kategori transaksi tu ke Pengangkutan")).toContain("Makanan & Minuman → Pengangkutan");
    const stale = await pendingId();
    await db.prisma.category.updateMany({ where: { userId: alice, name: "Pengangkutan" }, data: { name: "Transportasi" } });
    await confirm(2105, stale);
    expect((await db.prisma.transaction.findUniqueOrThrow({ where: { id: row.id } })).categoryId).toBe(food);
    await say(2106, "Change category of transaction 1 to Transportasi");
    const action = await pendingId();
    await confirm(2107, action);
    await confirm(2108, action);
    expect(await db.prisma.transaction.findUniqueOrThrow({ where: { id: row.id }, include: { category: true } }))
      .toMatchObject({ description: "Synthetic taxi", category: { name: "Transportasi" } });
    await say(2109, "delete all transactions");
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
  });

  it("manages categories and removes only the reviewed budget while protecting used categories", async () => {
    await connect();
    await say(2200, "Tambah kategori belanja Sukan");
    expect(await db.prisma.category.count({ where: { name: "Sukan" } })).toBe(0);
    await confirm(2201, await pendingId());
    expect(await say(2202, "/kategori")).toContain("Sukan");
    await say(2203, "Tukar nama kategori Sukan kepada Gim");
    await confirm(2204, await pendingId());
    await say(2205, "Bajet Gim 2026-12 RM90");
    await confirm(2206, await pendingId());
    await say(2207, "Padam kategori Gim");
    await confirm(2208, await pendingId());
    expect(await db.prisma.category.count({ where: { name: "Gim" } })).toBe(1);
    expect(await say(2209, "Padam bajet Gim 2026-12")).toContain("RM 90.00");
    const stale = await pendingId();
    await db.prisma.budget.updateMany({ where: { userId: alice }, data: { limitAmount: "91" } });
    await confirm(2210, stale);
    expect(await db.prisma.budget.count()).toBe(1);
    await say(2211, "Delete budget Gim 2026-12");
    await confirm(2212, await pendingId());
    expect(await db.prisma.budget.count()).toBe(0);
    await say(2213, "Padam kategori Gim");
    await confirm(2214, await pendingId());
    expect(await db.prisma.category.count({ where: { name: "Gim" } })).toBe(0);
  });

  it("edits, pauses, resumes and removes only an owned bill on its reviewed version", async () => {
    await connect();
    for (const [userId, categoryId] of [[alice, food], [bob, foreignCategory]]) {
      await db.prisma.recurringBill.create({ data: { userId, categoryId, name: "Synthetic Internet", amount: "70", cadence: "MONTHLY", nextDueOn: parseDate("2026-10-01"), dayOfMonth: 1 } });
    }
    const owned = () => db.prisma.recurringBill.findFirstOrThrow({ where: { userId: alice } });
    await say(2300, "/bills");
    expect(await say(2301, "Ubah bil 1 kepada RM90")).toContain("RM 70.00 → RM 90.00");
    await confirm(2302, await pendingId());
    expect((await owned()).amount.toFixed(2)).toBe("90.00");
    await say(2303, "Jeda bil Synthetic Internet");
    await confirm(2304, await pendingId());
    expect((await owned()).active).toBe(false);
    await say(2305, "Resume bill Synthetic Internet");
    await confirm(2306, await pendingId());
    expect((await owned()).active).toBe(true);
    await say(2307, "Padam bil Synthetic Internet");
    const stale = await pendingId();
    await db.prisma.recurringBill.updateMany({ where: { userId: alice }, data: { version: { increment: 1 } } });
    await confirm(2308, stale);
    expect(await db.prisma.recurringBill.count()).toBe(2);
    await say(2309, "Delete bill Synthetic Internet");
    await confirm(2310, await pendingId());
    expect(await db.prisma.recurringBill.findMany()).toMatchObject([{ userId: bob, version: 0 }]);
    expect(await db.prisma.transaction.count()).toBe(0);
  });

  it("combines a private monthly check-in with due bills and drills into a monthly answer", async () => {
    await connect();
    await expense("Synthetic coffee", "4.50");
    await expense("Private meal", "900", todayInMalaysia(), bob, foreignCategory);
    await db.prisma.recurringBill.create({ data: { userId: alice, categoryId: food, name: "Synthetic plan", amount: "70", cadence: "MONTHLY", nextDueOn: parseDate(todayInMalaysia()), dayOfMonth: 1 } });
    const overview = await say(2350, "How am I doing?");
    expect(overview).toContain("Belanja RM 4.50");
    expect(overview).toContain("Synthetic plan");
    expect(overview).not.toContain("900.00");
    await say(2351, "Berapa belanja makan bulan ni?");
    expect(await say(2352, "Show me those transactions")).toContain("Synthetic coffee");
    expect(await say(2353, "Change the first one to RM6")).toContain("RM 4.50 → RM 6.00");
    const action = await pendingId();
    await say(2354, "/cancel");
    await confirm(2355, action);
    expect((await db.prisma.transaction.findFirstOrThrow({ where: { userId: alice } })).amount.toFixed(2)).toBe("4.50");
  });

  it("disambiguates KFC, shows before/after, rejects foreign taps and applies edit and undo once", async () => {
    await connect();
    await db.prisma.telegramConnection.create({ data: { userId: bob, telegramUserId: foreignSender } });
    const foreign = await expense("KFC foreign", "999.00", todayInMalaysia(), bob, foreignCategory);
    const first = await expense("KFC lunch", "20.00");
    const second = await expense("KFC dinner", "17.00");
    const choices = await say(1000, "Tukar KFC tadi kepada RM25");
    expect(choices).toMatch(/1\. KFC dinner[\s\S]*2\. KFC lunch/);
    expect(choices).not.toContain(foreign.description);
    const preview = await say(1001, "yang kedua");
    expect(preview).toContain("KFC lunch");
    expect(preview).toContain("RM 20.00 → RM 25.00");
    const edit = await pendingId();
    await confirm(1002, edit, foreignSender);
    expect((await db.prisma.transaction.findUniqueOrThrow({ where: { id: first.id } })).amount.toFixed(2)).toBe("20.00");
    await confirm(1003, edit);
    await confirm(1003, edit);
    await confirm(1004, edit);
    expect((await db.prisma.transaction.findUniqueOrThrow({ where: { id: first.id } })).amount.toFixed(2)).toBe("25.00");
    expect(await say(1005, "Undo catatan terakhir")).toContain("KFC dinner");
    const undo = await pendingId();
    expect(await db.prisma.transaction.count()).toBe(3);
    await confirm(1006, undo);
    await confirm(1007, undo);
    expect(await db.prisma.transaction.findUnique({ where: { id: second.id } })).toBeNull();
    expect(await db.prisma.transaction.count()).toBe(2);
    expect(await say(1008, "Tukar KFC foreign tadi kepada RM1")).toContain("tak jumpa transaksi");
  });

  it("ties transaction references to the latest list in the same chat and rejects expired or changed records", async () => {
    await connect();
    await db.prisma.telegramConnection.create({ data: { userId: bob, telegramUserId: foreignSender } });
    const row = await expense("Synthetic KFC", "20.00");
    await say(1100, "/report");
    expect(await say(1101, "transaksi tu")).toContain("Synthetic KFC");
    expect(await say(1102, "transaksi tu", foreignSender)).not.toContain("Synthetic KFC");
    expect(await say(1103, "Tukar transaksi tu kepada RM25")).toContain("RM 20.00 → RM 25.00");
    const stale = await pendingId();
    await db.prisma.transaction.update({ where: { id: row.id }, data: { amount: "21.00" } });
    await confirm(1104, stale);
    expect(vi.mocked(sendMessage).mock.lastCall?.[1]).toContain("Butiran sudah berubah");
    expect((await db.prisma.transaction.findUniqueOrThrow({ where: { id: row.id } })).amount.toFixed(2)).toBe("21.00");
    await db.prisma.telegramConnection.update({ where: { userId: alice }, data: { recordContextExpiresAt: new Date(0) } });
    expect(await say(1105, "Tukar transaksi tu kepada RM66")).toContain("tak jumpa transaksi");
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
    await say(1106, "Undo catatan terakhir");
    const expired = await pendingId();
    await db.prisma.pendingTelegramAction.update({ where: { id: expired }, data: { expiresAt: new Date(0) } });
    await confirm(1107, expired);
    expect(await db.prisma.transaction.count()).toBe(1);
    await expense("Synthetic legacy payment", "14.00").then((legacy) =>
      db.prisma.transaction.update({ where: { id: legacy.id }, data: { paymentTrackingKnown: false } }));
    expect(await say(1108, "Undo catatan terakhir")).toContain("Rekod lama ini");
    expect(await db.prisma.transaction.count()).toBe(2);
  });

  it("uses the Malaysian next month and preserves an existing budget warning while guarding stale approvals", async () => {
    await connect();
    const period = shiftMonth(todayInMalaysia().slice(0, 7), 1);
    const [year, month] = period.split("-").map(Number);
    const key = { userId: alice, categoryId: food, year, month };
    const create = await say(1200, "Bajet makan bulan depan RM400");
    expect(create).toContain(period);
    expect(create).toContain("Had lama: belum ditetapkan");
    expect(create).toContain("Had baharu: RM 400.00");
    expect(await db.prisma.budget.count()).toBe(0);
    const first = await pendingId();
    await confirm(1201, first);
    await confirm(1202, first);
    const row = await db.prisma.budget.findFirstOrThrow({ where: key });
    expect(row.limitAmount.toFixed(2)).toBe("400.00");
    await db.prisma.budget.update({ where: { id: row.id }, data: { warningAt: 75 } });
    const update = await say(1203, `Ubah bajet makan ${period} kepada RM450`);
    expect(update).toContain("Had lama: RM 400.00");
    expect(update).toContain("Had baharu: RM 450.00");
    const second = await pendingId();
    await db.prisma.budget.update({ where: { id: row.id }, data: { limitAmount: "410.00" } });
    await confirm(1204, second);
    expect(vi.mocked(sendMessage).mock.lastCall?.[1]).toContain("Butiran sudah berubah");
    await say(1205, "Bajet makan bulan depan RM450");
    await confirm(1206, await pendingId());
    const updated = await db.prisma.budget.findUniqueOrThrow({ where: { id: row.id } });
    expect(updated.limitAmount.toFixed(2)).toBe("450.00");
    expect(updated.warningAt).toBe(75);
    expect(await say(1207, "Bajet gaji bulan depan RM400")).toContain("Pilih nama kategori belanja");
    expect(await db.prisma.budget.count()).toBe(1);
  });

  it("offers the existing bill on a plain expense and asks how to settle a lower payment before approval", async () => {
    await connect();
    await say(1500,"Bil Studio RM100 setiap bulan, kena bayar esok");
    await confirm(1501,await pendingId());
    expect(await say(1502,"Studio RM80")).toContain("Padanan bil");
    const first = await pendingId();
    await deliver(callbackUpdate(1503,first,Number(sender),"ex"));
    const mismatch = await pendingId();
    expect(mismatch).not.toEqual(first);
    expect(vi.mocked(sendMessage).mock.lastCall?.[1]).toContain("Baki bil RM 100.00");
    await confirm(1504,mismatch);
    expect(await db.prisma.transaction.count()).toBe(0);
    await deliver(callbackUpdate(1505,mismatch,Number(sender),"es1"));
    const final = await pendingId();
    expect(final).not.toEqual(mismatch);
    expect(await db.prisma.transaction.count()).toBe(0);
    await confirm(1506,final);
    await confirm(1507,final);
    expect(await db.prisma.transaction.count()).toBe(1);
    expect(await db.prisma.transaction.findFirst()).toMatchObject({ billSettlement:"discount",source:"TELEGRAM" });
    expect((await listBills(alice))[0]).toMatchObject({ amount:"100.00",paymentsMade:1 });
  });

  it("supports a Telegram partial payment and only proposes the remainder on the second payment",async () => {
    await connect();
    await say(1520,"Bil Kertas RM90 setiap bulan, kena bayar esok");
    await confirm(1521,await pendingId());
    await say(1522,"Dah bayar bil Kertas RM60");
    await deliver(callbackUpdate(1523,await pendingId(),Number(sender),"es2"));
    await confirm(1524,await pendingId());
    expect((await listBills(alice))[0]).toMatchObject({ outstanding:"30.00",paymentsMade:0 });
    expect(await say(1525,"Dah bayar bil Kertas")).toContain("Bayaran RM 30.00");
    await confirm(1526,await pendingId());
    expect((await listBills(alice))[0]).toMatchObject({ outstanding:"90.00",paymentsMade:1 });
    expect(await db.prisma.transaction.count()).toBe(2);
  });

  it("completes a one-off via the referenced bill and restores the bill and expense atomically on undo", async () => {
    await connect();
    const preview = await say(1300, "Bil tiket RM70 sekali bayar 2026-11-20");
    expect(preview).toContain("Sekali bayar");
    await confirm(1301, await pendingId());
    expect(await say(1302, "bil yang tadi")).toContain("Bil tiket perlu dibayar");
    expect(await say(1303, "Dah bayar bil yang tadi")).toContain("Jadual bil akan selesai");
    const payment = await pendingId();
    await confirm(1304, payment);
    await confirm(1304, payment);
    await confirm(1305, payment);
    const [bill] = await listBills(alice);
    expect(bill).toMatchObject({ completed: true, active: false, paymentsMade: 1, paymentLimit: 1 });
    expect(await db.prisma.transaction.findFirst()).toMatchObject({ billId: bill.id, billPaidVersion: 1 });
    expect(await say(1306, "Undo transaksi tu")).toContain("dibuka semula untuk tarikh 2026-11-20");
    const undo = await pendingId();
    await confirm(1307, undo);
    await confirm(1308, undo);
    expect(await db.prisma.transaction.count()).toBe(0);
    expect((await listBills(alice))[0]).toMatchObject({ active: true, completed: false, paymentsMade: 0, nextDueOn: "2026-11-20", version: 2 });
  });

  it("shares counted and date-bounded installments with web, preserves month-end, and declines a stale bill undo", async () => {
    await connect();
    expect(await say(1400, "Ansuran laptop RM100 2 kali bayar pada 2027-01-31")).toContain("0/2 dibayar");
    await confirm(1401, await pendingId());
    expect(await say(1402, "Dah bayar bil laptop")).toContain("1/2 dibayar");
    await confirm(1403, await pendingId());
    const laptop = (await listBills(alice)).find((bill) => bill.name === "laptop")!;
    expect(laptop).toMatchObject({ nextDueOn: "2027-02-28", paymentsMade: 1, paymentLimit: 2 });
    expect(await say(1404, "Status ansuran laptop")).toContain("1/2 dibayar");
    await say(1405, "Undo catatan terakhir");
    const stale = await pendingId();
    await recordBillPayment(alice, laptop.id, String(laptop.version), { amount: "100.00", occurredOn: todayInMalaysia(), description: "Laptop web" });
    await confirm(1406, stale);
    expect(vi.mocked(sendMessage).mock.lastCall?.[1]).toContain("Butiran sudah berubah");
    expect(await db.prisma.transaction.count()).toBe(2);
    expect(await say(1407, "Bila bil laptop?")).toContain("2/2 dibayar");
    expect(await say(1408, "Ansuran kerusi RM30 sampai 2027-02-28 pada 2027-01-31")).toContain("Ansuran hingga 2027-02-28");
    await confirm(1409, await pendingId());
    await say(1410, "Dah bayar bil kerusi");
    await confirm(1411, await pendingId());
    expect(await say(1412, "Dah bayar bil kerusi")).toContain("Jadual bil akan selesai");
    await confirm(1413, await pendingId());
    expect((await listBills(alice)).find((bill) => bill.name === "kerusi")).toMatchObject({ completed: true, paymentsMade: 2, endsOn: "2027-02-28" });
    expect(await say(1414, "Ansuran kamera RM30 2 kali bayar bermula 2100-12-31")).toContain("Semak nama, amaun dan tarikh");
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
  });

  it("binds the second bill to its original position and asks for a choice when the reference is ambiguous", async () => {
    await connect();
    const today = parseDate(todayInMalaysia());
    for (const name of ["Synthetic first", "Synthetic second"]) {
      await db.prisma.recurringBill.create({ data: { userId: alice, categoryId: food, name, amount: "15", nextDueOn: today, dayOfMonth: today.getUTCDate(), cadence: "MONTHLY" } });
    }
    expect(await say(1500, "/bills")).toMatch(/1\. Synthetic first[\s\S]*2\. Synthetic second/);
    expect(await say(1501, "Dah bayar bil yang tadi")).toContain("Bil mana yang dah dibayar?");
    expect(await say(1502, "yang kedua")).toContain("Rekod bayaran bil Synthetic second");
    await confirm(1503, await pendingId());
    expect(await db.prisma.transaction.findFirst()).toMatchObject({ description: "Synthetic second" });
    await say(1504, "/cancel");
    expect(await say(1505, "bil yang tadi")).toContain("Saya perlukan rekod");
  });

  it("matches comparison days after February while keeping the full current net", async () => {
    await connect();
    await expense("February", "100", "2026-02-26");
    await expense("March", "20", "2026-03-26");
    await expense("After cutoff", "200", "2026-03-30");
    const now = new Date("2026-03-31T04:00:00Z");
    const { text } = await buildReview(alice, sender, { tools: ["summary", "changes"] }, now);
    expect(text).toContain("Bersih direkod −RM 220.00");
    expect(text).toContain("2026-03-01 hingga 2026-03-28");
    expect(text.match(/Belanja turun RM 80\.00/g)).toHaveLength(2);
    expect(text).not.toContain("Belanja naik");
    const historical = await telegram.queryTelegramFinance(alice, sender,
      { operation: "analyze_for_period", period: "2026-03", focus: "OVERVIEW" }, new Date("2026-04-02T00:00:00Z"));
    expect(historical).toMatchObject({ change: "120.00" });
  });

  it("explains the largest change using matched calendar days, real examples and separately worded suggestions", async () => {
    await connect();
    const current = todayInMalaysia().slice(0, 7);
    const previous = shiftMonth(current, -1);
    await expense("KFC matched current", "140.10", `${current}-01`);
    await expense("Meal matched previous", "20.05", `${previous}-01`);
    const entertainment = await db.prisma.category.findFirstOrThrow({ where: { userId: alice, name: "Hiburan" } });
    const transport = await db.prisma.category.findFirstOrThrow({ where: { userId: alice, name: "Pengangkutan" } });
    await expense("Movie matched current", "20.00", `${current}-01`, alice, entertainment.id);
    await expense("Transport current", "190.00", `${current}-01`, alice, transport.id);
    await expense("Transport previous", "200.00", `${previous}-01`, alice, transport.id);
    const nextMonth = shiftMonth(current, 1);
    await expense("Outside matched dates", "800.00", `${nextMonth}-01`);
    await expense("Other account", "999.00", `${current}-01`, bob, foreignCategory);
    const response = await say(1600, "Kenapa belanja aku naik?");
    expect(response).toContain("tempoh sepadan");
    expect(response).toContain("Belanja naik RM 130.05");
    expect(response).toContain("Makanan & Minuman: RM 20.05 → RM 140.10");
    expect(response).toContain("KFC matched current");
    expect(response).toMatch(/Makanan & Minuman:.*\n• Hiburan:/);
    expect(response).toContain("Cadangan semakan");
    expect(response).not.toMatch(/Other account|Outside matched dates|Transport current/);
  });

  it("requires confirmation to enable, change and stop alerts and the weekly digest", async () => {
    await connect();
    expect(await say(1700, "/peringatan bil 3")).toContain("Tetapan lama");
    expect(await db.prisma.telegramConnection.findUnique({ where: { userId: alice } })).toMatchObject({ billReminderDays: null });
    await confirm(1701, await pendingId());
    expect(await say(1702, "/peringatan bil 0")).toContain("Bil: hari matang");
    await confirm(1703, await pendingId());
    await say(1704, "/peringatan bajet 90");
    await confirm(1705, await pendingId());
    await say(1706, "/mingguan Jumaat");
    const weekly = await pendingId();
    await confirm(1707, weekly);
    await confirm(1708, weekly);
    expect(await db.prisma.telegramConnection.findUnique({ where: { userId: alice } })).toMatchObject({
      weeklyDigestDay: 5, budgetReminderPercent: 90, billReminderDays: 0, notificationVersion: 4,
    });
    await say(1709, "/peringatan off");
    await confirm(1710, await pendingId());
    await say(1711, "/mingguan off");
    await confirm(1712, await pendingId());
    expect(await db.prisma.telegramConnection.findUnique({ where: { userId: alice } })).toMatchObject({
      weeklyDigestDay: null, budgetReminderPercent: null, billReminderDays: null,
    });
  });

  it("delivers opted-in notifications once with overlapping scans and uses Malaysia week/month boundaries", async () => {
    await connect();
    const secret = "synthetic-cron-secret-at-least-32-characters";
    vi.stubEnv("CRON_SECRET", secret);
    const cronRequest = (authorization?: string) => runCron(new Request("http://localhost/api/telegram/notifications", {
      headers: authorization ? { authorization } : {},
    }));
    expect((await cronRequest()).status).toBe(401);
    expect((await cronRequest(`Bearer ${secret}`)).status).toBe(200);
    expect(sendMessage).not.toHaveBeenCalled();
    await db.prisma.telegramConnection.update({ where: { userId: alice }, data: { billReminderDays: 2, budgetReminderPercent: 80, weeklyDigestDay: 1 } });
    await db.prisma.telegramConnection.create({ data: { userId: bob, telegramUserId: foreignSender } });
    await expense("Sunday shop", "45.10", "2026-11-29");
    await expense("Monday shop", "90.00", "2026-11-30");
    await expense("Foreign shop", "999.00", "2026-11-29", bob, foreignCategory);
    await db.prisma.budget.create({ data: { userId: alice, categoryId: food, year: 2026, month: 11, limitAmount: "150.00" } });
    await db.prisma.recurringBill.create({ data: {
      userId: alice, categoryId: food, name: "Synthetic bill due", amount: "30", cadence: "MONTHLY",
      nextDueOn: parseDate("2026-12-02"), dayOfMonth: 2,
    } });
    const malaysiaMonday = new Date("2026-11-29T16:01:00Z");
    const results = await Promise.all([runTelegramNotifications(malaysiaMonday), runTelegramNotifications(malaysiaMonday)]);
    expect(results.reduce((sum, result) => sum + result.sent, 0)).toBe(3);
    expect(vi.mocked(sendMessage).mock.calls).toHaveLength(3);
    const allMessages = vi.mocked(sendMessage).mock.calls.map(([chat, body]) => {
      expect(chat).toBe(sender);
      return body;
    }).join("\n");
    expect(allMessages).toContain("Peringatan bil");
    expect(allMessages).toContain("Peringatan bajet · 2026-11");
    expect(allMessages).toContain("Ringkasan mingguan · 2026-11-23 hingga 2026-11-29");
    expect(allMessages).toContain("Jumlah belanja direkod: RM 45.10");
    expect(allMessages).toContain("Makanan & Minuman: RM 14.90");
    expect(allMessages).not.toContain("999");
    expect((await runTelegramNotifications(new Date("2026-11-30T03:00:00Z"))).sent).toBe(0);
  });

  it("expands overdue schedules for reminders and weekly digests, respecting finite schedules and dedupe", async () => {
    await connect();
    await db.prisma.telegramConnection.update({ where: { userId: alice }, data: { billReminderDays: 3, weeklyDigestDay: 1 } });
    const schedule = { userId: alice, categoryId: food, amount: "200", cadence: "MONTHLY" as const, nextDueOn: parseDate("2026-11-19"), dayOfMonth: 19 };
    await db.prisma.recurringBill.createMany({ data: [
      { ...schedule, name: "Recurring" }, { ...schedule, name: "One off", paymentLimit: 1 },
      { ...schedule, name: "Ended", endsOn: parseDate("2026-12-01") }, { ...schedule, name: "Paused", active: false },
      { ...schedule, name: "Digest only", dayOfMonth: 21, nextDueOn: parseDate("2026-11-21") },
    ] });
    const now = new Date("2026-12-16T01:00:00Z");
    expect((await runTelegramNotifications(now)).sent).toBe(2);
    const [alert, digest] = vi.mocked(sendMessage).mock.calls.map((call) => call[1]);
    expect(alert).toContain("Recurring · RM 200.00 · matang 2026-12-19");
    expect(digest).toContain("Recurring · RM 200.00 · 2026-12-19");
    expect(digest).toContain("Digest only · RM 200.00 · 2026-12-21");
    expect(digest).not.toMatch(/Paused|Ended|One off/);
    expect((await runTelegramNotifications(now)).sent).toBe(0);
  });

  it("retries explicit rate limits after the delay and never repeats delivery after an uncertain response", async () => {
    await connect();
    await db.prisma.telegramConnection.update({ where: { userId: alice }, data: { billReminderDays: 3, weeklyDigestDay: 1 } });
    await db.prisma.recurringBill.create({ data: {
      userId: alice, categoryId: food, name: "Synthetic bill", amount: "30", cadence: "MONTHLY",
      nextDueOn: parseDate("2026-12-02"), dayOfMonth: 2,
    } });
    const monday = new Date("2026-11-30T01:15:00Z");
    vi.mocked(sendMessage).mockRejectedValueOnce(new TelegramTransportError(true, 30)).mockRejectedValueOnce(new TelegramTransportError(true));
    expect(await runTelegramNotifications(monday)).toMatchObject({ sent: 0, failed: 2 });
    expect((await runTelegramNotifications(new Date(monday.getTime() + 10_000))).sent).toBe(0);
    expect((await runTelegramNotifications(new Date(monday.getTime() + 60_000))).sent).toBe(1);
    expect((await runTelegramNotifications(new Date(monday.getTime() + 120_000))).sent).toBe(0);
    expect(vi.mocked(sendMessage).mock.calls).toHaveLength(3);
    expect(vi.mocked(sendMessage).mock.lastCall?.[1]).toContain("Peringatan bil");
  });
});

describe("Settings server action boundaries", () => {
  const mutate = (values: Record<string, string>) => {
    const form = new FormData();
    Object.entries(values).forEach(([key, value]) => form.set(key, value));
    return mutateTelegram({ ok: false, message: "" }, form);
  };
  it("derives identity from its real session, validates unlink confirmation and never trusts browser IDs", async () => {
    const linked = await mutate({ operation: "link", userId: bob, telegramUserId: foreignSender });
    expect(linked).toMatchObject({ ok: true, linkUrl: expect.stringMatching(/^https:\/\/t.me\/DuitFlowTestBot\?start=[A-Za-z0-9_-]{43}$/) });
    expect(await db.prisma.telegramLinkToken.count({ where: { userId: alice } })).toBe(1);
    expect(await db.prisma.telegramLinkToken.count({ where: { userId: bob } })).toBe(0);
    const challenge = await telegram.redeemLinkToken(new URL(linked.linkUrl!).searchParams.get("start")!, sender);
    if (typeof challenge === "string") throw new Error(challenge);
    expect(await mutate({ operation: "confirmLink", code: "X".repeat(16) })).toMatchObject({ ok: false });
    expect(await mutate({ operation: "confirmLink", code: challenge.code, userId: bob, telegramUserId: foreignSender })).toMatchObject({ ok: true });
    expect(await mutate({ operation: "unlink" })).toMatchObject({ ok: false });
    expect(await telegram.resolveTelegramUser(sender)).toMatchObject({ id: alice });
    expect(await mutate({ operation: "unlink", confirmUnlink: "yes", userId: bob })).toMatchObject({ ok: true });
    expect(await telegram.resolveTelegramUser(sender)).toBeNull();
    await db.prisma.session.deleteMany({ where: { userId: alice } });
    expect(await mutate({ operation: "link" })).toMatchObject({ ok: false, message: expect.stringContaining("Sesi tidak sah") });
    expect(await mutate({ operation: "unlink", confirmUnlink: "yes" })).toMatchObject({ ok: false });
  });
});
afterAll(async () => { vi.unstubAllEnvs(); await db?.close(); });

describe("Telegram linking with real signed web sessions and PostgreSQL", () => {
  it("returns a valid short token once, persists only its hash and consumes it exactly once", async () => {
    const issued = await telegram.createLinkToken(alice);
    expect(issued.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const stored = await db.prisma.telegramLinkToken.findFirstOrThrow({ where: { userId: alice } });
    expect(stored.hashedToken).toBe(createHash("sha256").update(issued.token).digest("hex"));
    expect(stored.hashedToken).not.toContain(issued.token);
    expect(stored.expiresAt.getTime() - Date.now()).toBeGreaterThan(9 * 60000);
    const results = await Promise.all([telegram.redeemLinkToken(issued.token, sender), telegram.redeemLinkToken(issued.token, sender)]);
    expect(results[0]).toEqual(results[1]);
    expect(await db.prisma.telegramConnection.count()).toBe(0);
    expect(await telegram.redeemLinkToken(issued.token, foreignSender)).toBe("CONFLICT");
    const challenge = results[0];
    if (typeof challenge === "string") throw new Error(challenge);
    await expect(telegram.confirmTelegramLink(bob, challenge.code)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const confirmations = await Promise.all([telegram.confirmTelegramLink(alice, challenge.code), telegram.confirmTelegramLink(alice, challenge.code)]);
    expect(confirmations.sort()).toEqual([false, true]);
    expect(await db.prisma.telegramConnection.count()).toBe(1);
    expect(await telegram.resolveTelegramUser(sender)).toMatchObject({ id: alice });
    expect(await telegram.getTelegramSettings(alice)).toMatchObject({ telegramUserId: sender });
  });

  it("rejects expired, replaced, unknown tokens and prevents silently moving an identity", async () => {
    const replaced = await telegram.createLinkToken(alice);
    const current = await telegram.createLinkToken(alice);
    expect(await telegram.redeemLinkToken(replaced.token, sender)).toBe("INVALID");
    await db.prisma.telegramLinkToken.updateMany({ where: { userId: alice }, data: { expiresAt: new Date(Date.now() - 1) } });
    expect(await telegram.redeemLinkToken(current.token, sender)).toBe("INVALID");
    expect(await telegram.redeemLinkToken("x".repeat(43), sender)).toBe("INVALID");
    await connect();
    await signIn(bob);
    const other = await telegram.createLinkToken(bob);
    expect(await telegram.redeemLinkToken(other.token, sender)).toBe("CONFLICT");
    expect(await telegram.resolveTelegramUser(sender)).toMatchObject({ id: alice });
    const challenge = await telegram.redeemLinkToken(other.token, foreignSender);
    if (typeof challenge === "string") throw new Error(challenge);
    expect(await telegram.confirmTelegramLink(bob, challenge.code)).toBe(true);
    expect(await telegram.resolveTelegramUser(foreignSender)).toMatchObject({ id: bob });
  });

  it("checks sessions independently, denies cross-user browser requests and blocks demo linking", async () => {
    for (const operation of [() => telegram.getTelegramSettings(bob), () => telegram.createLinkToken(bob), () => telegram.unlinkTelegram(bob)]) await expect(operation()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await db.prisma.user.update({ where: { id: alice }, data: { isDemo: true } });
    await expect(telegram.createLinkToken(alice)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await db.prisma.session.deleteMany({ where: { userId: alice } });
    for (const operation of [() => telegram.getTelegramSettings(alice), () => telegram.createLinkToken(alice), () => telegram.unlinkTelegram(alice)]) await expect(operation()).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });

  it("unlinks, invalidates actions and old tokens, and denies old callbacks even after relinking", async () => {
    await connect();
    const turn = await directTurns();
    const pending = (await telegram.replacePendingAction(alice, sender, "PROPOSAL", proposal(food), turn()))!;
    await telegram.unlinkTelegram(alice);
    expect(await telegram.resolveTelegramUser(sender)).toBeNull();
    expect(await db.prisma.pendingTelegramAction.count({ where: { userId: alice, consumedAt: null } })).toBe(0);
    expect((await db.prisma.pendingTelegramAction.findUniqueOrThrow({ where: { id: pending.id } })).payload).toBeNull();
    expect(await db.prisma.telegramLinkToken.count({ where: { userId: alice, consumedAt: null } })).toBe(0);
    await expect(telegram.approvePendingAction(alice, sender, turn(), pending.id)).rejects.toBeInstanceOf(telegram.TelegramAccessError);
    await connect();
    await expect(telegram.approvePendingAction(alice, sender, turn(), pending.id)).rejects.toBeInstanceOf(telegram.TelegramAccessError);
    const newTurn = await directTurns();
    expect(await telegram.approvePendingAction(alice, sender, newTurn(), pending.id)).toBeNull();
    expect((await db.prisma.pendingTelegramAction.findUniqueOrThrow({ where: { id: pending.id } })).payload).toBeNull();
    expect(await db.prisma.transaction.count()).toBe(0);
  });
});

describe("atomic and scoped Telegram proposals", () => {
  it("stores a pending proposal without writing finance, and double-tap/replay saves only once", async () => {
    await connect();
    const turn = await directTurns();
    const pending = (await telegram.replacePendingAction(alice, sender, "PROPOSAL", proposal(food), turn()))!;
    expect(await db.prisma.transaction.count()).toBe(0);
    const results = await Promise.all([telegram.approvePendingAction(alice, sender, turn(), pending.id), telegram.approvePendingAction(alice, sender, turn(), pending.id)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(results.find(Boolean)).toMatchObject([{ amount: "12.50", occurredOn: "2026-11-01", categoryName: "Makanan & Minuman" }]);
    expect(await telegram.approvePendingAction(alice, sender, turn(), pending.id)).toBeNull();
    const rows = await db.prisma.transaction.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: alice, source: "TELEGRAM" });
  });

  it("rejects expired, cancelled, superseded and cross-account callbacks", async () => {
    await connect();
    const turn = await directTurns();
    const first = (await telegram.replacePendingAction(alice, sender, "PROPOSAL", proposal(food), turn()))!;
    const second = (await telegram.replacePendingAction(alice, sender, "PROPOSAL", proposal(food), turn()))!;
    expect(await telegram.approvePendingAction(alice, sender, turn(), first.id)).toBeNull();
    expect((await telegram.cancelPendingAction(alice, sender, turn(), first.id)).count).toBe(0);
    expect((await telegram.getPendingAction(alice, sender))?.id).toBe(second.id);
    await db.prisma.pendingTelegramAction.update({ where: { id: second.id }, data: { expiresAt: new Date(Date.now() - 1) } });
    expect(await telegram.approvePendingAction(alice, sender, turn(), second.id)).toBeNull();
    await signIn(bob);
    const issued = await telegram.createLinkToken(bob);
    const challenge = await telegram.redeemLinkToken(issued.token, foreignSender);
    if (typeof challenge === "string") throw new Error(challenge);
    expect(await telegram.confirmTelegramLink(bob, challenge.code)).toBe(true);
    const active = (await telegram.replacePendingAction(alice, sender, "PROPOSAL", proposal(food), turn()))!;
    const otherTurn = await directTurns(bob);
    expect(await telegram.approvePendingAction(bob, foreignSender, otherTurn(), active.id)).toBeNull();
    await expect(telegram.approvePendingAction(alice, foreignSender, turn(), active.id)).rejects.toBeInstanceOf(telegram.TelegramAccessError);
    await telegram.cancelPendingAction(alice, sender, turn(), active.id);
    expect(await telegram.approvePendingAction(alice, sender, turn(), active.id)).toBeNull();
    expect(await db.prisma.transaction.count()).toBe(0);
  });

  it("rolls back consumption and every inserted row on a foreign category or type mismatch", async () => {
    await connect();
    const turn = await directTurns();
    for (const categoryId of [foreignCategory, income]) {
      const pending = (await telegram.replacePendingAction(alice, sender, "PROPOSAL", { transactions: [...proposal(food).transactions, ...proposal(categoryId).transactions] }, turn()))!;
      await expect(telegram.approvePendingAction(alice, sender, turn(), pending.id)).rejects.toBeInstanceOf(telegram.TelegramAccessError);
      expect(await db.prisma.transaction.count()).toBe(0);
      expect((await db.prisma.pendingTelegramAction.findUniqueOrThrow({ where: { id: pending.id } })).consumedAt).toBeNull();
    }
  });

  it("never approves clarification or malformed persisted payloads", async () => {
    await connect();
    const turn = await directTurns();
    const pending = await telegram.replacePendingAction(alice, sender, "CLARIFICATION", { transactions: [{ type: "EXPENSE", description: "Synthetic meal", occurredOn: "2026-11-01", categoryId: food }], index: 0, field: "amount" }, turn());
    expect(await telegram.approvePendingAction(alice, sender, turn(), pending!.id)).toBeNull();
    const invalid = (await telegram.replacePendingAction(alice, sender, "PROPOSAL", proposal(food), turn()))!;
    await db.prisma.pendingTelegramAction.update({ where: { id: invalid.id }, data: { payload: { transactions: [{ amount: "-1", userId: bob }] } } });
    await expect(telegram.approvePendingAction(alice, sender, turn(), invalid.id)).rejects.toThrow();
    expect(await db.prisma.transaction.count()).toBe(0);
    expect((await db.prisma.pendingTelegramAction.findUniqueOrThrow({ where: { id: invalid.id } })).consumedAt).toBeNull();
  });

  it("supports all-or-nothing multiple transactions and exact database-backed monthly reports/budgets", async () => {
    await connect();
    const items = [{ ...proposal(food, "0.10").transactions[0] }, { ...proposal(food, "0.20").transactions[0] }, { ...proposal(income, "1000").transactions[0], type: "INCOME" }];
    const turn = await directTurns();
    const pending = await telegram.replacePendingAction(alice, sender, "PROPOSAL", { transactions: items }, turn());
    expect(await telegram.approvePendingAction(alice, sender, turn(), pending!.id)).toHaveLength(3);
    await db.prisma.budget.create({ data: { userId: alice, categoryId: food, year: 2026, month: 11, limitAmount: "100" } });
    await db.prisma.transaction.create({ data: { ...proposal(foreignCategory, "5000").transactions[0], type: "EXPENSE", userId: bob, occurredOn: new Date("2026-11-01") } });
    expect(await telegram.getTelegramReport(alice, sender, "2026-11")).toMatchObject({ income: "1000.00", expense: "0.30", net: "999.70", breakdown: [{ categoryName: "Makanan & Minuman", amount: "0.30" }] });
    expect(await telegram.getTelegramReport(alice, sender, "2026-10")).toMatchObject({ income: "0.00", expense: "0.00", net: "0.00" });
    expect(await telegram.getTelegramBudgets(alice, sender, "2026-11")).toMatchObject([{ categoryName: "Makanan & Minuman", spent: "0.30", remaining: "99.70" }]);
    for (const operation of [() => telegram.getTelegramCategories(bob, sender), () => telegram.getPendingAction(bob, sender), () => telegram.getTelegramReport(bob, sender, "2026-11"), () => telegram.getTelegramBudgets(bob, sender, "2026-11"), () => telegram.cancelPendingAction(bob, sender, turn()), () => telegram.replacePendingAction(bob, sender, "PROPOSAL", proposal(food), turn())]) await expect(operation()).rejects.toBeInstanceOf(telegram.TelegramAccessError);
  });
});
