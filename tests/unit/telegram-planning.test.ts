import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { planRequest } from "../../src/lib/telegram/planning";
import { payWindow, savingsProjection } from "../../src/lib/telegram/forecast";
import { reviseDraft } from "../../src/lib/telegram/draft";

describe("planning boundaries", () => {
  it.each([
    ["2028-02-28", 31, "2028-01-31", "2028-02-29", 1],
    ["2028-02-29", 31, "2028-02-29", "2028-03-31", 31],
    ["2026-12-31", 1, "2026-12-01", "2027-01-01", 1],
    ["2026-01-01", 25, "2025-12-25", "2026-01-25", 24],
  ] as const)("uses the day before the next payday as the last spending day on %s", (date, payday, from, to, days) => {
    const result = payWindow(date, payday);
    expect(result.start.toISOString().slice(0, 10)).toBe(from);
    expect(result.end.toISOString().slice(0, 10)).toBe(to);
    expect(result.days).toBe(days);
  });
  it("keeps salary entries separate from planning preferences", () => {
    expect(planRequest("Gaji RM2500")).toBeNull();
    expect(planRequest("Gaji 20")).toBeNull();
    expect(planRequest("Gaji 25hb")).toMatchObject({ change: { payday: 25 } });
    expect(planRequest("Gaji masuk setiap 32 hari bulan")).toMatchObject({ kind: "help" });
    expect(planRequest("Keutamaan saya bil")).toMatchObject({ change: { priority: "bil" } });
    expect(planRequest("Gaya bahasa santai")).toMatchObject({ change: { style: "santai" } });
    expect(planRequest("Aku nak kumpul RM1000 untuk OTP")).toMatchObject({ kind: "help" });
    expect(planRequest("Kalau beli RM20 atau RM30, cukup sampai gaji?")).toMatchObject({ kind: "help" });
  });
  it("rounds up partial saving months without rounding currency through floats", () => {
    expect(savingsProjection({ monthly: "0.10", saved: "0.10" }, "2026-12-31", "0.31")).toContain("3 bulan · sekitar 2027-03");
    expect(savingsProjection({ saved: "20.00" }, "2026-12-31", "10")).toContain("sudah dicapai");
  });
  it("does not mutate the caller's draft or guess a target", () => {
    const input = { transactions: [{ type: "EXPENSE", categoryId: "food", description: "Synthetic", amount: "9.00", occurredOn: "2026-12-13" }] };
    expect(reviseDraft("Eh silap RM0", input, [], new Date())).toHaveProperty("error");
    expect(reviseDraft("Edit 3 RM25", input, [], new Date())).toHaveProperty("error");
    expect(reviseDraft("Edit tarikh 2026-02-29", input, [], new Date())).toHaveProperty("error");
    expect(reviseDraft("Edit RM25", input, [], new Date())).toMatchObject({ payload: { transactions: [{ amount: "25.00" }] } });
    expect(input.transactions[0].amount).toBe("9.00");
  });
});
