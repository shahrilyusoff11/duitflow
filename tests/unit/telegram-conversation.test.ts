import { describe, expect, it, vi } from "vitest";
import { defaultCategories } from "@/lib/finance/default-categories";
import { prepareDialogue } from "@/lib/ai/dialogue";
import { localReview } from "@/lib/ai/assistant";
import { prepareAiInput } from "@/lib/ai/input";
import { parseFinanceFollowup, parseFinanceQuestion } from "@/lib/ai/question";
import { parseBillIntent } from "@/lib/telegram/bills";
import { conversationalReply } from "@/lib/telegram/conversation";
import { reviseDraft } from "@/lib/telegram/draft";
import { parseBudgetChange } from "@/lib/telegram/finance-tools";
import { historyFollowup, parseHistory } from "@/lib/telegram/history";
import { parseTelegramText, continueClarification } from "@/lib/telegram/parser";
import { categoryFollowup, normalizeQuestion } from "@/lib/telegram/questions";
import { withBotLanguage } from "@/lib/i18n/bot";

vi.mock("server-only", () => ({}));
const now = new Date("2026-12-31T16:15:00Z");
const categories = defaultCategories.map((item) => ({ ...item, id: item.transactionType + item.name }));
const food = "Makanan & Minuman";
const transport = "Pengangkutan";
const entry = (text: string) => parseTelegramText(text, categories, now);
const read = (text: string) => normalizeQuestion(text, now);
const monthly = (text: string) => parseFinanceQuestion(read(text), categories);
const history = (text: string) => parseHistory(read(text), categories, now);

describe("everyday Malay and English entries", () => {
  it.each([
    ["smlm mkn kat mamak 8.50", "EXPENSE", food, "8.50", "2026-12-31"],
    ["2 days ago beli 2 bungkus nasi RM11", "EXPENSE", food, "11.00", "2026-12-30"],
    ["MRT 4rm", "EXPENSE", transport, "4.00", "2027-01-01"],
    ["Kopi 50sen", "EXPENSE", food, "0.50", "2027-01-01"],
    ["Ytd I spent MYR 6.40 on GrabFood", "EXPENSE", food, "6.40", "2026-12-31"],
    ["dpt gaji RM2.55k", "INCOME", "Gaji", "2550.00", "2027-01-01"],
    ["duit masuk RM100", "INCOME", "Lain-lain", "100.00", "2027-01-01"],
    ["dpt RM2k", "INCOME", "Lain-lain", "2000.00", "2027-01-01"],
    ["I earned RM12 for freelance work", "INCOME", "Pendapatan Sampingan", "12.00", "2027-01-01"],
    ["Got paid RM150", "INCOME", "Lain-lain", "150.00", "2027-01-01"],
    ["29/2/2024 farmasi RM12.25", "EXPENSE", "Kesihatan", "12.25", "2024-02-29"],
    ["brg dapur RM45", "EXPENSE", "Keperluan Rumah", "45.00", "2027-01-01"],
    ["Spotify RM15.90", "EXPENSE", "Hiburan", "15.90", "2027-01-01"],
    ["isi minyak RON95 RM50", "EXPENSE", transport, "50.00", "2027-01-01"],
  ])("understands %s", (text, type, category, amount, occurredOn) => {
    expect(entry(text)).toMatchObject({ kind: "PROPOSAL", payload: { transactions: [{ type, categoryId: type + category, amount, occurredOn }] } });
  });

  it("keeps typed descriptions and separates prices from quantities", () => {
    expect(entry("kopi RM5,roti RM2")).toMatchObject({ kind: "PROPOSAL", payload: { transactions: [{ amount: "5.00" }, { amount: "2.00" }] } });
    expect(entry("Smlm beli 2 bungkus nasi RM10 pastu LRT 3.20 & parking RM2")).toMatchObject({
      kind: "PROPOSAL", payload: { transactions: [
        { description: "2 bungkus nasi", amount: "10.00", occurredOn: "2026-12-31" },
        { description: "LRT", amount: "3.20", occurredOn: "2026-12-31" },
        { description: "parking", amount: "2.00", occurredOn: "2026-12-31" },
      ] },
    });
  });

  it.each(["2 bungkus nasi", "nasi 2 orang", "nasi 2 bungkus RM3 RM4", "mkn 2 orang 8", "mkn −MYR 10", "mkn -50sen",
    "makan 29/2/2025 RM10", "nk mkn RM20", "blm byr RM40 tol", "x beli kopi RM9", "berapa belanja RM20", "should I buy coffee RM5",
    "can you explain coffee RM6", "what is coffee 5", "do I have enough for lunch RM40?", "bajet makan RM50",
  ])("does not propose a new entry for %s", (text) => expect(entry(text).kind).not.toBe("PROPOSAL"));

  it.each(["MYR 19.80", "18rm", "50sen", "RM2.45k"])("masks %s in both provider modes", (value) => {
    expect(prepareDialogue("Hello " + value, [])).toBe("Hello [AMOUNT]");
    expect(prepareAiInput("Paid " + value, [])?.message).toBe("Paid [AMOUNT_1]");
  });

  it("retains the unknown item's details through short answers and type checks", () => {
    const first = entry("smlm beli Novel");
    if (first.kind !== "CLARIFICATION") throw Error();
    const amount = continueClarification(first.payload, "It was 15rm only", categories, now);
    if (amount?.kind !== "CLARIFICATION") throw Error();
    expect(continueClarification(amount.payload, "salary", categories, now)).toBeNull();
    expect(continueClarification(amount.payload, "under entertainment", categories, now)).toMatchObject({
      kind: "PROPOSAL", payload: { transactions: [{ description: "Novel", amount: "15.00", categoryId: "EXPENSEHiburan", occurredOn: "2026-12-31" }] },
    });
  });
});

