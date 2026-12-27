import { readFileSync } from "node:fs";
import { parse } from "dotenv";
import { expect, it, vi } from "vitest";
import { createTestDatabase } from "../tests/helpers/database";
import type { PrismaClient } from "../src/generated/prisma/client";
import { monthRange, shiftMonth, todayInMalaysia } from "../src/lib/finance/dates";
import { getAiConfig } from "../src/lib/config/ai";
import { aiChatSchema, readIntentSchema } from "../src/lib/ai/schemas";
import { freeChatSchema, assistantSchema, continuationSchema } from "../src/lib/ai/assistant";
import { processTelegramUpdate } from "../src/lib/telegram/processor";
import type { TelegramKeyboard } from "../src/lib/telegram/transport";

const fixture = vi.hoisted(() => ({
  db: undefined as PrismaClient | undefined, replies: [] as string[], route: "local", keyboard: undefined as TelegramKeyboard | undefined,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ getDatabase: () => fixture.db }));
vi.mock("@/lib/auth/session", () => ({}));
vi.mock("@/lib/telegram/transport", () => ({
  sendMessage: async (_: string, text: string, keyboard?: TelegramKeyboard) => { fixture.replies.push(text); fixture.keyboard = keyboard; },
  showTyping: async () => undefined, answerCallbackQuery: async () => undefined,
}));
vi.mock("@/lib/ai/provider", async importOriginal => {
  const { deepseekProvider } = await importOriginal<typeof import("../src/lib/ai/provider")>();
  return { deepseekProvider: (key: string) => {
    const provider = deepseekProvider(key);
    return { parse: async (...args: Parameters<typeof provider.parse>) => {
      const payload = JSON.stringify(args[0]);
      if (fixture.route !== "local" || /Hidden|88\.19|238\.75|8\.55|57\.62|43\.21|121\.08|\b(?:30|59|500|600|1000)\b|81234567|TNG|Maybank/i.test(payload)) {
        fixture.route = "blocked";
        throw Error("UNSAFE_TEST_PAYLOAD");
      }
      fixture.route = "unavailable";
      const raw = await provider.parse(...args);
      const schema = args[0].dialogue ? freeChatSchema : args[0].signals ? assistantSchema : aiChatSchema;
      const value = JSON.parse(raw);
      const plan = schema.safeParse(value);
      fixture.route = plan.success ? plan.data.intent : "invalid";
      if (!plan.success) {
        // Report only known schema paths and error codes, never model text.
        const parsed = (value?.intent === "continue_finance" ? continuationSchema : readIntentSchema).safeParse(value);
        const fields = new Set(["intent", "query", "type", "amount", "wallet", "categoryName", "operation", "display",
          "keyword", "metric", "period", "focus", "inherit", "tools", "tag", "project", "category", "month", "order", "view"]);
        for (const issue of parsed.error?.issues ?? []) {
          const keys = [...issue.path, ...(issue.code === "unrecognized_keys" ? issue.keys : [])];
          console.log("Plan validation", issue.code, keys.map(key => fields.has(String(key)) ? key : "other"));
        }
      }
      return raw;
    } };
  } };
});

