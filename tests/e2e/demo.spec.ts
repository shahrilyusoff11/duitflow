import { expect, test } from "@playwright/test";

test("public demo shows exact synthetic totals and remains read-only", async ({ page }, testInfo) => {
  const errors: string[] = [];
  const mutations: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (event) => {
    if (event.method() !== "GET" && event.method() !== "HEAD") mutations.push(event.url());
  });

  await page.goto("/demo");
  await expect(page).toHaveTitle("Demo baca sahaja — DuitFlow");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Demo baca sahaja.");
  await expect(page.getByText("Semua angka dan catatan di sini ialah data rekaan", { exact: false })).toBeVisible();
  const summary = page.locator("#ringkasan .summary-grid");
  await expect(summary.locator(".net-panel .metric-amount")).toHaveText("RM 3,104.50");
  await expect(summary.locator(".flow-income .metric-amount")).toHaveText("RM 3,740.00");
  await expect(summary.locator(".flow-expense .metric-amount")).toHaveText("RM 635.50");
  await expect(summary.locator(".flow-expense .flow-label p")).toHaveText("Bulan lalu RM 2,030.50");
  await expect(page.locator("#transaksi .record-list > li")).toHaveCount(8);
  await expect(page.locator(".category-ring")).toContainText("RM 635.50");
  await expect(page.locator(".breakdown li").first()).toContainText("69.3%");
  await expect(page.locator(".record-amount").first()).toContainText("−RM 12.50");
  await expect(page.getByRole("progressbar", { name: "Penggunaan bajet Makanan" })).toHaveAttribute("value", "88.1");
  await expect(page.locator("#bajet")).toContainText("−RM 20.00");
  await expect(page.locator(".integrated-hero")).toContainText("RM 67.16");
  await expect(page.locator(".integrated-hero strong")).toHaveText("RM 1,074.60");
  await expect(page.locator(".demo-wallets dd")).toHaveCount(3);
  await expect(page.getByRole("progressbar", { name: "Dana kecemasan" })).toHaveAttribute("value", "75");
  await expect(page.locator(".overview-debts")).toContainText("RM 25.00");
  await expect(page.locator("form, input, select, textarea, button:not(.theme-toggle, .language-toggle)")).toHaveCount(0);
  await expect(page.locator("header button.theme-toggle")).toHaveCount(1);
  await expect(page.locator("header button.language-toggle")).toHaveCount(1);
  await expect(page.locator("main button")).toHaveCount(0);
  await expect(page.locator('a[href^="/transactions"], a[href^="/settings"], a[href^="https://t.me"]')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("demo.png"), fullPage: true, scale: "css" });

  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Langkau ke kandungan" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
  const chartValues = page.locator(".chart-data");
  await chartValues.locator("summary").press("Enter");
  await expect(chartValues.getByRole("row").last()).toContainText("RM 3,740.00");
  await chartValues.locator("summary").press("Enter");
  await page.getByRole("link", { name: "Pelan", exact: true }).click();
  await expect(page).toHaveURL(/\/demo#perancangan$/);
  await page.getByText("Contoh pecah bil", { exact: true }).press("Enter");
  await expect(page.getByText(/Anda bayar RM37.50/)).toBeVisible();
  await page.getByText("Bagaimana anggaran ini dikira?").click();
  await expect(page.locator("#ringkasan .demo-note dl")).toContainText("RM 1,074.60");
  await expect(page.locator("#ringkasan .demo-note")).toContainText("16 hari");
  await page.locator(".demo-items summary").first().press("Enter");
  const fixed = page.getByRole("table", { name: "Komitmen tetap" });
  await expect(fixed.getByRole("row").filter({ hasText: "Internet rumah" })).toContainText("RM 89.90");
  await expect(fixed.getByRole("row").filter({ hasText: "Bil utiliti" })).toContainText("Sudah dibayar");
  await page.locator(".demo-items summary").nth(1).click();
  await expect(page.getByRole("table", { name: "Bajet fleksibel" })).toContainText("RM 440.50");
  await page.locator(".demo-items summary").last().click();
  await expect(page.getByRole("table", { name: "Simpanan" })).toContainText("RM 300.00");
  await page.getByText(/Simpan lebihan · Oktober/).click();
  await expect(page.locator("#perancangan .demo-note dl")).toContainText("RM 969.50");
  await page.locator("#analisis summary").filter({ hasText: "#Melaka" }).click();
  await expect(page.locator("#analisis details[open] dl")).toContainText("RM 83.00");
  if (testInfo.project.name.startsWith("mobile")) {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await expect(page.locator(".breakdown-compact")).toBeVisible();
    await expect(fixed).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("demo-small.png"), fullPage: true, scale: "css" });
    expect(await page.locator(".record-amount strong").evaluateAll(rows => rows.every(el =>
      el.getBoundingClientRect().height <= Number(getComputedStyle(el).lineHeight.replace("px", ""))))).toBe(true);
  }
  await page.getByRole("link", { name: "Bajet contoh", exact: true }).click();
  await expect(page).toHaveURL(/\/demo#bajet$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  expect(mutations).toEqual([]);
  expect(errors).toEqual([]);

  // Viewing the public snapshot must never create an authenticated session.
  expect((await page.request.get("/api/profile")).status()).toBe(401);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);
});
