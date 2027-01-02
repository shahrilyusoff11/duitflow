import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { createTestDatabase } from "../helpers/database";
import { fixtureSessionCookie } from "../helpers/session-cookie";
import { createAuth, type DuitFlowAuth } from "../../src/lib/auth/create-auth";
import type { PrismaClient } from "../../src/generated/prisma/client";

const context = vi.hoisted(() => ({ requestHeaders: new Headers(), auth: undefined as DuitFlowAuth | undefined, database: undefined as PrismaClient | undefined, parse: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => context.requestHeaders, cookies: async () => new Map() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getAuth: () => context.auth }));
vi.mock("@/lib/db", () => ({ getDatabase: () => context.database }));
vi.mock("@/lib/ai/provider", () => ({ deepseekProvider: () => ({ parse: context.parse }) }));
vi.mock("@/lib/telegram/transport", () => ({ showTyping: vi.fn(async () => undefined), sendMessage: vi.fn(async () => undefined), answerCallbackQuery: vi.fn(async () => undefined), TelegramTransportError: class extends Error { retryable = true; } }));

import { dialogueMemory } from "../../src/lib/telegram/dialogue-memory";
import { adminEvents, adminOverview, changeSystem } from "@/lib/admin/dal";
import * as telegram from "../../src/lib/telegram/dal";
import { getAiSettings, setAiConsent } from "../../src/lib/ai/dal";
import { mutateAiConsent } from "../../src/app/(protected)/settings/actions";
import { POST } from "../../src/app/api/telegram/webhook/route";
import { sendMessage, showTyping } from "../../src/lib/telegram/transport";
import { DEEPSEEK_MODEL } from "../../src/lib/config/ai";
import { goldenCases } from "../fixtures/ai-golden";
import { monthRange, parseDate, shiftMonth, todayInMalaysia } from "../../src/lib/finance/dates";

const environment = {
  BETTER_AUTH_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "synthetic-ai-secret-at-least-32-characters",
  GITHUB_CLIENT_ID: "synthetic-client", GITHUB_CLIENT_SECRET: "synthetic-secret",
  TELEGRAM_BOT_TOKEN: "123456:synthetic-telegram-token-longer-than-twenty",
  TELEGRAM_WEBHOOK_SECRET: "synthetic-telegram-webhook-secret-longer-than32", TELEGRAM_BOT_USERNAME: "DuitFlowTestBot",
  AI_PROVIDER: "deepseek", DEEPSEEK_API_KEY: "synthetic-not-a-live-api-key", DEEPSEEK_MODEL,
  AI_DAILY_LIMIT_PER_USER: "30", AI_MINUTE_LIMIT_PER_USER: "2",
};
let db: Awaited<ReturnType<typeof createTestDatabase>>;
let alice: string, bob: string, food: string, transport: string, salary: string;
const sender = "123456789", bobSender = "987654321";
const now = new Date("2026-10-31T16:30:00Z");
async function signIn(userId: string) {
  const session = await db.prisma.session.create({ data: { userId, token: crypto.randomUUID(), expiresAt: new Date(Date.now() + 3600000) } });
  context.requestHeaders = new Headers({ cookie: fixtureSessionCookie(session.token, environment.BETTER_AUTH_SECRET) });
}
async function connect(userId = alice, identity = sender) {
  await db.prisma.telegramConnection.create({ data: { userId, telegramUserId: identity } });
}
function consentForm(operation = "enable", consent = true) {
  const form = new FormData(); form.set("operation", operation); if (consent) form.set("consent", "deepseek-chat"); return form;
}
const message = (id: number, text: string, identity = sender, type = "private") => ({ update_id: id, message: { message_id: id, from: { id: Number(identity), is_bot: false }, chat: { id: Number(identity), type }, text } });
const callback = (id: number, actionId: string, identity = sender) => ({ update_id: id, callback_query: { id: `callback-${id}`, from: { id: Number(identity), is_bot: false }, message: { message_id: 1, chat: { id: Number(identity), type: "private" } }, data: `a:${actionId}` } });
const deliver = (body: unknown) => POST(new Request("http://localhost/api/telegram/webhook", { method: "POST", headers: { "x-telegram-bot-api-secret-token": environment.TELEGRAM_WEBHOOK_SECRET }, body: JSON.stringify(body) }));
beforeAll(async () => {
  db = await createTestDatabase();
  Object.entries(environment).forEach(([key, value]) => vi.stubEnv(key, value));
  for (const key of ["DATABASE_URL", "DATABASE_URL_UNPOOLED", "DIRECT_URL"]) vi.stubEnv(key, db.connectionString);
  context.database = db.prisma; context.auth = createAuth(db.prisma, environment);
});
beforeEach(async () => {
  vi.stubEnv("SYSTEM_ADMIN_GITHUB_ID", "74123456");
  await db.prisma.systemSettings.update({ where: { id: 1 }, data: { aiMode: "ALL_USERS", telegramEnabled: true, maintenance: false, version: 0 } });
  await db.prisma.systemEvent.deleteMany();
  await db.prisma.$executeRaw`TRUNCATE "User" CASCADE`;
  await db.prisma.telegramUpdate.deleteMany(); await db.prisma.rateLimitEvent.deleteMany();
  alice = (await db.prisma.user.create({ data: { name: "Synthetic Alice", email: "alice@example.test" } })).id;
  bob = (await db.prisma.user.create({ data: { name: "Synthetic Bob", email: "bob@example.test" } })).id;
  food = (await db.prisma.category.findFirstOrThrow({ where: { userId: alice, name: "Makanan & Minuman" } })).id;
  transport = (await db.prisma.category.findFirstOrThrow({ where: { userId: alice, name: "Pengangkutan" } })).id;
  salary = (await db.prisma.category.findFirstOrThrow({ where: { userId: alice, name: "Gaji" } })).id;
  await signIn(alice); vi.clearAllMocks(); context.parse.mockReset();
  vi.stubEnv("DEEPSEEK_API_KEY", environment.DEEPSEEK_API_KEY);
});
afterAll(async () => { await db.close(); vi.unstubAllEnvs(); });

describe("AI consent and authorization with real persisted browser sessions", () => {
  it("defaults off, requires explicit consent and derives the owner from the session", async () => {
    expect(await getAiSettings(alice)).toEqual({ deepseekChatEnabled: false, deepseekAssistantEnabled: false, deepseekFreeChatEnabled: false, isDemo: false });
    expect((await mutateAiConsent({ ok: false, message: "" }, consentForm("enable", false))).ok).toBe(false);
    const oldForm = consentForm(); oldForm.set("consent", "deepseek");
    expect((await mutateAiConsent({ ok: false, message: "" }, oldForm)).ok).toBe(false);
    const form = consentForm(); form.set("userId", bob);
    expect((await mutateAiConsent({ ok: false, message: "" }, form)).ok).toBe(true);
    expect((await getAiSettings(alice)).deepseekChatEnabled).toBe(true);
    expect((await db.prisma.user.findUniqueOrThrow({ where: { id: bob } })).deepseekChatEnabled).toBe(false);
    expect((await mutateAiConsent({ ok: false, message: "" }, consentForm("disable", false))).ok).toBe(true);
    expect((await getAiSettings(alice)).deepseekChatEnabled).toBe(false);
  });
  it("denies foreign IDs, missing IDs, revoked sessions and demo mutation", async () => {
    await expect(getAiSettings(bob)).rejects.toThrow("FORBIDDEN");
    await expect(setAiConsent(bob, true)).rejects.toThrow("FORBIDDEN");
    await expect(getAiSettings("")).rejects.toThrow();
    await db.prisma.user.update({ where: { id: alice }, data: { isDemo: true } });
    await expect(setAiConsent(alice, true)).rejects.toThrow("FORBIDDEN");
    await db.prisma.session.deleteMany({ where: { userId: alice } });
    await expect(getAiSettings(alice)).rejects.toThrow("UNAUTHENTICATED");
    expect((await mutateAiConsent({ ok: false, message: "" }, consentForm())).ok).toBe(false);
  });
});

