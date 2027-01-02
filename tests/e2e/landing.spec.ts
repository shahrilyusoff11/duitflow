import { expect, test, type Page } from "@playwright/test";

async function waitForArtwork(page: Page) {
  await page.locator(".hero-art").evaluate(async (image: HTMLImageElement) => {
    await image.decode();
    await document.fonts.ready;
    // Decoding can resolve before the first painted frame on mobile.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

test("appearance follows the device until an explicit choice and respects reduced motion", async ({ page }, testInfo) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/");
  const light = page.getByRole("button", { name: "Mod terang" });
  const dark = page.getByRole("button", { name: "Mod gelap" });
  const paper = () => page.locator("body").evaluate(el => getComputedStyle(el).backgroundColor);
  await expect(light).toBeVisible();
  const night = await paper();
  await waitForArtwork(page);
  await page.screenshot({ path: testInfo.outputPath("landing-dark.png"), scale: "css" });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await expect(dark).toBeVisible();
  expect(await paper()).not.toBe(night);
  await dark.press("Enter");
  await expect(light).toBeVisible();
  await page.getByRole("button", { name: "Jun 2026" }).click();
  await expect(page.locator(".month-change")).toHaveCSS("animation-name", "none");
  await expect(page.locator(".net-panel .metric-amount")).toHaveText("RM 1,359.70");
  await page.reload();
  await expect(light).toBeVisible();
  expect(await paper()).toBe(night);
  await page.goto("/demo");
  expect(await paper()).toBe(night);
  await light.click();
  await page.goto("/sign-in");
  await expect(dark).toBeVisible();
  expect(await paper()).not.toBe(night);
});

test("theme choice still works when site storage is blocked", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new DOMException("Blocked", "SecurityError"); } });
  });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await page.getByRole("button", { name: "Mod gelap" }).click();
  await expect(page.getByRole("button", { name: "Mod terang" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("Malay landing page supports keyboard navigation and working section links", async ({ page }, testInfo) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/");
  await waitForArtwork(page);
  await page.screenshot({ path: testInfo.outputPath("landing.png"), fullPage: true, scale: "css", animations: "disabled" });
  await expect(page.locator("html")).toHaveAttribute("lang", "ms-MY");
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName("Dari hari gaji hingga hujung bulan.");
  await expect(page.getByText("Data rekaan", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Teroka demo", exact: false }).first()).toHaveAttribute("href", "/demo");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Langkau ke kandungan" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#kandungan$/);
  const preview = page.getByRole("group", { name: "Pilih bulan demo" });
  const net = page.locator(".net-panel .metric-amount");
  const safe = page.locator(".preview-safe");
  await expect(safe).toHaveAttribute("href", "/demo#ringkasan");
  await expect(safe.locator("dd").first()).toHaveText("RM 4,074.50");
  await expect(safe).toContainText("RM 184.50");
  await expect(safe).toContainText("RM 11.53");
  await expect(net).toHaveText("RM 3,104.50");
  await preview.getByRole("button", { name: "Jun 2026" }).press("Enter");
  await expect(safe).toHaveCount(0);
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
  await expect(page.getByRole("link", { name: "Mula sekarang" })).toHaveAttribute("href", "/sign-in");
  if (!testInfo.project.name.startsWith("mobile")) {
    await page.getByRole("link", { name: "Cara kerja" }).click();
    await expect(page).toHaveURL(/#cara$/);
  }
  await expect(page.getByRole("heading", { name: "Satu gaji, banyak tujuan." })).toBeVisible();
  await expect(page.locator(".sample-thread")).toContainText("Anda menekan Sahkan");
  await expect(page.locator(".step-grid a")).toHaveCount(3);
  await expect(page.locator(".step-grid a").nth(1)).toHaveAttribute("href", "/demo#perancangan");
  await expect(page.locator("#soalan summary")).toHaveCount(8);
  await expect(page.locator("#soalan")).not.toContainText(/ASB|PayLater/);
  const question = page.getByText("Bolehkah saya mencuba DuitFlow tanpa akaun?", { exact: true });
  await question.press("Enter");
  await expect(page.getByText(/Terokai demo dengan data contoh/)).toBeVisible();
  await question.blur();
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ ...viewport, height: Math.max(1100, viewport.height) });
  await page.locator("#soalan").screenshot({ path: testInfo.outputPath("faq.png"), scale: "css" });
  await page.setViewportSize(viewport);
  const hasHorizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(hasHorizontalOverflow).toBe(false);
  expect(pageErrors).toEqual([]);
});

test("missing pages offer a Malay recovery path", async ({ page }) => {
  await page.goto("/halaman-tidak-wujud");
  await expect(page.getByRole("heading", { name: "Tiada di sini." })).toBeVisible();
  await page.getByRole("link", { name: "Kembali ke halaman utama", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Dari hari gaji");
});

test("anonymous visitors cannot access the dashboard or profile", async ({ page, request }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole("button", { name: "Teruskan dengan GitHub" })).toBeVisible();
  expect((await request.get("/api/profile")).status()).toBe(401);
});
