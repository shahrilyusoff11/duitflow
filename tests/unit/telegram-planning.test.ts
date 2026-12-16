import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { manageFund, reservedSavings } from "../../src/lib/telegram/funds";
import { purchaseTurn } from "../../src/lib/telegram/purchase";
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
  it("uses complete monetary units and asks about quantities instead of pricing them", () => {
    expect(planRequest("Kalau beli 50 sen, cukup sampai gaji?")).toEqual({ kind: "purchase", amount: "0.50" });
    expect(planRequest("Bila boleh kumpul 50 sen?")).toEqual({ kind: "goal", target: "0.50" });
    expect(planRequest("Kalau beli 12 ringgit 50 sen, cukup sampai gaji?")).toEqual({ kind: "purchase", amount: "12.50" });
    expect(planRequest("Aku nak kumpul 50 sen untuk bas")).toMatchObject({ change: { goal: { name: "bas", target: "0.50" } } });
    for (const value of ["2 kasut", "RM-40", "−RM20", "RM30 atau RM40"]) {
      expect(planRequest(`Kalau beli ${value}, cukup sampai gaji?`)).toMatchObject({ kind: "help" });
    }
  });
  it("rounds up partial saving months without rounding currency through floats", () => {
    expect(savingsProjection({ monthly: "0.10", saved: "0.10" }, "2026-12-31", "0.31")).toContain("3 bulan · sekitar 2027-03");
    expect(savingsProjection({ saved: "20.00" }, "2026-12-31", "10")).toContain("sudah dicapai");
  });
  it("distinguishes future purchases and model numbers from real expenses", () => {
    expect(purchaseTurn("Aku dah beli PS5 RM300")).toBeNull();
    expect(purchaseTurn("Bro, aku nk beli iPhone 16 lah")).toEqual({ operation: "plan_purchase", item: "iPhone 16", months: 10 });
    expect(purchaseTurn("Kalau aku beli PS5 RM2.3k, cukup tak duit sampai gaji?")).toMatchObject({ item: "PS5", amount: "2300.00" });
    expect(purchaseTurn("Dalam 2.3k kot")).toBeNull();
    expect(purchaseTurn("Kalau beli 50 sen, cukup sampai gaji?")).toBeNull();
    expect(purchaseTurn("Nak beli buku 12 ringgit 50 sen")).toMatchObject({ item: "buku", amount: "12.50" });
    const state = { operation: "plan_purchase", item: "PS5", months: 10 } as const;
    expect(purchaseTurn("tak jadi", state)).toBe("cancel");
    expect(purchaseTurn("0 bulan", state)).toContain("120");
    expect(purchaseTurn("RM0", state)).toContain("positif");
    expect(purchaseTurn("ya", state)).toContain("Berapa harga");
    expect(purchaseTurn("Makan RM12", state)).toBeNull();
  });

  it("caps savings at the outstanding amount and protects duplicate and full plans", () => {
    const memory = { goal: { name: "Study", target: "100.00" }, saved: "99.99", monthly: "30.00",
      funds: Array.from({ length: 7 }, (_, n) => ({ name: `Goal ${n}`, target: "100.00", monthly: "1.00", saved: "100.00" })) };
    expect(reservedSavings(memory).total.toFixed(2)).toBe("0.01");
    const create = { kind: "fund", action: "create", name: "study", amount: "35.00" } as const;
    expect(manageFund(memory, create)).toContain("sudah wujud");
    expect(manageFund(memory, { ...create, name: "Travel" })).toContain("Had 8");
    expect(manageFund(memory, { ...create, action: "remove", name: "unknown" })).toContain("tiada");
    expect(memory.goal.target).toBe("100.00");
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