// Only the synthetic sender below is connected. No Telegram HTTP client, real
// database, session, transcript logging, CI dispatch or provider retry.
it("replays synthetic private conversations through the real planner and a disposable ledger", async () => {
  if (process.env.CI) throw Error("Disabled in CI");
  const config = getAiConfig(parse(readFileSync(".env")));
  if (!config) throw Error("Existing DeepSeek configuration required");
  const db = await createTestDatabase();
  try {
    fixture.db = db.prisma;
    await db.prisma.systemSettings.update({ where: { id: 1 }, data: { aiMode: "ALL_USERS" } });
    for (const key of ["DATABASE_URL", "DATABASE_URL_UNPOOLED", "DIRECT_URL"]) vi.stubEnv(key, db.connectionString);
    vi.stubEnv("AI_PROVIDER", "deepseek");
    vi.stubEnv("DEEPSEEK_API_KEY", config.DEEPSEEK_API_KEY);
    vi.stubEnv("BETTER_AUTH_SECRET", "synthetic-only-auth-secret-never-used-for-sign-in");
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "123456:synthetic-telegram-token-longer-than-twenty");
    vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "synthetic-telegram-webhook-secret-longer-than32");
    vi.stubEnv("TELEGRAM_BOT_USERNAME", "DuitFlowTestBot");
    const sender = 81234567;
    const { id: userId } = await db.prisma.user.create({ data: { name: "Hidden", email: "synthetic@example.test",
      walletsEnabled: true, deepseekChatEnabled: true, deepseekAssistantEnabled: true, deepseekFreeChatEnabled: true } });
    await db.prisma.telegramConnection.create({ data: { userId, telegramUserId: String(sender) } });
    const cash = await db.prisma.financialAccount.create({ data: { userId, name: "Maybank", kind: "BANK", isDefault: true, opening: "1000" } });
    const tng = await db.prisma.financialAccount.create({ data: { userId, name: "TNG", kind: "EWALLET", opening: "500" } });
    const food = await db.prisma.category.findFirstOrThrow({ where: { userId, name: "Makanan & Minuman" } });
    const current = todayInMalaysia().slice(0, 7);
    const now = monthRange(current).start, prior = monthRange(shiftMonth(current, -1)).start;
    const row = { userId, type: "EXPENSE" as const, categoryId: food.id, description: "Hidden meal", financialAccountId: tng.id };
    await db.prisma.transaction.createMany({ data: [
      { ...row, amount: "88.19", occurredOn: now }, { ...row, amount: "57.62", occurredOn: prior },
      { ...row, amount: "43.21", occurredOn: prior, financialAccountId: cash.id },
    ] });
    await db.prisma.debt.create({ data: { userId, person: "Hidden person", note: "", amount: "59", receivable: true, openedOn: now } });
    await db.prisma.savingsGoal.create({ data: { userId, name: "Hidden goal", saved: "121.08", target: "600" } });
    const failures: string[] = [];
    let id = 100;
    async function turn(label: string, text: string, check: RegExp[], local: boolean | "required" = false) {
      fixture.replies = [];
      fixture.route = "local";
      const start = Date.now();
      await processTelegramUpdate({ update_id: ++id, message: { message_id: id, from: { id: sender, is_bot: false }, chat: { id: sender, type: "private" }, text } });
      const route = String(fixture.route);
      const valid = !["blocked", "unavailable", "invalid"].includes(route) && (local === "required" ? route === "local" : local || route !== "local") &&
        check.every(pattern => pattern.test(fixture.replies.at(-1) ?? ""));
      console.log(label, valid ? "PASS" : "FAIL", route, Date.now() - start, "ms");
      if (!valid) {
        const row = await db.prisma.telegramConnection.findUniqueOrThrow({ where: { userId } });
        const topic = row.financeTopic as { query?: { operation: string } };
        console.log("Last scope", topic?.query?.operation, "checks", check.map(pattern => pattern.test(fixture.replies.at(-1) ?? "")));
        failures.push(label);
      }
    }
    async function tap(label: string, expected: RegExp) {
      const data = fixture.keyboard?.inline_keyboard.flat().find(button => button.text === label)?.callback_data;
      if (!data?.startsWith("e")) throw Error("Missing edit control");
      fixture.replies = [];
      fixture.route = "local";
      await processTelegramUpdate({ update_id: ++id, callback_query: { id: String(id), data, from: { id: sender, is_bot: false },
        message: { message_id: id, chat: { id: sender, type: "private" } } } });
      const valid = fixture.route === "local" && expected.test(fixture.replies.at(-1) ?? "");
      console.log("Tap", label, valid ? "PASS" : "FAIL", fixture.route);
      if (!valid) failures.push(label);
    }
    const january = current.endsWith("-01");
    await turn("Year to date", "total untuk tahun ni", [january ? /88\.19/ : /189\.02/, /Bersih/, /-01-01/], "required");
    await turn("Mixed wallet and food", "weh brp aku spend utk mkn guna tng bln ni?", [/88\.19/, /TNG/]);
    await turn("Year with filters", "jmlh utk thn ni?", [january ? /88\.19/ : /145\.81/, /TNG/, /Makanan/], "required");
    await turn("Earlier month", "bln lps plak?", [/57\.62/, /TNG/], true);
    await turn("Change just wallet", "kalau pakai Maybank pulak?", [/43\.21/, /Maybank/]);
    await turn("Contributor", "yang tu mostly habis kat apa sebenarnya?", [/43\.21/, /Hidden meal/]);
    await turn("Different domain", "ada sape2 yg masih belum pulangkan duit aku?", [/59\.00/, /Hidden person/]);
    await turn("Two readings", "How are my goals doing and does anyone owe me money?", [/121\.08/, /59\.00/]);
    await turn("Concept", "Explain an emergency fund in simple English", [/emergenc|unexpected|unplanned|rainy day/i]);
    await turn("Small talk", "Planet terbesar apa? jawab satu perkataan je", [/Musytari|Jupiter/i]);
    await turn("Translation", "in English please, one word", [/Jupiter/i]);
    await turn("Simulation", "kalau beli buku RM30 guna TNG, tinggal brp eh?", [/324\.19/], true);
    expect(await db.prisma.pendingTelegramAction.count()).toBe(0);
    await turn("Masked entry", "Paid RM8.55 for brunch via TNG", [/8\.55/, /Makanan/, /TNG/]);
    await turn("Wallet correction", "eh pakai Maybank instead", [/8\.55/, /Maybank/], true);
    await tap("Edit", /Apa yang nak diubah/);
    await tap("Amaun", /amaun yang betul/);
    await turn("Price reply", "9.37", [/9\.37/, /Maybank/, /Belum disimpan/], "required");
    await turn("Budget preview", "Can you cap my dining at RM238.75 next month?", [/238\.75/, /Makanan/, /Bajet/i]);
    expect(await db.prisma.budget.count()).toBe(0);
    expect(await db.prisma.transaction.count()).toBe(3);
    expect(failures).toEqual([]);
  } finally {
    await db.close();
    vi.unstubAllEnvs();
  }
});
