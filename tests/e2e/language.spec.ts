import { changeAppearance } from "../helpers/appearance";
import { expect, test } from "@playwright/test";
import { fixtureSessionCookie } from "../helpers/session-cookie";

test("language follows public navigation and refreshes without changing the demo", async ({ page, context }, testInfo) => {
  await context.addCookies([{ name: "duitflow-language", value: "invalid", url: "http://127.0.0.1:3100" }]);
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "ms-MY");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en-MY");
  await expect(page).toHaveTitle(/From payday to month-end/);
  await expect(page.getByRole("button", { name: "August 2026" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("home-en.png"), scale: "css" });
  await page.getByRole("link", { name: "Explore demo" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Read-only demo.");
  await expect(page.locator(".net-panel .metric-amount")).toHaveText("RM 3,104.50");
  await expect(page.locator("main button, main input, main form")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Chicken rice")).toBeVisible();
  await expect(page.locator(".demo-plans")).toContainText("Emergency fund");
  await expect(page.locator(".integrated-hero")).toContainText("Safe to spend");
  await expect(page.locator(".integrated-hero")).toContainText("RM 67.16");
  await page.locator(".demo-items summary").filter({ hasText: "Fixed commitments" }).click();
  await expect(page.getByRole("table", { name: "Fixed commitments" })).toContainText("Home internet");
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Continue with GitHub" })).toBeVisible();
  await page.goto("/missing-language-page");
  await expect(page.getByRole("heading", { name: "Nothing here." })).toBeVisible();
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Bahasa Melayu" }).click();
  await expect(page.getByRole("button", { name: "Teruskan dengan GitHub" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "ms-MY");
});

test("switching languages keeps the month, amounts and user text across the workspace", async ({ page, context }, testInfo) => {
  const device = testInfo.project.name.startsWith("mobile") ? "mobile" : "desktop";
  const cookie = fixtureSessionCookie(`browser-token-language-${device}`, "synthetic-browser-test-secret-at-least-32-characters");
  const separator = cookie.indexOf("=");
  await context.addCookies([{ name: cookie.slice(0, separator), value: cookie.slice(separator + 1), url: "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax" }]);
  await page.goto("/dashboard?month=2026-08");
  await changeAppearance(page, "English");
  await expect(page).toHaveURL(/dashboard\?month=2026-08$/);
  await expect(page.getByText("August 2026", { exact: true }).last()).toBeVisible();
  await page.getByRole("button", { name: "Add transaction" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Category").selectOption({ label: "Food & Drinks" });
  await dialog.getByLabel("Amount (MYR)").fill("0");
  await dialog.getByLabel("Description").fill("Kopi contoh {0}");
  await dialog.getByRole("button", { name: "Save transaction" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Check the amount");
  await dialog.getByLabel("Amount (MYR)").fill("12.50");
  await dialog.getByRole("button", { name: "Save transaction" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".flow-expense .metric-amount")).toHaveText("RM 12.50");
  await expect(page.locator(".ledger-category").first()).toHaveText("Food & Drinks");
  await page.screenshot({ path: testInfo.outputPath("dashboard-en.png"), scale: "css" });
  await changeAppearance(page, "Bahasa Melayu");
  await expect(page.locator(".ledger-category").first()).toHaveText("Makanan & Minuman");
  await expect(page.locator(".flow-expense .metric-amount")).toHaveText("RM 12.50");
  await expect(page.getByText("Kopi contoh {0}")).toBeVisible();
  await changeAppearance(page, "English");
  for (const [path, heading] of [
    ["transactions", "Transactions"], ["categories", "Categories"], ["bills", "Bills and instalments"],
    ["budgets", "Monthly Budget"], ["budgets/limits", "Category Limits"], ["budgets/history", "Monthly History"], ["settings", "Settings"],
  ]) {
    await page.goto("/" + path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(page.locator("html")).toHaveAttribute("lang", "en-MY");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await expect(page.getByText("/language en", { exact: true })).toBeVisible();
});
