import { expect, test } from "@playwright/test";
import { signInBrowserFixture } from "../helpers/session-cookie";

test.use({ storageState: { cookies: [], origins: [] } });

test("English first visit, salary already received, external saving and reviewed reset", async ({
  page,
  context,
}, info) => {
  await signInBrowserFixture(context, info.project.name.startsWith("mobile") ? "flow-mobile" : "flow-desktop");
  await page.goto("/settings");
  await expect(page.locator("html")).toHaveAttribute("lang", "en-MY");
  const alerts = page.locator("#dashboard [name=alerts]");
  const display = page.locator("#dashboard [name=display]");
  await expect(alerts).toHaveValue("all");
  await expect(display).toHaveValue("expanded");
  await expect(page.locator("#data select")).toHaveCount(0);
  await page.locator("#dashboard").screenshot({ path: info.outputPath("dashboard-settings.png"), scale: "css" });
  await display.selectOption("hidden");
  await alerts.selectOption("hidden");
  await page.locator("#dashboard form").getByRole("button").click();
  await expect(page.locator("#dashboard [role=status]")).toBeVisible();
  await page.goto("/dashboard");
  await expect(page.locator("#bajet")).toHaveCount(0);
  await page.goto("/settings");
  await expect(alerts).toHaveValue("hidden");
  await expect(display).toHaveValue("hidden");
  const toggle = page.getByRole("switch", { name: "Multi-Wallet" });
  await toggle.click();
  await expect(toggle).toBeChecked();
  await page.goto("/wallets");
  const bank = page.locator("#new-wallet");
  await bank.locator("[name=name]").fill("RHB");
  await bank.locator("[name=kind]").selectOption("BANK");
  await bank.locator("[name=opening]").fill("3000");
  await bank.locator("button[type=submit]").click();
  await expect(page.locator(".wallet-total")).toContainText("3,000.00");
  await page.goto("/transactions");
  const mobile = info.project.name.startsWith("mobile");
  const entry = mobile ? page.getByRole("dialog", { name: "Add transaction" }) : page.locator("#tambah");
  if (mobile) {
    await page.getByRole("button", { name: "Add transaction", exact: true }).click();
    await entry.locator("label:has([name=type][value=INCOME])").click();
  } else await entry.locator("select[name=type]").selectOption("INCOME");
  await entry.locator("select[name=categoryId]").selectOption({ index: 1 });
  await entry.locator("[name=amount]").fill("3000");
  await entry.locator("[name=description]").fill("Salary");
  await expect(entry.locator(".wallet-impact")).toContainText("6,000.00");
  await entry.getByRole("checkbox", { name: "Already included in opening balance" }).check();
  await expect(entry.locator(".wallet-impact")).toContainText("3,000.00 → RM 3,000.00");
  await entry.locator("button[type=submit]").click();
  await expect(page.locator(".ledger-row")).toHaveCount(1);
  await page.goto("/planning?tab=goals");
  const external = page.locator("#external");
  await external.locator("summary").click();
  await external.locator("[name=label]").fill("ASB");
  await external.locator("[name=amount]").fill("500");
  await external.locator("[name=savingFrom]").selectOption({ label: "RHB" });
  await expect(external.locator("[name=savingTo]")).toHaveValue("external");
  await external.getByRole("button", { name: "Record savings" }).click();
  await expect(page.locator("#contributions")).toBeVisible();
  await page.goto("/dashboard");
  await expect(page.locator(".overview-wallets")).toContainText("RM 2,500.00");
  await expect(page.locator(".df-compact")).toContainText("RM 500.00");
  await expect(page.locator("main")).not.toContainText("ASB");
  await expect(page.getByRole("status").filter({ hasText: "Loading your records…" })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("wallet-summary.png"), scale: "css", animations: "disabled" });
  await page.goto("/settings");
  await expect(alerts).toHaveValue("hidden");
  await page.locator("#data summary").click();
  await page.getByRole("button", { name: "Reset my data" }).click();
  const confirmation = page.locator("#data [name=confirmation]");
  await confirmation.fill("DELETE");
  expect(await confirmation.evaluate((el) => (el as HTMLInputElement).checkValidity())).toBe(false);
  await confirmation.fill("RESET");
  await page.getByRole("button", { name: "Confirm data reset" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in/);
});

test("variable statement and two individually confirmed bills in one list", async ({ page, context }, info) => {
  await signInBrowserFixture(context, info.project.name.startsWith("mobile") ? "series-mobile" : "series-desktop");
  await page.goto("/bills");
  const form = page.locator("#tambah-bil");
  const bills = page.locator(".bill-record");
  for (const name of ["Internet", "PayLater"]) {
    await form.locator("[name=name]").fill(name);
    await form.locator("[name=priceType]").selectOption(name === "Internet" ? "fixed" : "variable");
    await form.locator("[name=amount]").fill("120");
    await form.locator("[name=categoryId]").selectOption({ index: 1 });
    await form.locator("button[type=submit]").click();
    await expect(bills.filter({ has: page.locator(".bill-record-heading", { hasText: name }) })).toBeVisible();
  }
  const payLater = bills.filter({ has: page.locator(".bill-record-heading", { hasText: "PayLater" }) });
  await payLater.locator("summary").first().click();
  const price = payLater.locator('form:has(input[value="set"])');
  await price.locator("[name=amount]").fill("93");
  await price.locator("button[type=submit]").click();
  await expect(payLater.locator(".bill-record-heading")).toContainText("93.00");
  await payLater.locator("[data-review-bill]").click();
  const dialog = page.locator("dialog.df-review");
  await expect(dialog.locator("[name=amount]")).toHaveValue("93.00");
  await dialog.locator("button[type=submit]").click();
  await dialog.getByRole("button", { name: "Review next bill" }).click();
  await expect(dialog.locator("h2")).toHaveText("Internet");
  await expect(dialog.locator("[name=amount]")).toHaveValue("120.00");
  await dialog.locator("button[type=submit]").click();
  await expect(dialog.getByRole("status")).toBeVisible();
  await expect(page).toHaveURL(/\/bills$/);
  await page.keyboard.press("Escape");
  await page.goto("/transactions");
  await expect(page.locator(".ledger-row")).toHaveCount(2);
});

test("account deletion requires an exact confirmation and ends other open tabs", async ({ page, context }, info) => {
  await signInBrowserFixture(context, info.project.name.startsWith("mobile") ? "leave-mobile" : "leave-desktop");
  const other = await context.newPage();
  await other.goto("/dashboard");
  await expect(other.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await page.goto("/settings");
  const controls = page.locator("#data");
  await controls.locator("summary").click();
  await controls.getByRole("button", { name: "Delete my account" }).click();
  const confirmation = controls.locator("input[name=confirmation]");
  await confirmation.fill("RESET");
  const remove = controls.getByRole("button", { name: "Confirm account deletion" });
  await remove.click();
  await expect(page).toHaveURL(/\/settings$/);
  await confirmation.fill("DELETE");
  await remove.click();
  await expect(page).toHaveURL("/");
  await expect(other).toHaveURL(/\/sign-in/);
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/sign-in/);
});