describe("specific finance questions", () => {
  it.each([
    ["brp sy dh spend bln ni", { operation: "total_for_period", period: "this_month", type: "EXPENSE" }],
    ["jumlah duit masuk bln lps", { operation: "total_for_period", period: "last_month", type: "INCOME" }],
    ["bajet mkn tinggal brp lagi", { operation: "budget_status", categoryName: food }],
    ["how much of my grocery budget is left", { operation: "budget_status", categoryName: "Keperluan Rumah" }],
    ["duit aku tinggal berapa", { operation: "net_for_period" }],
    ["how much money do I have left this month", { operation: "net_for_period" }],
    ["mkn brp bln lps", { operation: "spend_by_category", categoryName: food, period: "last_month" }],
    ["how much on food last month", { operation: "spend_by_category", categoryName: food, period: "last_month" }],
    ["spending on transport December 2026", { operation: "spend_by_category", categoryName: transport, period: "2026-12" }],
    ["berapa aku spend barang dapur bulan Januari", { operation: "spend_by_category", categoryName: "Keperluan Rumah", period: "2027-01" }],
    ["where did my money go last month", { operation: "top_categories", period: "last_month" }],
    ["duit aku bocor kat mana bln ni?", { operation: "top_categories", period: "this_month" }],
    ["kategori apa paling banyak aku spend?", { operation: "top_categories", period: "this_month" }],
    ["Bajet makan bulan depan", { operation: "budget_status", categoryName: food, period: "2027-02" }],
    ["ringkasan kewangan bln ni", { operation: "report_for_period", view: "FULL" }],
  ])("answers %s", (text, expected) => {
    expect(monthly(text)).toMatchObject(expected);
    expect(history(text)).toBeNull();
  });

  it.each([
    ["smlm aku spend brp kt Grab", "2026-12-31", "2026-12-31", { keyword: "Grab", type: "EXPENSE" }],
    ["expenses today", "2027-01-01", "2027-01-01", { type: "EXPENSE" }],
    ["berapa belanja utk mkn minggu ni", "2026-12-28", "2027-01-01", { categoryName: food }],
    ["total groceries expenses last week", "2026-12-21", "2026-12-27", { categoryName: "Keperluan Rumah" }],
    ["how much did I spend 2 days ago", "2026-12-30", "2026-12-30", { type: "EXPENSE" }],
    ["duit keluar minggu lepas brp", "2026-12-21", "2026-12-27", { type: "EXPENSE" }],
    ["baki smlm", "2026-12-31", "2026-12-31", { view: "NET" }],
    ["brp gaji bln lepas", "2026-12-01", "2026-12-31", { categoryName: "Gaji", type: "INCOME" }],
    ["cari kopi 1/12/2026 hingga 21/12/2026", "2026-12-01", "2026-12-21", { keyword: "kopi" }],
  ])("uses the correct history window for %s", (text, from, to, details) => {
    expect(history(text)).toMatchObject({ query: { from, to, ...details } });
  });

  it("keeps combined requests read-only and specific to the period", () => {
    expect(localReview("semak bajet dan bil bulan ni")).toEqual({ tools: ["budgets", "commitments"] });
    expect(localReview("show my spending, budgets and bills")).toEqual({ tools: ["summary", "budgets", "commitments"] });
    expect(localReview("bajet makan dan bil bulan lepas")).toBeNull();
    expect(localReview("bayar bil dan bajet RM40")).toBeNull();
  });

  it.each(["Kalau untuk bulan yang lepas pulak?", "Macam mana kalau bln sebelum ni?", "What about for the previous month?"])(
    "recognises a change of month across the new year in %s", (text) => {
      expect(parseFinanceFollowup(read(text))).toEqual({ kind: "PERIOD", period: "last_month" });
      expect(historyFollowup(read(text), now)).toMatchObject({ range: { from: "2026-12-01", to: "2026-12-31" } });
    },
  );

  it("keeps common Malay words visible without exposing a month or a name", () => {
    expect(prepareAiInput("Kalau untuk bulan yang lepas pulak?")?.message).toBe("Kalau untuk [MONTH_1] pulak?");
    expect(prepareAiInput("Kalau untuk Valhalla 2026-12?")?.message).toBe("Kalau untuk [NAME_1] [MONTH_2]?");
    expect(parseFinanceFollowup(read("Kalau untuk makan bln lps?"))).toBeNull();
  });

  it("distinguishes a contextual question, a new entry and a custom category", () => {
    expect(categoryFollowup(read("transport pulak?"), categories)).toBe(transport);
    expect(categoryFollowup(read("food RM15"), categories)).toBeNull();
    expect(categoryFollowup(read("what about food?"), [...categories, { id: "abc", name: "Food", transactionType: "EXPENSE" }])).toBe("Food");
    expect(history("cari kopi 31/2/2026")).toHaveProperty("error");
    expect(monthly("berapa aku spend makan dan transport bulan ni")).toBeNull();
  });
});

