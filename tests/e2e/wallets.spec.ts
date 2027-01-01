import { changeAppearance } from "../helpers/appearance";
import { expect, test } from "@playwright/test";
import { fixtureSessionCookie } from "../helpers/session-cookie";

test("wallet settings, reviewed transfers and quick entry persist across toggles", async ({ page, context }, info) => {
  test.setTimeout(90_000);
  const device = info.project.name.startsWith("mobile") ? "mobile" : "desktop";
  const cookie = fixtureSessionCookie(`browser-token-wallets-${device}`, "synthetic-browser-test-secret-at-least-32-characters");
  const separator = cookie.indexOf("=");
  await page.goto("/wallets");
  await expect(page).toHaveURL(/sign-in/);
  await context.addCookies([{ name: cookie.slice(0, separator), value: cookie.slice(separator + 1),
    url: "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax" }]);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.name));
  const main = page.getByRole("main");
  const toggle = main.getByRole("switch", { name: "Multi-Wallet" });
  const press = (name: string) => main.getByRole("button", { name, exact: true }).click();
  const capture = async (name: string) => {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.screenshot({ path: info.outputPath(name + ".png"), animations: "disabled", scale: "css" });
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth + 1)).toBe(true);
  };
  await page.goto("/wallets");
  await expect(page).toHaveURL(/settings/);
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await capture("wallet-switch");
  await main.getByRole("link", { name: "Tambah dompet pertama" }).click();
  await expect(main.locator("#new-wallet")).toBeVisible();
  if (device === "mobile") {
    const more = page.getByRole("button", { name: "Lagi", exact: true });
    await expect(more).toHaveAttribute("aria-current", "true");
    await more.click();
    const menu = page.getByRole("dialog", { name: "Lagi" });
    await expect(menu.getByRole("link", { name: "Dompet", exact: true })).toHaveAttribute("aria-current", "page");
    await capture("more-wallet");
    await menu.getByRole("button", { name: "Tutup" }).click();
  }
  const form = main.locator("#new-wallet");
  const add = async (name: string, kind: string, amount: string) => {
    await form.getByLabel("Nama dompet").fill(name);
    await form.getByLabel("Jenis dompet").selectOption(kind);
    await form.getByLabel("Baki permulaan (MYR)").fill(amount);
    await press("Simpan dompet");
    await expect(main.getByRole("article", { name })).toBeVisible();
  };
  await add("Maybank", "BANK", "500");
  await add("TNG", "EWALLET", "30.50");
  const tng = main.getByRole("article", { name: "TNG" });
  await main.getByLabel("Amaun (MYR)", { exact: true }).fill("100");
  await press("Semak pindahan");
  await expect(main.locator(".wallet-review")).toContainText("RM 30.50 → RM 130.50");
  await press("Sahkan rekod");
  await expect(tng).toContainText("RM 130.50");
  await expect(main.locator(".wallet-total")).toContainText("RM 530.50");
  await capture("wallets");
  await tng.getByText("Urus dompet").click();
  await press("Jadikan dompet utama");
  await expect(tng).toContainText("Dompet utama");
  await page.goto("/dashboard");
  const strip = main.getByRole("region", { name: "Dompet" });
  await expect(strip).toContainText("RM 530.50");
  if (device === "mobile") {
    const summary = main.locator(".summary-grid");
    // Spending wallets come before the monthly report on the current dashboard.
    expect((await strip.boundingBox())!.y).toBeLessThan((await summary.boundingBox())!.y);
  }
  await page.getByRole("button", { name: "Tambah transaksi", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("select[name=walletId] option:checked")).toHaveText("TNG");
  await dialog.getByLabel("Amaun (MYR)").fill("12.50");
  await dialog.getByLabel("Keterangan").fill("Makan");
  await dialog.locator("select[name=categoryId]").selectOption({ label: "Makanan & Minuman" });
  await expect(dialog.getByLabel("Keterangan")).toHaveValue("Makan");
  await page.screenshot({ path: info.outputPath("entry-wallet.png"), scale: "css", animations: "disabled" });
  await dialog.getByRole("button", { name: "Simpan transaksi" }).click();
  await expect(strip).toContainText("RM 518.00");
  const total = strip.locator("summary");
  await expect(total).toContainText("RM 518.00");
  await total.click();
  await strip.getByRole("link", { name: /TNG/ }).click();
  await expect(main.getByLabel("Buang penapis TNG")).toBeVisible();
  if (device === "desktop") {
    await expect(page.locator(".profile-menu summary")).toBeInViewport({ ratio: 1 });
    await expect(main.locator("#tambah button[type=submit]")).toBeInViewport({ ratio: 1 });
  }
  await expect(main).toContainText("Makan");
  await main.locator(".ledger-row").click();
  await expect(dialog.locator(".record-summary")).toContainText("TNG");
  await dialog.getByRole("link", { name: "Ubah transaksi" }).click();
  await expect(main.locator("section.record-summary")).toContainText("TNG");
  await page.goto("/planning?tab=salary");
  await main.locator("input[name=salary]").fill("1200");
  await main.locator("input[name=label]").fill("Food");
  await main.locator("input[name=reserve]").fill("100");
  await main.locator("select[name=allocationWallet]").selectOption({ label: "Maybank" });
  const allocations = main.locator(".allocations");
  await press("+ Tambah peruntukan");
  const second = allocations.locator(".allocation-row").nth(1);
  await second.getByRole("textbox", { name: "Peruntukan" }).fill("Petrol");
  await second.getByRole("button", { name: "Buang peruntukan" }).click();
  await expect(allocations.locator(".allocation-row")).toHaveCount(1);
  if (device === "mobile") {
    const original = page.viewportSize()!;
    await page.setViewportSize({ width: 320, height: 780 });
    const allocation = allocations.locator(".allocation-row");
    const name = (await allocation.locator('input[name="label"]').boundingBox())!;
    const amount = (await allocation.locator('input[name="reserve"]').boundingBox())!;
    const wallet = (await allocation.locator('select[name="allocationWallet"]').boundingBox())!;
    expect(amount.y).toBeGreaterThan(name.y + name.height);
    expect(wallet.y).toBeGreaterThan(amount.y + amount.height);
    expect(wallet.width).toBeGreaterThan(180);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await allocations.screenshot({ path: info.outputPath("salary-allocations-320.png"), scale: "css" });
    await page.setViewportSize(original);
  }
  await press("Simpan pelan");
  await expect(main.locator(".plan-list")).toContainText("Maybank");
  await page.goto("/settings");
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await page.goto("/transactions");
  await expect(main.locator("select[name=walletId]")).toHaveCount(0);
  await main.locator(".ledger-row").click();
  await expect(dialog.locator(".record-summary")).toBeVisible();
  await expect(dialog.locator(".record-summary")).not.toContainText("TNG");
  await page.goto("/planning?tab=salary");
  await expect(main.locator("select[name=allocationWallet]")).toHaveCount(0);
  await main.locator("input[name=label]").fill("Lunch");
  await press("Simpan pelan");
  await expect(main.locator(".plan-list")).toContainText("Lunch");
  await page.goto("/wallets");
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await main.getByRole("link", { name: "Urus dompet" }).click();
  await expect(tng).toContainText("RM 118.00");
  await tng.getByText("Semak dan laraskan baki").click();
  await tng.getByLabel("Baki sebenar (MYR)").fill("120");
  await tng.getByRole("button", { name: "Semak perbezaan" }).click();
  await expect(tng).toContainText("RM 118.00 → RM 120.00");
  await press("Sahkan rekod");
  await expect(main.locator(".wallet-total")).toContainText("RM 520.00");
  if (device === "desktop") {
    await add("Tunai", "CASH", "20");
    await page.goto("/dashboard");
    await expect(strip.locator("summary")).toContainText("RM 540.00");
    await strip.locator("summary").press("Enter");
    await expect(strip.getByRole("link", { name: /Tunai/ })).toHaveAttribute("href", /walletId=/);
    await strip.getByRole("link", { name: "Urus dompet" }).click();
    await expect(main.locator(".wallet-total")).toContainText("RM 540.00");
  }
  await changeAppearance(page, "English");
  await expect(main.getByRole("heading", { name: "Wallet", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Hide amounts" }).click();
  await changeAppearance(page, "Dark mode");
  await page.setViewportSize({ width: device === "mobile" ? 320 : 1080, height: 780 });
  const expectedTotal = device === "desktop" ? "RM 540.00" : "RM 520.00";
  await expect(main).not.toContainText(expectedTotal);
  await capture("wallet-dark");
  await page.getByRole("button", { name: "Show amounts" }).click();
  await expect(main).toContainText(expectedTotal);
  await page.goto("/planning?tab=salary");
  await expect(main.locator(".plan-list")).toContainText("Lunch");
  await expect(main.locator("select[name=allocationWallet] option:checked")).toHaveText("Maybank");
  expect(errors).toEqual([]);
});
