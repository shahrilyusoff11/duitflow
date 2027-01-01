import { describe, expect, it, vi } from "vitest";
import { getDemoSnapshot } from "@/lib/demo/snapshot";
import { Decimal } from "@/lib/finance/money";

vi.mock("server-only", () => ({}));

describe.each(["ms", "en"] as const)("public sample in %s", language => {
  it("reconciles the integrated plan, including the separate category alert", () => {
    const { plan, expense, budgets, net } = getDemoSnapshot(language);
    expect(plan).toMatchObject({
      days: 16, salary: "3500.00", income: "3740.00", allocated: "2425.40",
      paid: "120.00", unpaid: "1155.40", saved: "300.00", flexibleSpent: "515.50",
      safe: "1074.60", everyday: "184.50", daily: "11.53", outside: "0.00", over: "0.00",
    });
    expect(plan.ledger).toBe(expense);
    expect(new Decimal(net).minus(plan.saved).toFixed(2)).toBe(plan.recordedBalance);
    expect(budgets[2].remaining).toBe("-20.00");
    expect(new Decimal(plan.daily).times(plan.days).lte(plan.everyday)).toBe(true);
  });

  it("keeps the October example separate from November records", () => {
    const { closing, trend, plan } = getDemoSnapshot(language);
    const october = trend.find(row => row.month === "2026-10")!;
    expect(closing.surplus).toBe(new Decimal(october.income).minus(october.expense).toFixed(2));
    expect(new Decimal(closing.remaining).plus(closing.saved).toFixed(2)).toBe(closing.surplus);
    expect(plan.surplusSaved).toBe("0.00");
    expect(plan.carry).toBe("0.00");
  });
});