describe("budgets, bills and draft corrections", () => {
  it.each(["set my food budget to RM400 next month", "budget RM400 for food next month", "bajet makan RM400 bulan depan"])("allows %s", (text) => {
    expect(parseBudgetChange(text, categories, now)).toMatchObject({ amount: "400.00", month: "2027-02", category: { name: food } });
  });
  it("keeps budget reads separate from updates", () => {
    expect(parseBudgetChange("Bajet makan 2027-01", categories, now)).toBeNull();
    expect(parseBudgetChange("bajet makan RM50 RM100", categories, now)).toHaveProperty("error");
  });
  it.each([
    ["What bills are due?", { kind: "LIST" }],
    ["Bil apa yg blm byr?", { kind: "LIST" }],
    ["When’s my next bill due?", { kind: "NEXT" }],
    ["When is my Internet bill due?", { kind: "LOOKUP", name: "Internet" }],
    ["bil Internet due bila", { kind: "LOOKUP", name: "Internet" }],
    ["I paid my Internet bill RM80 yesterday", { kind: "PAY", name: "Internet", payment: { occurredOn: "2026-12-31", amount: "80.00" } }],
    ["dh byr bil Internet smlm", { kind: "PAY", name: "Internet", payment: { occurredOn: "2026-12-31" } }],
    ["bill Internet MYR90 every month due 15/1/2027", { kind: "DRAFT", bill: { name: "Internet", amount: "90.00", nextDueOn: "2027-01-15", cadence: "MONTHLY" } }],
  ])("understands %s", (text, expected) => expect(parseBillIntent(text, now)).toMatchObject(expected));
  it.each(["I paid my Internet bill tomorrow", "dh byr bil Internet ke?", "I haven't paid my Internet bill", "dah bayar bil Internet esok"])("doesn't mark %s as paid", (text) =>
    expect(parseBillIntent(text, now)?.kind).not.toBe("PAY"));
  const row = { type: "EXPENSE", amount: "10.00", description: "Synthetic", categoryId: "a", occurredOn: "2026-12-31" };
  it.each(["bukan RM10, RM12", "actually it was RM12", "eh tukar jadi RM12", "sebenarnya 12 ringgit"])("revises the correct price for %s", (text) =>
    expect(reviseDraft(text, { transactions: [row] }, categories, now)).toMatchObject({ payload: { transactions: [{ amount: "12.00" }] } }));
  it("checks the old price and requires a position on a multi-row preview", () => {
    expect(reviseDraft("bukan RM15, RM12", { transactions: [row] }, categories, now)).toHaveProperty("error");
    const draft = { transactions: [row, row] };
    expect(reviseDraft("actually RM7", draft, categories, now)).toHaveProperty("error");
    expect(reviseDraft("yang kedua tukar jadi RM7", draft, categories, now)).toMatchObject({ payload: { transactions: [{ amount: "10.00" }, { amount: "7.00" }] } });
    expect(row.amount).toBe("10.00");
  });
  it("answers common questions locally in both languages without intercepting purchases", () => {
    expect(conversationalReply("apa khabar?")).toContain("Khabar baik");
    expect(conversationalReply("mcm mana nk catat belanja")).toContain("Sahkan");
    expect(withBotLanguage("en", () => conversationalReply("What is a budget?"))).toContain("monthly spending limit");
    expect(conversationalReply("hey bro beli kopi RM5")).toBeNull();
  });
});
