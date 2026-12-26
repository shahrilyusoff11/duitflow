import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { freeChatSchema } from "../../src/lib/ai/assistant";
import { interpretChat } from "../../src/lib/ai/chat";
import { prepareAiInput } from "../../src/lib/ai/input";
import { aiChatSchema, type HistoryQuery } from "../../src/lib/ai/schemas";
import { matchCategory } from "../../src/lib/telegram/categories";
import { resolveMention } from "../../src/lib/telegram/entities";
import { localLedger, resolveLedger } from "../../src/lib/telegram/ledger";
import { ledgerTotal, totalRequest } from "../../src/lib/telegram/history";
import { continueClarification, type TelegramCategory } from "../../src/lib/telegram/parser";

const now = new Date("2026-02-28T16:01:00Z");
const categories: TelegramCategory[] = [
  { id: "food", name: "Makanan & Minuman", transactionType: "EXPENSE" },
  { id: "travel", name: "Pengangkutan", transactionType: "EXPENSE" },
  { id: "custom", name: "Food delivery", transactionType: "EXPENSE" },
];
const wallets = ["Touch 'n Go eWallet", "Maybank", "Travel Cash", "Travel Card"].map((name, i) => ({
  name, id: "account-" + i, balance: "110.04", version: 1,
}));

describe("local entity binding", () => {
  it.each([
    ["kopi RM6.23 guna tng #Trip", "kopi RM6.23", 0],
    ["via Touch and Go nasi RM12", "nasi RM12", 0],
    ["RM4.05 parking pakai maybnak", "RM4.05 parking", 1],
    ["what is left in my Travel Cash?", "what is left ?", 2],
    ["Travel Card lunch RM22", "lunch RM22", 3],
  ] as const)("keeps the source intact around an owner label in %s", (text, body, index) => {
    const result = resolveMention(text, wallets, now);
    expect(result).toMatchObject({ body, account: wallets[index] });
    expect(result.masked).not.toMatch(/TNG|touch|mayb|travel|trip/i);
  });

  it("doesn't guess a default or combine distinct wallets or projects", () => {
    expect(resolveMention("lunch RM15 via Travel", wallets, now)).toMatchObject({ choices: ["account-2", "account-3"], error: expect.any(String) });
    for (const text of ["lunch RM15 via unknown", "berapa spend guna Unknown bulan lepas?", "lunch RM15 via TNG and Maybank", "coffee #A #B"])
      expect(resolveMention(text, wallets, now).error).toBeTruthy();
    expect(resolveMention("lunch RM15 via Maybank", [], now).error).toBeTruthy();
  });

  it("masks an incidental account name without turning ordinary chat into a balance check", () => {
    const result = resolveMention("Is the name Maybank easy to pronounce?", wallets, now);
    expect(result.account).toBeUndefined();
    expect(result.masked).not.toContain("Maybank");
  });

  it("accepts a contextual category description, and refuses an ambiguous typo", () => {
    const state = { transactions: [{ type: "EXPENSE", amount: "23.70", description: "Kiosk", occurredOn: "2026-03-01" }], field: "category", index: 0 };
    expect(continueClarification(state, "it was for dinner", categories, now)).toMatchObject({ kind: "PROPOSAL", payload: { transactions: [{ categoryId: "food", amount: "23.70" }] } });
    expect(continueClarification(state, "what was for dinner?", categories, now)).toBeNull();
    expect(matchCategory("trasnport", categories, "EXPENSE")?.id).toBe("travel");
    expect(matchCategory("travels", ["Travel", "Travelsx"].map(name => ({ name, id: name, transactionType: "EXPENSE" })), "EXPENSE")).toBeUndefined();
  });
});