describe("free chat with a second, explicit text-sharing permission", () => {
  async function enable() {
    await connect();
    await setAiConsent(alice, true);
    await setAiConsent(alice, true, "free");
  }
  const answer = (text: string) => JSON.stringify({ intent: "answer", text });
  const link = () => db.prisma.telegramConnection.findUniqueOrThrow({ where: { userId: alice } });

  const turn = async (id: number, input: string, plan?: object) => {
    if (plan) context.parse.mockResolvedValueOnce(JSON.stringify(plan));
    expect((await deliver(message(id, input))).status).toBe(200);
    return vi.mocked(sendMessage).mock.lastCall![1];
  };

  it("follows indirect requests across features, computes fresh debt and goal results, then changes subject", async () => {
    await enable();
    const debt = { person: "Private lender", openedOn: parseDate(todayInMalaysia()), note: "", amount: "59.23", receivable: true };
    await db.prisma.debt.createMany({ data: [
      { ...debt, userId: alice }, { ...debt, userId: bob, person: "Different lender", amount: "912.17" },
      { ...debt, userId: alice, person: "Other direction", amount: "358.91", receivable: false },
    ] });
    const goal = await db.prisma.savingsGoal.create({ data: { userId: alice, name: "Private goal", saved: "101.04", target: "980" } });
    const read = await turn(1110, "ada sape2 yg masih belum pulangkan duit aku? and my targets?",
      { intent: "account", tools: ["receivables", "goals"] });
    expect(read).toContain("59.23");
    expect(read).toContain("101.04");
    expect(read).not.toMatch(/Different lender|912\.17|358\.91|Other direction/);
    await db.prisma.savingsGoal.update({ where: { id: goal.id }, data: { saved: "151.06" } });
    expect(await turn(1111, "what were those again?", { intent: "continue_finance", focus: "details" })).toContain("151.06");
    const short = await turn(1112, "Ringkaskan", { intent: "continue_finance", focus: "simple" });
    expect(short).toContain("151.06");
    expect(short).toContain("828.94");
    expect(short).not.toMatch(/Private goal|Private lender/);
    expect(await turn(1113, "What is an emergency fund?", { intent: "explain", text: "Money saved for unexpected expenses." }))
      .toBe("Money saved for unexpected expenses.");
    expect(await turn(1114, "Translate that", { intent: "explain", text: "Simpanan untuk kecemasan." })).toBe("Simpanan untuk kecemasan.");
    expect(context.parse.mock.lastCall![0].dialogue.history).toEqual([{ question: "What is an emergency fund?", answer: "Money saved for unexpected expenses." }]);
    expect(JSON.stringify(context.parse.mock.calls)).not.toMatch(/Private goal|Private lender|Different lender|Other direction|59\.23|101\.04|151\.06/);
    expect((await link()).financeTopic).toMatchObject({ query: null });
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
  });

  it("preserves a private wallet, project, month and category even when the model suggests a broader result", async () => {
    await enable();
    await db.prisma.user.update({ where: { id: alice }, data: { walletsEnabled: true } });
    const account = await db.prisma.financialAccount.create({ data: { userId: alice, name: "Secret Vault", kind: "BANK", opening: "700", isDefault: true } });
    const row = { userId: alice, categoryId: food, financialAccountId: account.id, type: "EXPENSE" as const,
      description: "Hidden meal", tags: ["HiddenTrip"], amount: "34.86", occurredOn: parseDate("2024-04-19") };
    await db.prisma.transaction.createMany({ data: [row, { ...row, tags: [], amount: "299" }, { ...row, financialAccountId: null, amount: "199" },
      { ...row, categoryId: transport, description: "Hidden train", amount: "8.33" }] });
    const read = await turn(1120, "weh brp aku spend utk mkn guna Secret Vault #HiddenTrip 2024-04?", { intent: "account", tools: ["spending"] });
    expect(read).toContain("34.86");
    expect(read).not.toMatch(/8\.33|299|199/);
    expect(await turn(1121, "transport je")).toContain("8.33");
    expect(await turn(1122, "yg tu mostly habis kat apa sebenarnya?", { intent: "finance_query", query: { operation: "top_categories" } }))
      .toContain("Hidden train");
    expect((await link()).financeTopic).toMatchObject({ query: { walletId: account.id, categoryName: "Pengangkutan", tag: "HiddenTrip", from: "2024-04-01" } });
    expect(context.parse.mock.calls).toHaveLength(2);
    expect(JSON.stringify(context.parse.mock.calls)).not.toMatch(/Secret Vault|Hidden|34\.86|8\.33|700\.00/);
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
  });

  it("combines a model-recognized category with a privately resolved wallet, tag and month", async () => {
    await enable();
    await db.prisma.user.update({ where: { id: alice }, data: { walletsEnabled: true } });
    const wallet = await db.prisma.financialAccount.create({ data: { userId: alice, name: "Sky Card", kind: "BANK", isDefault: true } });
    const row = { userId: alice, financialAccountId: wallet.id, type: "EXPENSE" as const, description: "Private rides",
      categoryId: transport, amount: "17.62", occurredOn: parseDate("2024-06-11"), tags: ["Island"] };
    await db.prisma.transaction.createMany({ data: [row, { ...row, amount: "28.24", categoryId: food }, { ...row, amount: "833.54", tags: [] }] });
    const result = await turn(1125, "Getting around town via Sky Card #Island in 2024-06?",
      { intent: "finance_query", query: { operation: "spend_by_category", categoryName: "Pengangkutan" } });
    expect(result).toContain("17.62");
    expect(result).not.toMatch(/28\.24|833\.54/);
    expect((await link()).financeTopic).toMatchObject({ query: { categoryName: "Pengangkutan", walletId: wallet.id, tag: "Island", from: "2024-06-01" } });
    expect(JSON.stringify(context.parse.mock.calls)).not.toMatch(/Sky Card|Island|Private rides/);
  });

  it("allows a semantic ledger plan to change one filter and refuses invented identities, numbers and writes", async () => {
    await enable();
    const current = todayInMalaysia().slice(0, 7);
    const row = { userId: alice, categoryId: transport, type: "EXPENSE" as const, description: "Private station", amount: "14.39", occurredOn: monthRange(shiftMonth(current, -1)).start };
    await db.prisma.transaction.createMany({ data: [row, { ...row, categoryId: food, amount: "75.18" }] });
    await turn(1130, "how much did I spend last month?", { intent: "finance_query", query: { operation: "total_for_period", type: "EXPENSE" } });
    const filter = await turn(1131, "just getting around town", { intent: "ledger", metric: "same", inherit: true, display: "total", categoryName: "Pengangkutan" });
    expect(filter).toContain("14.39");
    expect(filter).not.toContain("75.18");
    expect(await turn(1132, "What about the other one?", { intent: "ledger", metric: "same", inherit: true, display: "total", walletId: "foreign" })).not.toContain("14.39");
    expect(await turn(1133, "how are things today?", { intent: "explain", text: "Your savings total 781." })).not.toContain("781");
    expect(await turn(1134, "what's new?", { intent: "add_transactions", requiresConfirmation: true,
      transactions: [{ sourceIndex: 1, categoryName: "Pengangkutan", type: "EXPENSE" }] })).not.toMatch(/Sahkan/);
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
    expect(await db.prisma.transaction.count()).toBe(2);
  });

  it("classifies unclear completed entries with the filtered interpreter even with free chat enabled", async () => {
    await enable();
    await db.prisma.user.update({ where: { id: alice }, data: { walletsEnabled: true } });
    const wallet = await db.prisma.financialAccount.create({ data: { userId: alice, name: "Travel Card", kind: "BANK", isDefault: true } });
    await turn(1140, "Paid RM18.45 for brunch via Travel Card #Outing", { intent: "add_transactions", requiresConfirmation: true,
      transactions: [{ sourceIndex: 1, categoryName: "Makanan & Minuman", type: "EXPENSE" }] });
    expect(context.parse).toHaveBeenCalledOnce();
    expect(context.parse.mock.lastCall![0].dialogue).toBeUndefined();
    expect(JSON.stringify(context.parse.mock.lastCall![0])).not.toMatch(/Travel|Card|Outing|18\.45/);
    expect(await telegram.getPendingAction(alice, sender)).toMatchObject({
      kind: "PROPOSAL", payload: { wallet: { id: wallet.id }, tags: ["Outing"], transactions: [{ amount: "18.45", categoryId: food }] },
    });
    expect(await db.prisma.transaction.count()).toBe(0);
  });

  it("binds a semantic budget draft to one price and month from a masked instruction and requires the current button", async () => {
    await enable();
    const signal = { intent: "prepare_budget", categoryName: "Pengangkutan", amount: "[AMOUNT_1]", requiresConfirmation: true };
    await turn(1150, "please cap my dining at RM238.75 next month", signal);
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
    await turn(1151, "can you cap my dining at RM238.75 next month?", { ...signal, categoryName: "Makanan & Minuman" });
    expect(context.parse.mock.calls).toHaveLength(2);
    expect(JSON.stringify(context.parse.mock.calls)).not.toMatch(/dialogue|238\.75/);
    const draft = await telegram.getPendingAction(alice, sender);
    expect(draft?.payload).toMatchObject({ operation: "set_budget", categoryId: food, amount: "238.75", period: shiftMonth(todayInMalaysia().slice(0, 7), 1) });
    await turn(1152, "ok");
    expect(await db.prisma.budget.count()).toBe(0);
    await deliver(callback(1153, draft!.id));
    await deliver(callback(1154, draft!.id));
    expect(await db.prisma.budget.count()).toBe(1);
  });

  it("does not upgrade previous consent, refuses stale forms and clears memory on withdrawal", async () => {
    await connect();
    await setAiConsent(alice, true);
    await setAiConsent(alice, true, "assistant");
    const form = consentForm("free-on");
    form.set("consent", "assistant-signals");
    expect((await mutateAiConsent({ ok: false, message: "" }, form)).ok).toBe(false);
    await deliver(message(1200, "Kenapa langit biru?"));
    expect(context.parse.mock.calls.every(([input]) => !input.dialogue)).toBe(true);
    form.set("consent", "deepseek-dialogue-v1");
    form.set("userId", bob);
    expect((await mutateAiConsent({ ok: false, message: "" }, form)).ok).toBe(true);
    expect((await db.prisma.user.findUniqueOrThrow({ where: { id: bob } })).deepseekFreeChatEnabled).toBe(false);
    context.parse.mockResolvedValue(answer("Cahaya biru lebih mudah terserak di atmosfera."));
    await deliver(message(1201, "Kenapa langit biru?"));
    expect((await link()).dialogue).toBeTruthy();
    await setAiConsent(alice, false, "assistant");
    expect((await link()).dialogue).toBeNull();
    expect((await getAiSettings(alice)).deepseekFreeChatEnabled).toBe(false);
    expect(await telegram.consumeTelegramAiAttempt(alice, sender, 2, 30, (await link()).id, true, true)).toBe(false);
    await expect(setAiConsent(bob, true, "free")).rejects.toThrow("FORBIDDEN");
  });

  it("keeps intake out of free chat and resumes after a general question", async () => {
    await enable();
    context.parse.mockResolvedValue(answer("Cahaya biru lebih mudah terserak di atmosfera."));
    await deliver(message(1400, "smlm mkn nasi"));
    const partial = await telegram.getPendingAction(alice, sender);
    expect(partial?.kind).toBe("CLARIFICATION");
    expect(context.parse).not.toHaveBeenCalled();
    await deliver(message(1401, "Kenapa langit biru?"));
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("Cahaya biru");
    expect(context.parse.mock.calls[0][0].dialogue).toEqual({ text: "Kenapa langit biru?", history: [] });
    expect((await telegram.getPendingAction(alice, sender))?.id).toBe(partial?.id);
    await deliver(message(1402, "harga 8rm je"));
    expect(await telegram.getPendingAction(alice, sender)).toMatchObject({
      kind: "PROPOSAL", payload: { transactions: [{ amount: "8.00", description: "mkn nasi" }] },
    });
    await deliver(message(1403, "brp sy spend bln ni"));
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("RM 0.00");
    expect(context.parse).toHaveBeenCalledTimes(2);
    expect(context.parse.mock.calls[1][0].dialogue.text).toBe("brp sy spend bln ni");
    expect((await telegram.getPendingAction(alice, sender))?.kind).toBe("PROPOSAL");
    expect(await db.prisma.transaction.count()).toBe(0);
  });

  it("lets free chat handle greetings and casual references to categories before opening any draft", async () => {
    await enable();
    context.parse.mockResolvedValueOnce(answer("Baik, hari awak macam mana?"))
      .mockResolvedValueOnce(answer("Kopi macam mana yang awak suka?"))
      .mockResolvedValueOnce(answer("Kalau suka yang ringan, cuba latte."));
    await deliver(message(1420, "Hi, apa khabar?"));
    expect(showTyping).toHaveBeenCalledWith(sender);
    expect(sendMessage).toHaveBeenCalledOnce();
    expect(sendMessage).toHaveBeenLastCalledWith(sender, "Baik, hari awak macam mana?", undefined);
    await deliver(message(1421, "Aku suka minum kopi"));
    await deliver(message(1422, "Tapi tak suka yang pahit"));
    expect(context.parse.mock.calls[2][0].dialogue.history).toEqual([
      { question: "Hi, apa khabar?", answer: "Baik, hari awak macam mana?" },
      { question: "Aku suka minum kopi", answer: "Kopi macam mana yang awak suka?" },
    ]);
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
    context.parse.mockRejectedValueOnce(new Error("offline"));
    await deliver(message(1423, "Apa khabar?"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Khabar baik"), undefined);
    expect(context.parse).toHaveBeenCalledTimes(4);
  });

  it("keeps the period and category through AI explanations and a hypothetical reduction, then changes subject", async () => {
    await enable();
    const current = todayInMalaysia().slice(0, 7);
    const prior = shiftMonth(current, -1);
    const other = await db.prisma.category.findFirstOrThrow({ where: { userId: bob, transactionType: "EXPENSE" } });
    const occurredOn = monthRange(prior).start;
    await db.prisma.transaction.createMany({ data: [
      { userId: alice, type: "EXPENSE", categoryId: food, amount: "32.04", description: "Private cafe", occurredOn },
      { userId: alice, type: "EXPENSE", categoryId: food, amount: "8.01", description: "Private deli", occurredOn },
      { userId: alice, type: "EXPENSE", categoryId: food, amount: "900", description: "Current month", occurredOn: monthRange(current).start },
      { userId: alice, type: "EXPENSE", categoryId: transport, amount: "901", description: "Other category", occurredOn },
      { userId: bob, type: "EXPENSE", categoryId: other.id, amount: "902", description: "Foreign record", occurredOn },
    ] });
    const follow = (focus: string) => JSON.stringify({ intent: "continue_finance", focus });
    context.parse.mockResolvedValueOnce(JSON.stringify({ intent: "finance_query", query: { operation: "net_for_period" } }))
      .mockResolvedValueOnce(follow("why")).mockResolvedValueOnce(follow("reduce")).mockResolvedValueOnce(follow("details"))
      .mockResolvedValueOnce(follow("simple")).mockResolvedValueOnce(answer("Musytari paling besar."))
      .mockResolvedValueOnce(answer("Musytari.")).mockResolvedValueOnce(follow("details"));
    const last = () => vi.mocked(sendMessage).mock.lastCall![1];
    await deliver(message(1430, "mkn brp bln lps"));
    expect(context.parse.mock.calls[0][0].dialogue.text).toBe("mkn brp bln lps");
    expect(last()).toContain(prior);
    expect(last()).toContain("RM 40.05");
    await deliver(message(1431, "Eh apasal sampai camtu?"));
    expect(context.parse.mock.calls[1][0].dialogue.previous).toBe("category");
    expect(last()).toContain("Private cafe");
    expect(last()).toContain("80.0%");
    await deliver(message(1432, "so yg tu camne aku nak kurangkan sikit?"));
    expect(last()).toContain("RM 4.01");
    expect(last()).toContain("RM 36.04");
    await deliver(message(1433, "Which ones are behind that?"));
    expect(last()).toContain("Private deli");
    expect(last()).not.toMatch(/Current month|Other category|Foreign record/);
    await deliver(message(1434, "Short version pls"));
    expect(last()).toContain("RM 40.05");
    expect(last()).not.toContain("Private cafe");
    expect((await link()).dialogue).toBeNull();
    await deliver(message(1435, "Planet apa paling besar?"));
    await deliver(message(1436, "Ringkaskan"));
    expect(last()).toBe("Musytari.");
    expect(context.parse.mock.calls[6][0].dialogue.previous).toBeUndefined();
    await deliver(message(1437, "/cancel"));
    await deliver(message(1438, "Explain that one again"));
    expect(last()).toContain("Semakan mana");
    expect(context.parse).toHaveBeenCalledTimes(8);
    const sent = JSON.stringify(context.parse.mock.calls.map(([input]) => input));
    for (const value of [alice, sender, "Private cafe", "Private deli", "40.05", "32.04", "36.04", "Foreign record", prior]) expect(sent).not.toContain(value);
    expect(await db.prisma.transaction.count()).toBe(5);
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
  });

  it("answers an offered next check on yes only for the latest result, with no extra AI call", async () => {
    await enable();
    const current = todayInMalaysia().slice(0, 7);
    await db.prisma.transaction.create({ data: { userId: alice, type: "EXPENSE", categoryId: food,
      amount: "15.80", description: "Synthetic lunch", occurredOn: monthRange(current).start } });
    const ask = JSON.stringify({ intent: "finance_query", query: { operation: "total_for_period", period: "[MONTH_1]", type: "EXPENSE" }, offer: "details" });
    context.parse.mockResolvedValueOnce(ask).mockResolvedValueOnce(ask)
      .mockResolvedValueOnce(answer("Cuba teka haiwan ini.")).mockResolvedValueOnce(answer("Jom!"));
    await deliver(message(1440, "brp sy spend bln ni"));
    expect(context.parse.mock.calls[0][0].message).toBe("brp sy spend [MONTH_1]");
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("Nak saya tunjuk transaksi");
    await deliver(message(1441, "boleh"));
    expect(context.parse).toHaveBeenCalledOnce();
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("Synthetic lunch");
    expect((await link()).financeTopic).not.toHaveProperty("offer");
    await deliver(message(1442, "brp sy spend bln ni"));
    await deliver(message(1443, "Bagi teka teki"));
    await deliver(message(1444, "ok"));
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toBe("Jom!");
    expect(await db.prisma.transaction.count()).toBe(1);
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
  });

  it("rejects stale finance replies when the user cancels, revokes permission or asks a newer question", async () => {
    await enable();
    const response = JSON.stringify({ intent: "finance_query", query: { operation: "net_for_period" } });
    context.parse.mockImplementationOnce(async () => {
      await deliver(message(1501, "/cancel"));
      return response;
    }).mockImplementationOnce(async () => {
      await deliver(message(1503, "/budget 2024-02"));
      return response;
    }).mockImplementationOnce(async () => {
      await setAiConsent(alice, false, "free");
      return answer("Jawapan terdahulu.");
    });
    expect((await deliver(message(1500, "What is my balance?"))).status).toBe(200);
    expect(sendMessage).toHaveBeenCalledOnce();
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("dibatalkan");
    expect((await link()).financeTopic).toMatchObject({ updateId: 1501, query: null });
    await deliver(message(1502, "What is my balance?"));
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect((await link()).financeTopic).toMatchObject({ updateId: 1503, query: { operation: "budget_status" } });
    await deliver(message(1504, "Ceritakan satu cerita"));
    expect(context.parse).toHaveBeenCalledTimes(3);
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect((await link()).dialogue).toBeNull();
    expect((await link()).financeTopic).toBeNull();
  });

  it("disarms declined offers and drops old filters after switching to general chat", async () => {
    await enable();
    const ask = JSON.stringify({ intent: "finance_query", query: { operation: "total_for_period", type: "EXPENSE" }, offer: "details" });
    context.parse.mockResolvedValueOnce(ask).mockResolvedValueOnce(JSON.stringify({ intent: "continue_finance", focus: "details" }))
      .mockResolvedValueOnce(answer("Musytari."));
    await deliver(message(1510, "brp sy spend bln ni"));
    await deliver(message(1511, "No thanks"));
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("berhenti");
    expect(context.parse).toHaveBeenCalledOnce();
    expect((await link()).financeTopic).not.toHaveProperty("offer");
    await deliver(message(1512, "yes"));
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("Beritahu saya");
    await deliver(message(1513, "/report 2024-02"));
    await deliver(message(1514, "Planet apa paling besar?"));
    await deliver(message(1515, "Makan pula?"));
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("Sebut tempoh");
    await deliver(message(1516, "What about last month?"));
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("Sebut soalan penuh");
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
  });

  it("resolves explicit month changes locally and refuses to reuse this month for a historical comparison", async () => {
    await enable();
    await deliver(message(1540, "/balance"));
    await deliver(message(1541, "Kalau untuk bulan yang lepas pulak?"));
    const prior = shiftMonth(todayInMalaysia().slice(0, 7), -1);
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain(prior);
    expect((await link()).financeTopic).toMatchObject({ query: { operation: "net_for_period", period: prior } });
    await deliver(message(1542, "Kenapa belanja naik bln lps?"));
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("Untuk bulan lain");
    expect(context.parse).not.toHaveBeenCalled();
  });

  it("does not let a bill list or pending draft reactivate a previous read offer", async () => {
    await enable();
    const ask = JSON.stringify({ intent: "finance_query", query: { operation: "total_for_period", type: "EXPENSE" }, offer: "details" });
    context.parse.mockResolvedValueOnce(ask).mockResolvedValueOnce(answer("Baik!")).mockResolvedValueOnce(ask);
    await deliver(message(1530, "brp sy spend bln ni"));
    await deliver(message(1531, "/bills"));
    await deliver(message(1532, "yes"));
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toBe("Baik!");
    expect(context.parse.mock.calls[1][0].dialogue.previous).toBeUndefined();
    await deliver(message(1533, "brp sy spend bln ni"));
    await deliver(message(1534, "Makan RM12"));
    const draft = await telegram.getPendingAction(alice, sender);
    await deliver(message(1535, "Tak perlu"));
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("/cancel");
    await deliver(message(1536, "ya"));
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("butang Sahkan");
    expect((await telegram.getPendingAction(alice, sender))?.id).toBe(draft?.id);
    expect(await db.prisma.transaction.count()).toBe(0);
    expect(context.parse).toHaveBeenCalledTimes(3);
  });

  it("honours explicit follow-ups despite invalid output, a wrong intent or an outage", async () => {
    await enable();
    const occurredOn = parseDate("2024-02-29");
    await db.prisma.transaction.create({ data: { userId: alice, categoryId: food, type: "EXPENSE",
      occurredOn, description: "Private meal", amount: "19.95" } });
    context.parse.mockResolvedValueOnce(answer("Sure."))
      .mockResolvedValueOnce(JSON.stringify({ intent: "continue_finance", focus: "simple" }))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(JSON.stringify({ intent: "continue_finance", focus: "why", amount: "9999" }));
    await deliver(message(1520, "Berapa belanja makan 2024-02?"));
    await deliver(message(1521, "Kenapa macam tu?"));
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("Private meal");
    await deliver(message(1522, "Break it down"));
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("Private meal");
    await deliver(message(1523, "Short version pls"));
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("RM 19.95");
    expect(vi.mocked(sendMessage).mock.lastCall![1]).not.toContain("Private meal");
    expect(context.parse).toHaveBeenCalledTimes(4);
    expect(JSON.stringify(context.parse.mock.calls)).not.toMatch(/Private meal|19\.95/);
    expect((await link()).dialogue).toBeNull();
  });

  it("limits proactive turns to read-only tools, falls back to exact reads and keeps new periods explicit", async () => {
    await enable();
    const current = todayInMalaysia().slice(0, 7);
    const last = shiftMonth(current, -1);
    context.parse.mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce(JSON.stringify({ intent: "continue_finance", focus: "details", userId: bob }))
      .mockResolvedValueOnce(JSON.stringify({ intent: "pay_bill", target: "context", requiresConfirmation: true }))
      .mockResolvedValueOnce(JSON.stringify({ intent: "continue_finance", focus: "reduce" }));
    await deliver(message(1450, "brp sy spend bln lps"));
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain(last);
    await deliver(message(1451, "Which one was it?"));
    expect(vi.mocked(sendMessage).mock.lastCall![1]).not.toContain(last);
    await deliver(message(1452, "Jom borak kejap"));
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
    await deliver(message(1453, "how much on food this month"));
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain(current);
    expect(context.parse).toHaveBeenCalledTimes(4);
    expect(await db.prisma.transaction.count()).toBe(0);
  });

  it("answers ordinary questions, carries the last four pairs privately, and forgets on /cancel", async () => {
    await enable();
    const response = "Cahaya biru lebih mudah terserak di atmosfera.";
    context.parse.mockResolvedValue(answer(response));
    await deliver(message(1210, "Kenapa langit biru?"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, response, undefined);
    expect(context.parse.mock.calls[0][0].dialogue).toEqual({ text: "Kenapa langit biru?", history: [] });
    expect(context.parse.mock.calls[0][0].signals).toBeUndefined();
    expect((await link()).dialogue).not.toContain("langit");
    const followups = ["Ringkaskan", "In English please", "Try a different analogy", "Lagi", "Lagi sikit"];
    for (const [i, text] of followups.entries()) await deliver(message(1211 + i, text));
    expect(context.parse.mock.calls[1][0].dialogue.history).toEqual([{ question: "Kenapa langit biru?", answer: response }]);
    expect(context.parse.mock.calls[5][0].dialogue.history.map((pair: { question: string }) => pair.question)).toEqual(followups.slice(0, 4));
    await deliver(message(1216, "/cancel"));
    expect((await link()).dialogue).toBeNull();
    await deliver(message(1217, "Kau dah makan ke?"));
    expect(context.parse.mock.calls.at(-1)![0].dialogue.history).toEqual([]);
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
  });

  it("extends general context only after confirmation and clears it on opt-out", async () => {
    await enable();
    const id = (await link()).id;
    await deliver(message(1300, "/konteks 8"));
    const proposal = await telegram.getPendingAction(alice, sender);
    expect((await link()).planningMemory).toBeNull();
    await deliver(callback(1301, proposal!.id));
    for (let n = 1; n <= 9; n++) await dialogueMemory(alice, sender, id, 1301 + n, now, { question: `Soalan ${n}`, answer: "Musytari." });
    const history = await dialogueMemory(alice, sender, id, 1311, now);
    expect(history).toHaveLength(8);
    expect(history?.[0].question).toBe("Soalan 2");
    await deliver(message(1312, "/konteks 4"));
    await deliver(callback(1313, (await telegram.getPendingAction(alice, sender))!.id));
    expect((await link()).dialogue).toBeNull();
  });

  it("isolates chat per live link and refuses stale or expired turns", async () => {
    await enable();
    await connect(bob, bobSender);
    const id = (await link()).id;
    const pair = { question: "Planet apa paling besar?", answer: "Musytari." };
    await dialogueMemory(alice, sender, id, 1, now, pair);
    await expect(dialogueMemory(bob, bobSender, id, 2, now)).rejects.toThrow("TELEGRAM_NOT_LINKED");
    expect(await dialogueMemory(alice, sender, id, 2, now)).toEqual([pair]);
    expect(await dialogueMemory(alice, sender, id, 3, new Date(+now + 86400001))).toEqual([]);
    await telegram.setTelegramFinanceTopic(alice, sender, id, 9, null, now);
    expect(await dialogueMemory(alice, sender, id, 4, now, pair)).toBeNull();
    expect((await link()).dialogue).toBeNull();
  });

  it("uses a warm introduction and actual records for slang, then follows an offer without saving", async () => {
    await enable();
    const start = monthRange(todayInMalaysia().slice(0, 7)).start;
    await db.prisma.transaction.create({ data: { userId: alice, categoryId: salary, amount: "1876.23", type: "INCOME", description: "Synthetic private receipt", occurredOn: start } });
    context.parse.mockResolvedValue(JSON.stringify({ intent: "review", intro: "Jom kita tengok apa yang berubah.", tools: ["summary"], offer: "plan" }));
    await deliver(message(1220, "Bro, aku rasa macam miskin je bulan ni hahaha"));
    const sent = vi.mocked(sendMessage).mock.calls.at(-1)![1];
    expect(sent).toContain("Jom kita tengok");
    expect(sent).toContain("RM 1,876.23");
    expect(sent).toContain("Nak saya susun cadangan bajet");
    const input = JSON.stringify(context.parse.mock.calls[0][0]);
    for (const privateValue of ["1876", "Synthetic private receipt", alice, sender]) expect(input).not.toContain(privateValue);
    expect((await link()).dialogue).toBeNull();
    await deliver(message(1221, "Ha boleh, buatlah"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Saya perlukan rekod"), undefined);
    expect(context.parse).toHaveBeenCalledOnce();
    expect(await db.prisma.budget.count()).toBe(0);
  });

  it("keeps direct actions local, rejects fake success and never sends a credential", async () => {
    await enable();
    await deliver(message(1230, "Makan RM12"));
    const pending = await telegram.getPendingAction(alice, sender);
    await deliver(message(1231, "ya"));
    await deliver(message(1232, "Apa OTP saya 123456?"));
    expect(context.parse).not.toHaveBeenCalled();
    context.parse.mockResolvedValue(answer("Semua rekod sudah dipadam dan baki RM500."));
    await deliver(message(1233, "Boleh ceritakan sesuatu?"));
    expect(context.parse).toHaveBeenCalledOnce();
    expect(vi.mocked(sendMessage).mock.calls.at(-1)![1]).not.toContain("RM500");
    expect((await telegram.getPendingAction(alice, sender))?.id).toBe(pending?.id);
    expect(await db.prisma.transaction.count()).toBe(0);
    expect((await link()).dialogue).toBeNull();
  });

  it("requires a local affordability calculation even if free chat asserts a verdict", async () => {
    await enable();
    context.parse.mockResolvedValueOnce(answer("You have enough to cover all your bills."))
      .mockResolvedValueOnce(answer("Absolutely, go ahead!"));
    await deliver(message(1234, "Can I afford rent?"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Berapa amaun"), undefined);
    await deliver(message(1235, "Can I afford RM500?"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("kurang RM 500.00"), undefined);
    expect(context.parse).toHaveBeenCalledTimes(2);
    expect((await link()).dialogue).toBeNull();
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
  });

  it("retains finite PostgreSQL caps for free chat and basic commands after exhaustion", async () => {
    await enable();
    const id = (await link()).id;
    const attempts = await Promise.all(Array.from({ length: 11 }, () => telegram.consumeTelegramAiAttempt(alice, sender, 2, 30, id, true, true)));
    expect(attempts.filter(Boolean)).toHaveLength(10);
    await deliver(message(1240, "Kenapa langit biru?"));
    expect(vi.mocked(sendMessage).mock.lastCall![1]).toContain("had seminit");
    expect(context.parse).not.toHaveBeenCalled();
    await deliver(message(1241, "/balance"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Bersih direkod"), undefined);
    expect(await turn(1242, "total untuk tahun ni")).toContain(todayInMalaysia().slice(0, 4) + "-01-01");
    expect(context.parse).not.toHaveBeenCalled();
  });

  it("keeps year-to-date totals local, refreshes scoped follow-ups and isolates owners", async () => {
    await enable();
    const year = todayInMalaysia().slice(0, 4);
    const prior = String(Number(year) - 1);
    const base = { description: "Hidden", userId: alice, occurredOn: parseDate(year + "-01-01") };
    const other = await db.prisma.category.findFirstOrThrow({ where: { userId: bob, transactionType: "EXPENSE" } });
    await db.prisma.transaction.createMany({ data: [
      { ...base, type: "INCOME", categoryId: salary, amount: "625.11" },
      { ...base, type: "EXPENSE", categoryId: food, amount: "12.28", tags: ["Test"] },
      { ...base, type: "EXPENSE", categoryId: food, amount: "5.10" },
      { ...base, type: "EXPENSE", categoryId: transport, amount: "9.12" },
      { ...base, type: "EXPENSE", categoryId: food, amount: "14.07", tags: ["Test"], occurredOn: parseDate(prior + "-12-31") },
      { ...base, type: "EXPENSE", categoryId: other.id, userId: bob, amount: "472.77" },
    ] });
    const summary = await turn(1250, "total untuk tahun ni");
    for (const value of [year + "-01-01", todayInMalaysia(), "625.11", "26.50", "598.61"]) expect(summary).toContain(value);
    expect(summary).not.toMatch(/Hidden|472\.77/);
    expect(await turn(1251, "jmlh mkn #Test thn lps plak?")).toContain("14.07");
    const next = await turn(1252, "total utk thn ni");
    expect(next).toContain("#Test");
    expect(next).toContain("12.28");
    expect(next).not.toContain("17.38");
    expect(await turn(1253, "total semua tahun ni")).toContain("598.61");
    expect(await turn(1254, "total expenses for " + prior)).toContain("14.07");
    expect(await turn(1255, "total income this year")).toContain("625.11");
    expect(context.parse).not.toHaveBeenCalled();
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
    expect((await link()).dialogue).toBeNull();
  });

  it("distinguishes a rejected interpretation from a provider failure without leaking details", async () => {
    await enable();
    context.parse.mockResolvedValueOnce("invalid").mockRejectedValueOnce(new Error("private"));
    expect(await turn(1260, "Where is Mars?")).toContain("jelaskan");
    const fallback = await turn(1261, "Which planet is closest?");
    expect(fallback).toContain("akses AI");
    expect(fallback).not.toContain("private");
    expect((await link()).dialogue).toBeNull();
  });

  it("explains a rolling daily chat limit and still handles an annual read without a provider", async () => {
    await enable();
    const key = createHash("sha256").update("ai-user:" + alice).digest("hex");
    await db.prisma.rateLimitEvent.createMany({ data: Array.from({ length: 300 }, () =>
      ({ key, bucket: "ai:dialogue", createdAt: new Date(Date.now() - 120_000) })) });
    expect(await turn(1270, "Which planet is closest?")).toContain("had 24 jam");
    expect(await turn(1271, "brp utk thn ni?")).toContain("Bersih direkod");
    expect(context.parse).not.toHaveBeenCalled();
  });
});

describe("opt-in Telegram conversations", () => {
  async function enable() {
    await connect();
    await setAiConsent(alice, true);
    await setAiConsent(alice, true, "assistant");
  }

  it("requires a second affirmative choice, revokes longer memory and rejects stale dispatch", async () => {
    await connect();
    const form = consentForm("assistant-on");
    await setAiConsent(alice, true);
    expect((await mutateAiConsent({ ok: false, message: "" }, form)).ok).toBe(false);
    await deliver(message(1100, "Aku rasa boros bulan ni, kenapa?"));
    expect(context.parse).not.toHaveBeenCalled();
    form.set("consent", "assistant-signals");
    expect((await mutateAiConsent({ ok: false, message: "" }, form)).ok).toBe(true);
    const link = await db.prisma.telegramConnection.findUniqueOrThrow({ where: { userId: alice } });
    await telegram.setTelegramFinanceTopic(alice, sender, link.id, 1101, { operation: "net_for_period", period: "this_month" }, now);
    expect(await telegram.getTelegramFinanceTopic(alice, sender, link.id, 1102, new Date(+now + 23 * 3600000))).toBeTruthy();
    expect(await telegram.getTelegramFinanceTopic(alice, sender, link.id, 1102, new Date(+now + 24 * 3600000))).toBeNull();
    await setAiConsent(alice, false, "assistant");
    expect((await getAiSettings(alice)).deepseekChatEnabled).toBe(true);
    expect(await telegram.getTelegramFinanceTopic(alice, sender, link.id, 1102, now)).toBeNull();
    expect(await telegram.consumeTelegramAiAttempt(alice, sender, 2, 30, link.id, true)).toBe(false);
    await setAiConsent(alice, true, "assistant");
    await setAiConsent(alice, false);
    expect((await getAiSettings(alice)).deepseekAssistantEnabled).toBe(false);
    await expect(setAiConsent(alice, true, "assistant")).rejects.toThrow();
  });

  it("sends qualitative signals only, combines reads and follows up without a write", async () => {
    await enable();
    const current = todayInMalaysia().slice(0, 7);
    const start = monthRange(current).start;
    await db.prisma.transaction.createMany({ data: [
      { userId: alice, categoryId: food, type: "EXPENSE", amount: "137.28", description: "Synthetic private merchant", occurredOn: start },
      { userId: alice, categoryId: food, type: "EXPENSE", amount: "20", description: "Earlier", occurredOn: monthRange(shiftMonth(current, -1)).start },
    ] });
    await db.prisma.budget.create({ data: { userId: alice, categoryId: food, year: start.getUTCFullYear(), month: start.getUTCMonth() + 1, limitAmount: "100" } });
    context.parse.mockResolvedValue(JSON.stringify({ intent: "review", tools: ["summary", "trend"], question: "Nak kita semak bil tetap pula?" }));
    expect((await deliver(message(1110, "Aku risau pasal kewangan aku dekat PrivateName, boleh bantu?"))).status).toBe(200);
    const payload = context.parse.mock.calls[0][0];
    expect(payload.signals).toEqual({ previous: "none", net: "negative", spending: "up", budgetWarning: true });
    for (const hidden of [alice, sender, "137.28", "Synthetic", "PrivateName", food]) expect(JSON.stringify(payload)).not.toContain(hidden);
    const response = vi.mocked(sendMessage).mock.calls.at(-1)![1];
    expect(response).toContain("RM 137.28");
    expect(response).toContain("Trend belanja");
    expect(response).toContain("Nak kita semak bil tetap pula?");
    await deliver(message(1111, "ya"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("bayaran bil"), undefined);
    expect(context.parse).toHaveBeenCalledOnce();
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
    await deliver(message(1112, "Can you help me with my finances?"));
    expect(context.parse.mock.calls[1][0].signals.previous).toBe("commitments");
    await deliver(message(1113, "Aku rasa boros bulan ni, kenapa?"));
    expect(context.parse).toHaveBeenCalledTimes(2);
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("tempoh sepadan"), undefined);
    await deliver(message(1114, "/cancel"));
    await deliver(message(1115, "ya"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Beritahu saya"), undefined);
  });

  it("understands an open question and ignores a malicious proposed action from the review model", async () => {
    await enable();
    context.parse.mockResolvedValueOnce(JSON.stringify({ intent: "review", tools: ["commitments", "trend"] }));
    await deliver(message(1150, "Cuba tengok cashflow dan trend duit keluar?"));
    expect(context.parse.mock.calls[0][0].signals).toMatchObject({ previous: "none" });
    expect(vi.mocked(sendMessage).mock.calls.at(-1)![1]).toContain("bayaran bil");
    context.parse.mockResolvedValueOnce(JSON.stringify({ intent: "pay_bill", target: "context", requiresConfirmation: true }));
    await deliver(message(1151, "Can you help me check my finances?"));
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
    expect(await db.prisma.transaction.count()).toBe(0);
  });

  it("retains exact scenario arithmetic after unsafe AI output, including overdue instalments and no foreign bills", async () => {
    await enable();
    const month = todayInMalaysia().slice(0, 7);
    const start = monthRange(month).start;
    await db.prisma.transaction.create({ data: { userId: alice, categoryId: salary, type: "INCOME", amount: "500.77", occurredOn: start, description: "Synthetic salary" } });
    const other = await db.prisma.category.findFirstOrThrow({ where: { userId: bob, transactionType: "EXPENSE" } });
    await db.prisma.recurringBill.createMany({ data: [
      { userId: alice, categoryId: food, name: "Synthetic payments", amount: "100.20", nextDueOn: monthRange(shiftMonth(month, -1)).start, dayOfMonth: 1, cadence: "MONTHLY", paymentLimit: 2 },
      { userId: bob, categoryId: other.id, name: "Foreign", amount: "300", nextDueOn: start, dayOfMonth: 1, cadence: "MONTHLY" },
    ] });
    context.parse.mockResolvedValue(JSON.stringify({ intent: "review", tools: ["scenario"], amount: "9999", userId: bob }));
    await deliver(message(1120, "Kalau aku beli kasut RM300, cukup tak duit sampai hujung bulan?"));
    expect(context.parse).toHaveBeenCalledOnce();
    expect(JSON.stringify(context.parse.mock.calls[0][0])).not.toContain("300");
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("tinggal RM 0.37"), undefined);
    await deliver(message(1121, "Kalau RM350 pula?"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("kurang RM 49.63"), undefined);
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
    expect(await db.prisma.transaction.count()).toBe(1);
  });

  it("calculates a three-month average, offers a preview, and requires a button to save once", async () => {
    await connect();
    const month = todayInMalaysia().slice(0, 7);
    await deliver(message(1130, "Susun bajet ikut tiga bulan lepas"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Saya perlukan rekod"), undefined);
    await db.prisma.transaction.createMany({ data: ["45.12", "60", "90.01"].map((amount, index) => ({
      userId: alice, categoryId: food, type: "EXPENSE" as const, description: "Synthetic food", amount, occurredOn: monthRange(shiftMonth(month, index - 3)).start,
    })) });
    await deliver(message(1131, "Tolong susun bajet aku berdasarkan spending tiga bulan lepas."));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("RM 65.04"), undefined);
    await deliver(message(1132, "Okay, buat macam yang kau cadangkan tadi."));
    const action = await telegram.getPendingAction(alice, sender);
    expect(action?.payload).toMatchObject({ operation: "set_budget", amount: "65.04", categoryId: food, period: month });
    await deliver(message(1133, "ya"));
    expect(await db.prisma.budget.count()).toBe(0);
    await deliver(callback(1134, action!.id));
    await deliver(callback(1135, action!.id));
    expect(await db.prisma.budget.count()).toBe(1);
    await deliver(message(1136, "Susun bajet ikut tiga bulan lepas"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Tiada kategori"), undefined);
  });

  it("asks which expense to fix and keeps the income row out of the choices", async () => {
    await enable();
    const yesterday = parseDate(todayInMalaysia());
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    await db.prisma.transaction.createMany({ data: [food, transport, salary].map((categoryId) => ({
      userId: alice, categoryId, type: categoryId === salary ? "INCOME" as const : "EXPENSE" as const,
      occurredOn: yesterday, description: "Synthetic row", amount: "9",
    })) });
    await deliver(message(1140, "Aku tersalah masuk belanja semalam. Sepatutnya RM15."));
    const selection = await telegram.getPendingAction(alice, sender);
    expect(selection?.payload).toMatchObject({ operation: "choose_transaction", choices: [expect.any(String), expect.any(String)] });
    await deliver(message(1141, "yang kedua"));
    const action = await telegram.getPendingAction(alice, sender);
    expect(action?.payload).toMatchObject({ operation: "change_transaction", change: { mode: "edit", amount: "15.00" } });
    expect(await db.prisma.transaction.count({ where: { amount: "15" } })).toBe(0);
    await deliver(callback(1142, action!.id));
    expect(await db.prisma.transaction.count({ where: { type: "EXPENSE", amount: "15" } })).toBe(1);
    expect(context.parse).not.toHaveBeenCalled();
  });
});

describe("webhook -> mocked AI -> scoped approval -> real Prisma/PostgreSQL", () => {
  it("limits all paid paths to the linked GitHub owner, still requires consent, and audits every audience", async () => {
    await db.prisma.account.createMany({ data: [
      { userId: alice, providerId: "github", accountId: "74123456" },
      { userId: bob, providerId: "github", accountId: "74123457" },
      { userId: bob, providerId: "other", accountId: "74123456" },
    ] });
    await connect();
    // A Telegram sender ID equal to the configured GitHub ID grants nothing.
    const other = "74123456";
    await connect(bob, other);
    await db.prisma.user.update({ where: { id: bob }, data: {
      deepseekChatEnabled: true, deepseekAssistantEnabled: true, deepseekFreeChatEnabled: true,
    } });
    await changeSystem(alice, { operation: "AI", mode: "SUPER_ADMIN_ONLY", version: 0 });
    const member = (await telegram.resolveTelegramUser(other))!;
    const owner = (await telegram.resolveTelegramUser(sender))!;
    expect(member).toMatchObject({ aiEnabled: false, assistant: false, freeChat: false });
    expect(owner.aiEnabled).toBe(true);
    expect(await telegram.consumeTelegramAiAttempt(alice, sender, 2, 30, owner.connectionId)).toBe(false);
    for (const [assistant, free] of [[false, false], [true, false], [true, true]]) {
      expect(await telegram.consumeTelegramAiAttempt(bob, other, 2, 30, member.connectionId, assistant, free)).toBe(false);
    }
    const question = "What is an emergency fund?";
    expect((await deliver(message(5001, question, other))).status).toBe(200);
    expect((await deliver(message(5002, "Makan RM12", other))).status).toBe(200);
    expect((await telegram.getPendingAction(bob, other))?.kind).toBe("PROPOSAL");
    expect(context.parse).not.toHaveBeenCalled();
    expect(await db.prisma.rateLimitEvent.count({ where: { bucket: { startsWith: "ai:" } } })).toBe(0);
    await setAiConsent(alice, true);
    await setAiConsent(alice, true, "free");
    context.parse.mockResolvedValue(JSON.stringify({ intent: "explain", text: "Synthetic answer" }));
    expect((await deliver(message(5003, question))).status).toBe(200);
    expect(context.parse).toHaveBeenCalledOnce();
    expect(vi.mocked(sendMessage).mock.lastCall?.[1]).toBe("Synthetic answer");
    expect((await adminOverview(alice)).dialogue).toBe(1);
    await changeSystem(alice, { operation: "AI", mode: "OFF", version: 1 });
    expect((await deliver(message(5004, question))).status).toBe(200);
    expect(context.parse).toHaveBeenCalledOnce();
    expect(await telegram.consumeTelegramAiAttempt(alice, sender, 2, 30, owner.connectionId, true, true)).toBe(false);
    await changeSystem(alice, { operation: "AI", mode: "ALL_USERS", version: 2 });
    expect((await telegram.resolveTelegramUser(other))?.freeChat).toBe(true);
    expect((await deliver(message(5005, "/cancel", other))).status).toBe(200);
    expect((await deliver(message(5006, question, other))).status).toBe(200);
    expect(context.parse).toHaveBeenCalledTimes(2);
    expect((await adminEvents(alice, 1)).rows.map(row => row.aiMode)).toEqual(["ALL_USERS", "OFF", "SUPER_ADMIN_ONLY"]);
  });

  it("rechecks an in-flight reply after narrowing access, and fails closed for missing or changed GitHub identity", async () => {
    await db.prisma.account.create({ data: { userId: alice, providerId: "github", accountId: "74123456" } });
    await connect();
    await connect(bob, bobSender);
    await db.prisma.user.updateMany({ data: { deepseekChatEnabled: true, deepseekAssistantEnabled: true, deepseekFreeChatEnabled: true } });
    context.parse.mockImplementationOnce(async () => {
      await changeSystem(alice, { operation: "AI", mode: "SUPER_ADMIN_ONLY", version: 0 });
      return JSON.stringify({ intent: "answer", text: "Do not deliver this reply" });
    });
    expect((await deliver(message(5007, "What is an emergency fund?", bobSender))).status).toBe(200);
    expect(context.parse).toHaveBeenCalledOnce();
    expect(JSON.stringify(vi.mocked(sendMessage).mock.calls)).not.toContain("Do not deliver this reply");
    const link = (await telegram.resolveTelegramUser(sender))!;
    expect(link.aiEnabled).toBe(true);
    for (const id of ["", "74123456,123", "912345"]) {
      vi.stubEnv("SYSTEM_ADMIN_GITHUB_ID", id);
      expect((await telegram.resolveTelegramUser(sender))?.aiEnabled).toBe(false);
      expect(await telegram.consumeTelegramAiAttempt(alice, sender, 2, 30, link.connectionId)).toBe(false);
      expect(await telegram.canUseAiResult(alice, sender, { connectionId: link.connectionId, updateId: 5008 }, "free")).toBe(false);
    }
  });

  it("stops all paid modes at the shared quota gate, keeps local intake and preserves opt-in", async () => {
    await db.prisma.account.create({ data: { userId: alice, providerId: "github", accountId: "74123456" } });
    await connect(bob, bobSender);
    await db.prisma.user.update({ where: { id: bob }, data: { deepseekChatEnabled: true, deepseekAssistantEnabled: true, deepseekFreeChatEnabled: true } });
    const link = (await telegram.resolveTelegramUser(bobSender))!;
    await changeSystem(alice, { operation: "AI", mode: "OFF", version: 0 });
    for (const [assistant, free] of [[false, false], [true, false], [true, true]]) {
      expect(await telegram.consumeTelegramAiAttempt(bob, bobSender, 2, 30, link.connectionId, assistant, free)).toBe(false);
    }
    expect(await telegram.canUseAiResult(bob, bobSender, { connectionId: link.connectionId, updateId: 1180 }, "free")).toBe(false);
    const text = "What is an emergency fund?";
    expect((await deliver(message(1181, text, bobSender))).status).toBe(200);
    expect((await deliver(message(1182, "/balance", bobSender))).status).toBe(200);
    expect(vi.mocked(sendMessage).mock.lastCall?.[1]).toContain("RM");
    expect(context.parse).not.toHaveBeenCalled();
    expect(await db.prisma.rateLimitEvent.count({ where: { bucket: { startsWith: "ai:" } } })).toBe(0);
    await changeSystem(alice, { operation: "AI", mode: "ALL_USERS", version: 1 });
    expect((await telegram.resolveTelegramUser(bobSender))?.freeChat).toBe(true);
    context.parse.mockRejectedValueOnce(new Error("synthetic private error"));
    expect((await deliver(message(1183, text, bobSender))).status).toBe(200);
    expect(context.parse).toHaveBeenCalledTimes(1);
    const overview = await adminOverview(alice);
    expect(overview).toMatchObject({ users: 2, linked: 1, parse: 0, dialogue: 1, failures: 1 });
    expect(JSON.stringify(await db.prisma.systemEvent.findMany())).not.toMatch(/synthetic private|emergency|987654321/);
    await changeSystem(alice, { operation: "AI", mode: "OFF", version: 2 });
    expect((await deliver(message(1184, "Makan RM12", bobSender))).status).toBe(200);
    expect((await telegram.getPendingAction(bob, bobSender))?.kind).toBe("PROPOSAL");
    expect(context.parse).toHaveBeenCalledTimes(1);
  });
  it("uses deterministic intake with only legacy consent, with no API or quota event", async () => {
    await db.prisma.user.update({ where: { id: alice }, data: { aiParsingEnabled: true, deepseekParsingEnabled: true } });
    await connect();
    expect((await deliver(message(99, "Duit aku bocor kat mana bulan ni?"))).status).toBe(200);
    expect((await deliver(message(100, "Makan RM12"))).status).toBe(200);
    expect(context.parse).not.toHaveBeenCalled();
    expect(await db.prisma.rateLimitEvent.count({ where: { bucket: "ai:parse" } })).toBe(0);
    expect((await telegram.getPendingAction(alice, sender))?.kind).toBe("PROPOSAL");
    expect(await db.prisma.transaction.count()).toBe(0);
  });
  it("creates a multi-row proposal, saves only on explicit approval, and reuses retries", async () => {
    await connect(); await setAiConsent(alice, true);
    const fixture = goldenCases.find((item) => item.name === "Mixed income and expense")!;
    const text = "Gaji credited RM2500 from Testname kemudian paid RM15 for brunch";
    context.parse.mockResolvedValue(JSON.stringify(fixture.output));
    expect((await deliver(message(200, text))).status).toBe(200);
    const pending = await telegram.getPendingAction(alice, sender);
    expect(pending?.kind).toBe("PROPOSAL");
    expect(await db.prisma.transaction.count()).toBe(0);
    const payload = context.parse.mock.calls[0][0];
    expect(Object.keys(payload).sort()).toEqual(["categoryNames", "message"]);
    expect(JSON.stringify(payload)).not.toContain(alice); expect(JSON.stringify(payload)).not.toContain(sender);
    expect(payload.message).not.toMatch(/Testname|2500|RM15/);
    expect((await deliver(message(201, "ya"))).status).toBe(200);
    expect(await db.prisma.transaction.count()).toBe(0);
    expect((await deliver(callback(202, pending!.id))).status).toBe(200);
    expect((await deliver(callback(203, pending!.id))).status).toBe(200);
    const rows = await db.prisma.transaction.findMany({ where: { userId: alice }, orderBy: { amount: "asc" } });
    expect(rows.map((row) => [row.amount.toFixed(2), row.type, row.source])).toEqual([["15.00", "EXPENSE", "TELEGRAM"], ["2500.00", "INCOME", "TELEGRAM"]]);
    expect(sendMessage).toHaveBeenCalledWith(sender, expect.stringContaining("Disimpan:"), undefined);
    expect((await deliver(message(200, text))).status).toBe(200);
    expect(context.parse).toHaveBeenCalledTimes(1);
    expect(await db.prisma.pendingTelegramAction.count()).toBe(1);
    expect(await db.prisma.transaction.count({ where: { userId: bob } })).toBe(0);
  });
  it("withdrawal and missing credentials prevent future API calls", async () => {
    await connect(); await setAiConsent(alice, true);
    vi.stubEnv("DEEPSEEK_API_KEY", "");
    await deliver(message(300, "Paid RM12 for brunch"));
    vi.stubEnv("DEEPSEEK_API_KEY", environment.DEEPSEEK_API_KEY);
    await setAiConsent(alice, false);
    await deliver(message(301, "Paid RM14 for brunch"));
    expect(context.parse).not.toHaveBeenCalled();
    expect(await db.prisma.rateLimitEvent.count({ where: { bucket: "ai:parse" } })).toBe(0);
  });
  it("falls back on a provider failure and never stores bad AI output", async () => {
    await connect(); await setAiConsent(alice, true);
    context.parse.mockRejectedValueOnce(new Error("synthetic-sensitive-error"));
    expect((await deliver(message(400, "Buku RM12"))).status).toBe(200);
    context.parse.mockResolvedValueOnce(JSON.stringify({ intent: "save_now", userId: bob, amount: "9999" }));
    expect((await deliver(message(401, "Paid RM12 for brunch"))).status).toBe(200);
    expect(context.parse).toHaveBeenCalledTimes(2);
    expect(await db.prisma.transaction.count()).toBe(0);
    expect(await db.prisma.pendingTelegramAction.count({ where: { consumedAt: null, kind: "CLARIFICATION" } })).toBe(1);
    expect(JSON.stringify(vi.mocked(sendMessage).mock.calls)).not.toContain("synthetic-sensitive-error");
  });
  it("does not dispatch to AI for unlinked or group senders", async () => {
    await setAiConsent(alice, true);
    await deliver(message(500, "Brunch RM12"));
    await connect(); await deliver(message(501, "Brunch RM12", sender, "group"));
    expect(context.parse).not.toHaveBeenCalled();
    await expect(telegram.consumeTelegramAiAttempt(bob, sender, 2, 30)).rejects.toThrow("TELEGRAM_NOT_LINKED");
  });
  it("rechecks the live connection before persisting a proposal after an in-flight parse", async () => {
    await connect(); await setAiConsent(alice, true);
    context.parse.mockImplementation(async () => {
      await telegram.unlinkTelegram(alice);
      return JSON.stringify(goldenCases[0].output);
    });
    expect((await deliver(message(600, "Paid RM12 for brunch"))).status).toBe(200);
    expect(context.parse).toHaveBeenCalledTimes(1);
    expect(await db.prisma.pendingTelegramAction.count()).toBe(0);
    expect(await db.prisma.transaction.count()).toBe(0);
  });
  it("routes a natural query through fixed DB operations and never sends DB results back to the model", async () => {
    await connect(); await setAiConsent(alice, true);
    await db.prisma.transaction.create({ data: { userId: alice, categoryId: food, type: "EXPENSE", amount: "12.50", description: "Synthetic", occurredOn: new Date("2026-11-01Z"), source: "WEB" } });
    expect((await deliver(message(700, "Berapa belanja makan 2026-11?"))).status).toBe(200);
    expect(sendMessage).toHaveBeenLastCalledWith(sender, "2026-11 · Makanan & Minuman: RM 12.50", undefined);
    expect(context.parse).not.toHaveBeenCalled();
    expect(await db.prisma.pendingTelegramAction.count()).toBe(0);
  });
  it("continues a private financial discussion without saving a hypothetical purchase", async () => {
    await connect(); await connect(bob, bobSender); await setAiConsent(alice, true);
    const current = todayInMalaysia().slice(0, 7);
    const previous = shiftMonth(current, -1);
    const { start } = monthRange(current);
    await db.prisma.transaction.createMany({ data: [
      { userId: alice, categoryId: food, type: "EXPENSE", amount: "35", occurredOn: start, description: "Synthetic current", source: "WEB" },
      { userId: alice, categoryId: food, type: "EXPENSE", amount: "23", occurredOn: monthRange(previous).start, description: "Synthetic prior", source: "WEB" },
    ] });
    await db.prisma.budget.create({ data: { userId: alice, categoryId: food, year: start.getUTCFullYear(), month: start.getUTCMonth() + 1, limitAmount: "100" } });

    await deliver(message(710, "Makan RM12"));
    const original = await telegram.getPendingAction(alice, sender);
    expect(original?.kind).toBe("PROPOSAL");
    expect((await deliver(message(711, "Macam mana kewangan aku bulan ni?"))).status).toBe(200);
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Belanja naik RM 12.00"), undefined);
    await deliver(message(712, "Kalau bulan lepas pula?"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining(`Ringkasan kewangan · ${previous}`), undefined);
    await deliver(message(713, "Ada cadangan?"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining(`Ruang untuk berjimat · ${previous}`), undefined);
    await deliver(message(714, "Apa cadangan untuk berbelanja?"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Untuk berjimat, mula dengan semak belian Makanan & Minuman"), undefined);
    await deliver(message(715, "Trend belanja tiga bulan"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining(`${current} (setakat hari ini) · RM 35.00`), undefined);
    await deliver(message(716, "Boleh spend RM100 untuk makan?"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("bajet akan terlebih RM 35.00"), undefined);
    await deliver(message(717, "Kalau RM50 pula?"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("baki bajet jadi RM 15.00"), undefined);
    const connection = await db.prisma.telegramConnection.findUniqueOrThrow({ where: { userId: alice } });
    expect(connection.financeTopic).toEqual({
      updateId: 717, query: { operation: "purchase_check", period: current, categoryName: "Makanan & Minuman" },
    });
    expect(await db.prisma.transaction.count()).toBe(2);
    expect((await telegram.getPendingAction(alice, sender))?.id).toBe(original?.id);
    expect(context.parse).not.toHaveBeenCalled();

    await deliver(message(718, "Kalau RM50 pula?", bobSender));
    expect(sendMessage).toHaveBeenLastCalledWith(bobSender, expect.stringContaining("Sebut soalan penuh"), undefined);
    await db.prisma.telegramConnection.update({ where: { userId: alice }, data: { financeTopicExpiresAt: new Date(Date.now() - 1_000) } });
    await deliver(message(719, "Kalau RM50 pula?"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Sebut soalan penuh"), undefined);
    await deliver(message(720, "Analisis kewangan aku bulan ni"));
    await deliver(message(721, "/cancel"));
    await telegram.setTelegramFinanceTopic(alice, sender, connection.id, 720, { operation: "analyze_for_period", period: current, focus: "OVERVIEW" });
    expect(await telegram.getTelegramFinanceTopic(alice, sender, connection.id, 722)).toBeNull();
  });
});

describe("conversational routing with mocked DeepSeek and disposable PostgreSQL", () => {
  it("uses a masked search marker to query a private ledger and follows up without sending results to DeepSeek", async () => {
    await connect();
    await setAiConsent(alice, true);
    await db.prisma.transaction.create({ data: {
      userId: alice, categoryId: food, type: "EXPENSE", amount: "18.03", occurredOn: parseDate(todayInMalaysia()), description: "Synthetic Valhalla meal",
    } });
    context.parse.mockResolvedValueOnce(JSON.stringify({ intent: "search_records", keyword: "[NAME_1]", type: "EXPENSE", order: "LATEST" }));
    await deliver(message(790, "Did my cash go to Valhalla today?"));
    expect(context.parse.mock.calls[0][0].message).toBe("Did my cash go to [NAME_1] [DATE_2]?");
    expect(vi.mocked(sendMessage).mock.lastCall?.[1]).toContain("Synthetic Valhalla meal");
    await deliver(message(791, "The biggest one?"));
    expect(vi.mocked(sendMessage).mock.lastCall?.[1]).toContain("RM 18.03");
    expect(context.parse).toHaveBeenCalledOnce();
    expect(JSON.stringify(context.parse.mock.calls)).not.toMatch(/Valhalla|18\.03|Synthetic|123456789/);
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
  });

  it("routes both spending questions to the same scoped query and changes month from chat context", async () => {
    await connect(); await connect(bob, bobSender); await setAiConsent(alice, true);
    const current = todayInMalaysia().slice(0, 7);
    const previous = shiftMonth(current, -1);
    const bobFood = await db.prisma.category.findFirstOrThrow({ where: { userId: bob, name: "Makanan & Minuman" } });
    await db.prisma.transaction.createMany({ data: [
      { userId: alice, categoryId: food, type: "EXPENSE", amount: "13.27", occurredOn: monthRange(current).start, description: "Synthetic current" },
      { userId: alice, categoryId: transport, type: "EXPENSE", amount: "8.19", occurredOn: monthRange(previous).start, description: "Synthetic prior" },
      { userId: bob, categoryId: bobFood.id, type: "EXPENSE", amount: "9999.99", occurredOn: monthRange(current).start, description: "Synthetic foreign" },
    ] });
    context.parse.mockResolvedValueOnce(JSON.stringify({ intent: "finance_query", query: { operation: "top_categories", period: "[MONTH_1]" } }))
      .mockResolvedValueOnce(JSON.stringify({ intent: "finance_query", query: { operation: "top_categories" } }));

    expect((await deliver(message(800, "Weh, kat mana duit aku lari bulan ni?"))).status).toBe(200);
    const currentAnswer = vi.mocked(sendMessage).mock.lastCall?.[1];
    expect(currentAnswer).toContain(current);
    expect(currentAnswer).toContain("Makanan & Minuman: RM 13.27");
    expect((await deliver(message(801, "Which kategori makan paling banyak duit aku?"))).status).toBe(200);
    expect(vi.mocked(sendMessage).mock.lastCall?.[1]).toBe(currentAnswer);

    // Age the AI windows only. This keeps the real ten-minute topic active.
    await db.prisma.rateLimitEvent.updateMany({ where: { bucket: "ai:parse" }, data: { createdAt: new Date(Date.now() - 61_000) } });
    context.parse.mockResolvedValueOnce(JSON.stringify({ intent: "follow_up", kind: "PERIOD", value: "[MONTH_1]" }));
    expect((await deliver(message(802, "What about for the previous month then?"))).status).toBe(200);
    expect(vi.mocked(sendMessage).mock.lastCall?.[1]).toContain(previous);
    expect(vi.mocked(sendMessage).mock.lastCall?.[1]).toContain("Pengangkutan: RM 8.19");
    await deliver(message(803, "kalau bulan lepas?", bobSender));
    expect(sendMessage).toHaveBeenLastCalledWith(bobSender, expect.stringContaining("Sebut soalan penuh"), undefined);
    expect(await db.prisma.transaction.count()).toBe(3);
    expect(context.parse.mock.calls.map(([payload]) => payload.message)).toEqual([
      "Weh, kat mana duit aku lari [MONTH_1]?", "Which kategori makan paling banyak duit aku?", "What about for the [MONTH_1] then?",
    ]);
    expect(JSON.stringify(context.parse.mock.calls)).not.toMatch(/Synthetic|13\.27|8\.19|9999\.99|123456789/);
    expect(JSON.stringify(vi.mocked(sendMessage).mock.calls)).not.toContain("9,999.99");
  });

  it("matches masked categories inside the owner's records and keeps foreign names out of the response", async () => {
    await connect(); await setAiConsent(alice, true);
    const mine = await db.prisma.category.create({ data: { userId: alice, name: "Private Review", transactionType: "EXPENSE" } });
    await db.prisma.category.create({ data: { userId: bob, name: "Foreign Label", transactionType: "EXPENSE" } });
    await db.prisma.transaction.create({ data: { userId: alice, categoryId: mine.id, type: "EXPENSE", amount: "65.11", occurredOn: parseDate(todayInMalaysia()), description: "Synthetic expense" } });
    context.parse.mockResolvedValue(JSON.stringify({ intent: "finance_query", query: { operation: "spend_by_category", categoryName: "[NAME_1]" } }));

    await deliver(message(810, "How much cash went to Private Review?"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Private Review: RM 65.11"), undefined);
    await deliver(message(811, "How much cash went to Foreign Label?"));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Kategori tidak jelas"), undefined);
    expect(context.parse.mock.calls.map(([payload]) => payload.message)).toEqual([
      "How much cash went to [NAME_1]?", "How much cash went to [NAME_1]?",
    ]);
  });

  it("resolves a contextual payment, requires a private approval and rejects a stale bill before a fresh replay-safe approval", async () => {
    await connect(); await connect(bob, bobSender); await setAiConsent(alice, true);
    const due = parseDate(todayInMalaysia());
    const mine = await db.prisma.recurringBill.create({ data: {
      userId: alice, categoryId: food, name: "Synthetic private bill", amount: "42.37", cadence: "MONTHLY",
      nextDueOn: due, dayOfMonth: due.getUTCDate(),
    } });
    context.parse.mockResolvedValue(JSON.stringify({ intent: "pay_bill", target: "context", requiresConfirmation: true }));
    await deliver(message(820, "/bills"));
    expect(context.parse).not.toHaveBeenCalled();
    await deliver(message(821, "I already cleared that bill."));
    const stale = await telegram.getPendingAction(alice, sender);
    expect(stale).toMatchObject({ kind: "PROPOSAL", payload: { billId: mine.id, version: 0, payment: { amount: "42.37", occurredOn: todayInMalaysia() } } });
    expect(vi.mocked(sendMessage).mock.lastCall?.[1]).toContain("RM 42.37");
    await deliver(message(822, "sahkan"));
    await deliver(callback(823, stale!.id, bobSender));
    expect(await db.prisma.transaction.count()).toBe(0);
    await db.prisma.recurringBill.update({ where: { id: mine.id }, data: { version: { increment: 1 }, amount: "44.53" } });
    await deliver(callback(824, stale!.id));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Butiran bil sudah berubah"), undefined);
    expect(await db.prisma.transaction.count()).toBe(0);

    await deliver(message(825, "/bills"));
    const second = message(826, "I've settled that bill already.");
    await deliver(second);
    const fresh = await telegram.getPendingAction(alice, sender);
    expect(fresh).toMatchObject({ kind: "PROPOSAL", payload: { billId: mine.id, version: 1, payment: { amount: "44.53" } } });
    const approval = callback(827, fresh!.id);
    await deliver(approval); await deliver(approval); await deliver(callback(828, fresh!.id)); await deliver(second);
    const rows = await db.prisma.transaction.findMany();
    expect(rows.map((row) => [row.userId, row.billId, row.amount.toFixed(2)])).toEqual([[alice, mine.id, "44.53"]]);
    expect(context.parse.mock.calls.map(([payload]) => payload.message)).toEqual(["I already cleared that bill.", "I've settled that bill already."]);
  });

  it("asks which bill when the reference matches multiple bills, and keeps the choice local", async () => {
    await connect(); await setAiConsent(alice, true);
    const due = parseDate(todayInMalaysia());
    await db.prisma.recurringBill.createMany({ data: ["Synthetic A", "Synthetic B"].map((name, index) => ({
      id: "synthetic-bill-" + index, name, userId: alice, categoryId: food, amount: "31.00",
      cadence: "MONTHLY" as const, nextDueOn: due, dayOfMonth: due.getUTCDate(),
    })) });
    context.parse.mockResolvedValue(JSON.stringify({ intent: "pay_bill", target: "context", requiresConfirmation: true }));
    await deliver(message(830, "/bills"));
    await deliver(message(831, "I've already settled that bill."));
    expect(sendMessage).toHaveBeenLastCalledWith(sender, expect.stringContaining("Bil mana yang dah dibayar?"), undefined);
    expect((await telegram.getPendingAction(alice, sender))?.kind).toBe("CLARIFICATION");
    await deliver(message(832, "yang kedua"));
    expect(await telegram.getPendingAction(alice, sender)).toMatchObject({ kind: "PROPOSAL", payload: { billId: "synthetic-bill-1" } });
    expect(context.parse).toHaveBeenCalledTimes(1);
    expect(await db.prisma.transaction.count()).toBe(0);
  });

  it("does not recreate an in-flight AI proposal after the user cancels", async () => {
    await connect(); await setAiConsent(alice, true);
    context.parse.mockImplementation(async () => {
      expect((await deliver(message(841, "/cancel"))).status).toBe(200);
      return JSON.stringify({ intent: "add_transactions", transactions: [
        { sourceIndex: 1, type: "EXPENSE", categoryName: "Makanan & Minuman" },
      ], requiresConfirmation: true });
    });
    expect((await deliver(message(840, "Paid RM12 for brunch"))).status).toBe(200);
    expect(await telegram.getPendingAction(alice, sender)).toBeNull();
    expect(await db.prisma.transaction.count()).toBe(0);
  });
});

describe("atomic shared Postgres AI limits", () => {
  it("serializes concurrent per-user attempts, counts failures and releases only expired windows", async () => {
    await connect(); await setAiConsent(alice, true);
    const result = await Promise.all(Array.from({ length: 4 }, () => telegram.consumeTelegramAiAttempt(alice, sender, 2, 30)));
    expect(result.filter(Boolean)).toHaveLength(2);
    expect(await db.prisma.rateLimitEvent.count()).toBe(4); // one user + one project event per attempt
    await db.prisma.rateLimitEvent.updateMany({ data: { createdAt: new Date(Date.now() - 61_000) } });
    expect(await telegram.consumeTelegramAiAttempt(alice, sender, 2, 2)).toBe(false); // rolling day
    await db.prisma.rateLimitEvent.updateMany({ data: { createdAt: new Date(Date.now() - 86_401_000) } });
    expect(await telegram.consumeTelegramAiAttempt(alice, sender, 2, 2)).toBe(true);
  });
  it("caps the entire project across users and fails closed on exhausted day quota", async () => {
    await connect(); await connect(bob, bobSender); await setAiConsent(alice, true); await signIn(bob); await setAiConsent(bob, true);
    await telegram.consumeTelegramAiAttempt(alice, sender, 2, 30); await telegram.consumeTelegramAiAttempt(alice, sender, 2, 30);
    await telegram.consumeTelegramAiAttempt(bob, bobSender, 2, 30); await telegram.consumeTelegramAiAttempt(bob, bobSender, 2, 30);
    // Only the user event timestamps move, leaving the project window full.
    const projectKey = createHash("sha256").update("ai-project:deepseek").digest("hex");
    await db.prisma.rateLimitEvent.updateMany({ where: { key: { not: projectKey } }, data: { createdAt: new Date(Date.now() - 61_000) } });
    expect(await telegram.consumeTelegramAiAttempt(alice, sender, 2, 30)).toBe(false);
    await db.prisma.rateLimitEvent.deleteMany();
    await db.prisma.rateLimitEvent.createMany({ data: Array.from({ length: 30 }, () => ({ key: projectKey, bucket: "ai:parse", createdAt: new Date(Date.now() - 61_000) })) });
    expect(await telegram.consumeTelegramAiAttempt(alice, sender, 2, 30)).toBe(false);
  });
});

describe("owner-scoped financial queries", () => {
  beforeEach(async () => {
    await connect();
    const foreign = await db.prisma.category.findFirstOrThrow({ where: { userId: bob, transactionType: "EXPENSE" } });
    await db.prisma.transaction.createMany({ data: [
      { userId: alice, categoryId: salary, type: "INCOME", amount: "1000", occurredOn: new Date("2026-11-01Z"), description: "Synthetic income", source: "WEB" },
      { userId: alice, categoryId: food, type: "EXPENSE", amount: "12.50", occurredOn: new Date("2026-11-01Z"), description: "Synthetic food", source: "WEB" },
      { userId: alice, categoryId: transport, type: "EXPENSE", amount: "60", occurredOn: new Date("2026-11-01Z"), description: "Synthetic travel", source: "WEB" },
      { userId: alice, categoryId: food, type: "EXPENSE", amount: "7.20", occurredOn: new Date("2026-10-31Z"), description: "Synthetic October", source: "WEB" },
      { userId: bob, categoryId: foreign.id, type: "EXPENSE", amount: "9999.99", occurredOn: new Date("2026-11-01Z"), description: "Foreign record", source: "WEB" },
    ] });
    await db.prisma.budget.create({ data: { userId: alice, categoryId: food, year: 2026, month: 11, limitAmount: "100" } });
  });
  it("returns exact owner totals and Malaysian current/previous month boundaries", async () => {
    expect(await telegram.queryTelegramFinance(alice, sender, { operation: "net_for_period", period: "this_month" }, now)).toEqual({ kind: "NET", month: "2026-11", income: "1000.00", expense: "72.50", net: "927.50" });
    expect(await telegram.queryTelegramFinance(alice, sender, { operation: "net_for_period", period: "last_month" }, now)).toMatchObject({ income: "0.00", expense: "7.20", net: "-7.20", month: "2026-10" });
  });
  it("matches category names on the server and asks on an unknown/foreign category", async () => {
    expect(await telegram.queryTelegramFinance(alice, sender, { operation: "spend_by_category", period: "this_month", categoryName: "makan" }, now)).toMatchObject({ categoryName: "Makanan & Minuman", amount: "12.50" });
    expect(await telegram.queryTelegramFinance(alice, sender, { operation: "spend_by_category", period: "this_month", categoryName: "Nonexistent" }, now)).toEqual({ kind: "UNKNOWN_CATEGORY" });
  });
  it("returns ranked categories, budget remaining/percent and bounded recent rows", async () => {
    expect(await telegram.queryTelegramFinance(alice, sender, { operation: "top_categories", period: "this_month", limit: 1 }, now)).toEqual({ kind: "TOP", month: "2026-11", rows: [{ categoryName: "Pengangkutan", amount: "60.00" }] });
    expect(await telegram.queryTelegramFinance(alice, sender, { operation: "budget_status", period: "this_month", categoryName: "makan" }, now)).toEqual({ kind: "BUDGET", month: "2026-11", rows: [{ categoryName: "Makanan & Minuman", spent: "12.50", limit: "100.00", remaining: "87.50", percent: "12.50", warningAt: 80 }] });
    const recent = await telegram.queryTelegramFinance(alice, sender, { operation: "recent_transactions", limit: 2 }, now);
    expect(recent.kind).toBe("RECENT"); if (recent.kind === "RECENT") { expect(recent.rows).toHaveLength(2); expect(JSON.stringify(recent)).not.toContain("Foreign"); }
  });
  it("compares the same Malaysian calendar days and reports configured budget warnings", async () => {
    await db.prisma.transaction.createMany({ data: [
      { userId: alice, categoryId: food, type: "EXPENSE", amount: "20", occurredOn: new Date("2026-10-01Z"), description: "Synthetic previous day", source: "WEB" },
      { userId: alice, categoryId: transport, type: "EXPENSE", amount: "150", occurredOn: new Date("2026-11-02Z"), description: "Synthetic future date", source: "WEB" },
    ] });
    await db.prisma.budget.create({ data: { userId: alice, categoryId: transport, year: 2026, month: 11, limitAmount: "75", warningAt: 80 } });
    const analysis = await telegram.queryTelegramFinance(alice, sender, { operation: "analyze_for_period", period: "this_month", focus: "OVERVIEW" }, now);
    expect(analysis).toMatchObject({
      kind: "ANALYSIS", month: "2026-11", monthToDate: true, income: "1000.00", expense: "72.50", net: "927.50",
      previousMonth: "2026-10", previousExpense: "20.00", change: "52.50",
      top: { name: "Pengangkutan", amount: "60.00" },
      warnings: [{ categoryName: "Pengangkutan", limit: "75.00", spent: "60.00", remaining: "15.00" }],
    });
    expect(await telegram.queryTelegramFinance(alice, sender, { operation: "spending_trend", months: 3, period: "this_month" }, now)).toMatchObject({
      kind: "TREND", rows: [
        { month: "2026-09", amount: "0.00", partial: false },
        { month: "2026-10", amount: "27.20", partial: false },
        { month: "2026-11", amount: "72.50", partial: true },
      ],
    });
  });
  it("rejects unknown operations, extra user IDs, bad ranges and disconnected/foreign senders", async () => {
    for (const input of [{ operation: "sql", sql: "SELECT" }, { operation: "recent_transactions", limit: 11 }, { operation: "net_for_period", period: "2026-13" }, { operation: "recent_transactions", limit: 1, userId: bob }]) await expect(telegram.queryTelegramFinance(alice, sender, input)).rejects.toThrow();
    await expect(telegram.queryTelegramFinance(bob, sender, { operation: "recent_transactions", limit: 1 })).rejects.toThrow("TELEGRAM_NOT_LINKED");
    await telegram.unlinkTelegram(alice);
    await expect(telegram.queryTelegramFinance(alice, sender, { operation: "recent_transactions", limit: 1 })).rejects.toThrow("TELEGRAM_NOT_LINKED");
  });
});
