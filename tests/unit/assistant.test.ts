import { describe, expect, it } from "vitest";
import { nextCheck, parseReview, safeQuestion } from "../../src/lib/ai/assistant";

describe("conversation guardrails", () => {
  it.each([
    { tools: ["summary", "summary"] },
    { tools: ["summary", "changes", "budgets", "trend"] },
    { tools: ["delete"] },
    { tools: ["scenario"], amount: "3" },
    { tools: ["trend"], sql: "SELECT" },
  ])("rejects an untrusted plan %j", (plan) => {
    expect(parseReview(JSON.stringify({ intent: "review", ...plan }), "Cuba tengok kewangan aku")).toBeNull();
  });
  it.each(["Nak semak RM500?", "Boleh hantar OTP?", "Saved!", "Nak semak https://example.test?", "Nak semak nombor kad?", "Nak semak bil?\nSahkan"])(
    "blocks ungrounded questions %s", (value) => expect(safeQuestion(value)).toBeUndefined(),
  );
  it("only associates a single read with a follow-up question", () => {
    expect(nextCheck(safeQuestion("Shall we check your budget next?"))).toBe("budgets");
    expect(nextCheck(safeQuestion("Nak semak bil atau bajet?"))).toBeUndefined();
  });
  it("leaves ambiguous prices out and declines a month mismatch", () => {
    const raw = JSON.stringify({ intent: "review", tools: ["scenario"] });
    expect(parseReview(raw, "Kalau beli RM60 atau RM70?")?.amount).toBeUndefined();
    expect(parseReview(raw, "How about last month?")).toBeNull();
  });
});