describe("verified plans", () => {
  const topic: HistoryQuery = { operation: "search_records", walletId: "account-2", type: "EXPENSE", tag: "Trip", categoryName: "Pengangkutan",
    from: "2026-02-01", to: "2026-02-28", order: "LATEST" };
  const check = (text: string) => {
    const mention = resolveMention(text, wallets, now);
    return resolveLedger(localLedger(mention.body, topic, mention), mention.body, mention, categories, topic, now);
  };
  it("uses the Malaysian year boundary and preserves scoped searches on a short total", () => {
    const text = "total untuk tahun ni";
    const request = totalRequest(text, categories)!;
    const newYear = new Date("2026-12-31T16:00:01Z");
    expect(ledgerTotal(request, text, null, {}, newYear)).toMatchObject({
      query: { view: "NET", from: "2027-01-01", to: "2027-01-01" },
    });
    expect(ledgerTotal(request, text, topic, {}, newYear)).toMatchObject({
      query: { ...topic, from: "2027-01-01", to: "2027-01-01" },
    });
    for (const other of ["total debt last year", "total for someone else", "total under RM20", "total weeks this year",
      "total food and transport", "jumlah untuk tahun depan", "total expenses above 2000", "total refund 2020"]) {
      expect(totalRequest(other, categories)).toBeUndefined();
    }
  });
  it("keeps a semantic metric for a literal non-monthly range without accepting a fictitious month marker", () => {
    const text = "How much went on getting around last week?";
    const plan = { operation: "spend_by_category", categoryName: "Pengangkutan" };
    const interpret = (query: object) => interpretChat(JSON.stringify({ intent: "finance_query", query }), prepareAiInput(text)!, text, categories, now);
    const result = interpret(plan);
    if (result?.kind !== "LEDGER") throw Error("Expected a range read");
    expect(resolveLedger(result.request, text, resolveMention(text, wallets, now), categories, null, now)).toMatchObject({
      query: { from: "2026-02-16", to: "2026-02-22", type: "EXPENSE", categoryName: "Pengangkutan" },
    });
    expect(() => interpret({ ...plan, period: "[MONTH_9]" })).toThrow();
  });
  it("compares complete periods in Malaysian calendar time without losing the current scope", () => {
    expect(check("compare this month")).toMatchObject({ query: { ...topic, from: "2026-03-01", to: "2026-03-31" }, compare: { from: "2026-02-01", to: "2026-02-28" } });
    expect(check("food delivery instead")).toMatchObject({ query: { ...topic, categoryName: "Food delivery" } });
    expect(check("Maybank pula")).toMatchObject({ query: { ...topic, walletId: "account-1" } });
  });
  it.each(["spending before 2025-10", "last month vs last month", "banding semalam vs minggu ini", "food and transport", "spending above RM50"])(
    "asks for clarification on unsupported or contradictory filters in %s", text => {
      expect(check(text)).toHaveProperty("error");
    });
  it("distinguishes a missing inheritance flag from an explicit reference to the same records", () => {
    const text = "which expenses?";
    const request = (metric: string, inherit?: unknown) => interpretChat(JSON.stringify({ intent: "ledger", metric, display: "total", inherit }),
      prepareAiInput(text)!, text, categories, now);
    expect(request("expense")).toMatchObject({ kind: "LEDGER", request: { inherit: false } });
    expect(request("same")).toMatchObject({ kind: "LEDGER", request: { inherit: true } });
    expect(request("same", false)).toEqual({ kind: "CLARIFY" });
    expect(() => request("expense", "false")).toThrow();
  });

  it("rejects unbound model parameters and disallows writes in conversation mode", () => {
    expect(aiChatSchema.safeParse({ intent: "account", tools: ["debts", "debts"] }).success).toBe(false);
    expect(aiChatSchema.safeParse({ intent: "account", tools: ["goals"], userId: "other" }).success).toBe(false);
    const text = "how much on coffee?";
    const invalid = { intent: "ledger", metric: "expense", display: "total", inherit: false, keyword: "[NAME_9]" };
    expect(() => interpretChat(JSON.stringify(invalid), prepareAiInput(text)!, text, categories, now)).toThrow("UNBOUND_AI_REFERENCE");
    const plan = { intent: "prepare_budget", categoryName: "Makanan & Minuman", amount: "[AMOUNT_1]", requiresConfirmation: true };
    expect(freeChatSchema.safeParse(plan).success).toBe(false);
    for (const phrase of ["should I cap dining at RM250?", "don't set a dining budget of RM250", "cap dining at RM200 or RM300"]) {
      expect(interpretChat(JSON.stringify(plan), prepareAiInput(phrase)!, phrase, categories, now)).toBeNull();
    }
  });
  it.each(["I saved your goal.", "You have enough.", "Your wallet has money.", "Your expenses are down.", "Savings equal RM 500.", "Income is 1800.", "I paid that bill."])(
    "rejects unsupported model claims for both forms of free text (%s)", text => {
      for (const intent of ["answer", "explain"]) expect(freeChatSchema.safeParse({ intent, text }).success).toBe(false);
    });
});
