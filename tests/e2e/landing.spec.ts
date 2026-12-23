import { expect, test } from "@playwright/test";

test("Malay landing page supports keyboard navigation and working section links", async ({ page }, testInfo) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/");
  await page.locator(".hero-art").evaluate((image: HTMLImageElement) => image.decode());
  await page.screenshot({ path: testInfo.outputPath("landing.png"), fullPage: true, scale: "css" });
  await expect(page.locator("html")).toHaveAttribute("lang", "ms-MY");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Kewangan harian,");
  await expect(page.getByText("Demo portfolio", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Teroka demo", exact: false }).first()).toHaveAttribute("href", "/demo");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Langkau ke kandungan" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#kandungan$/);
  const preview = page.getByRole("group", { name: "Pilih bulan demo" });
  const net = page.locator(".net-panel .metric-amount");
  await expect(net).toHaveText("RM 3,104.50");
  await preview.getByRole("button", { name: "Jun 2026" }).press("Enter");
  await expect(net).toHaveText("RM 1,359.70");
  await expect(page.locator(".flow-income")).not.toContainText("Bulan lalu");
  const october = preview.getByRole("button", { name: "Oktober 2026" });
  await october.click();
  await expect(october).toHaveAttribute("aria-pressed", "true");
  await expect(net).toHaveText("RM 1,469.50");
  await expect(page.locator(".flow-expense")).toContainText("Bulan lalu RM 2,270.10");
  if (testInfo.project.name.startsWith("mobile")) {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.screenshot({ path: testInfo.outputPath("landing-small.png"), fullPage: true, scale: "css" });
  }
  await page.getByRole("link", { name: "Lihat cara ia berfungsi" }).click();
  await expect(page).toHaveURL(/#cara$/);
  await expect(page.getByRole("heading", { name: "Tabiat kecil. Gambaran lebih jelas." })).toBeVisible();
  const question = page.getByText("Boleh cuba tanpa akaun?", { exact: true });
  await question.press("Enter");
  await expect(page.getByText(/Demo memaparkan rekod rekaan/)).toBeVisible();
  const hasHorizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(hasHorizontalOverflow).toBe(false);
  expect(pageErrors).toEqual([]);
});

test("missing pages offer a Malay recovery path", async ({ page }) => {
  await page.goto("/halaman-tidak-wujud");
  await expect(page.getByRole("heading", { name: "Tiada di sini." })).toBeVisible();
  await page.getByRole("link", { name: "Kembali ke halaman utama", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Kewangan harian,");
});

test("anonymous visitors cannot access the dashboard or profile", async ({ page, request }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole("button", { name: "Teruskan dengan GitHub" })).toBeVisible();
  expect((await request.get("/api/profile")).status()).toBe(401);
});
