import { expect, test } from "@playwright/test";
import { signInBrowserFixture } from "../helpers/session-cookie";
import { changeAppearance } from "../helpers/appearance";

test("dashboard prioritises spending wallet balances, explains reserved funds and compares matched totals", async ({
  page,
  context,
}, info) => {
  test.setTimeout(65_000);
  const mobile = info.project.name.startsWith("mobile");
  await signInBrowserFixture(context, "v2");
  await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 950 });
  await page.goto("/dashboard");
  const main = page.getByRole("main");
  const panel = main.locator(".safe-panel");
  await expect(panel).toHaveAccessibleName("Baki dompet");
  const walletTotal = panel.locator(".balance-main strong");
  await expect(walletTotal).toHaveText("RM 3,000.00");
  const estimates = panel.locator(".balance-estimates");
  await expect(estimates.locator("dt")).toHaveText([
    "Baki bajet fleksibel",
    "Cadangan belanja sehari",
    "Baki belum diperuntukkan",
  ]);
  const days = Number((await estimates.locator("small").innerText()).split(" ")[0]);
  const cents = BigInt(12000) / BigInt(days);
  const daily = "RM " + cents / BigInt(100) + "." + String(cents % BigInt(100)).padStart(2, "0");
  await expect(estimates.locator("dd:first-of-type")).toHaveText(["RM 120.00", daily, "RM 1,280.00"]);
  await expect(estimates).not.toContainText("RM 1,580.00");
  const sizes = await Promise.all(
    [walletTotal, estimates.locator("dd").first(), main.locator(".net-panel .metric-amount")].map((value) =>
      value.evaluate((el) => Number(getComputedStyle(el).fontSize.replace("px", ""))),
    ),
  );
  expect(sizes[0]).toBeGreaterThan(Math.max(sizes[1], sizes[2]));
  await expect(main.getByRole("link", { name: "1 bil hari ini" })).toBeInViewport();
  const tops = await Promise.all(
    [".safe-panel", ".dashboard-shortcuts", ".summary-grid", ".integrated-overview", "#terkini", "#trend"].map(
      (selector) => main.locator(selector).evaluate((el) => el.getBoundingClientRect().top),
    ),
  );
  expect(tops).toEqual(tops.toSorted((a, b) => a - b));
  const toggle = main.locator(".allocation-toggle");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(main.locator(".flow-savings")).toHaveCount(0);
  const capture = async (file: string, fullPage = false) => {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.mouse.move(0, 0);
    await page.screenshot({ path: info.outputPath(file + ".png"), scale: "css", animations: "disabled", fullPage });
  };
  await capture("dashboard", !mobile);
  await panel.locator(".overview-wallets summary").click();
  await expect(panel.getByRole("link", { name: /RHB/ })).toHaveAttribute("href", "/transactions?walletId=v2-spending");
  await expect(panel).not.toContainText("Reserve");
  await panel.locator(".overview-wallets summary").click();
  await toggle.press("Enter");
  await expect(main.getByRole("button", { name: "Pilihan item Internet" })).toBeVisible();
  await toggle.press("Space");
  await expect(main.locator(".allocation-list")).toBeHidden();
  const notes = main.locator(".spending-notes");
  await expect(notes).toContainText("Belanja naik RM 40.00 (25%)");
  await expect(notes).toContainText("kedua-dua bulan");
  await expect(notes).toContainText("naik 12.5%");
  await expect(notes).toContainText("merangkumi 90%");
  await expect(notes.getByRole("link")).toHaveAttribute("href", /type=EXPENSE&categoryId=browser-v2%3Adefault%3Afood/);
  await notes.screenshot({ path: info.outputPath("insights.png"), scale: "css" });
  await panel.locator(".balance-explanation summary").click();
  const math = panel.locator(".balance-math");
  await expect(math.locator("dl").first()).toContainText("RM 1,580.00");
  await expect(math.locator("dl").last()).toContainText("RM 1,280.00");
  await expect(math.locator("dl").last()).toContainText("RM 300.00");
  await panel.screenshot({ path: info.outputPath("calculation.png"), scale: "css" });
  await page.getByRole("button", { name: "Sembunyi amaun" }).click();
  await expect(main.locator(".month-overview")).not.toContainText("RM ");
  await expect(notes).not.toContainText(/RM |%/);
  await page.getByRole("button", { name: "Tunjuk amaun" }).click();
  await changeAppearance(page, "English");
  await expect(panel.locator(".balance-label")).toHaveText("Wallet balance");
  await expect(panel.locator(".balance-estimates dt")).toHaveText([
    "Flexible budget left",
    "Suggested daily spend",
    "Unallocated balance",
  ]);
  if ((await main.locator(".balance-explanation").getAttribute("open")) !== null) {
    await main.locator(".balance-explanation summary").click();
  }
  await capture("dashboard-en");
  await changeAppearance(page, "Dark mode");
  await expect(main.locator(".balance-explanation summary")).toHaveText("Balance breakdown");
  await expect(notes).toContainText("Spending rose by RM 40.00 (25%)");
  if ((await main.locator(".balance-explanation").getAttribute("open")) !== null) {
    await main.locator(".balance-explanation summary").click();
  }
  await capture("dashboard-dark");
  await main.locator(".balance-explanation summary").click();
  await toggle.click();
  for (const width of mobile ? [320, 375, 430] : [768, 820, 900, 1024, 1025, 1280]) {
    await page.setViewportSize({ width, height: 820 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test("one-off payday estimate takes priority inside the current wallet summary", async ({ page, context }) => {
  await signInBrowserFixture(context, "v2-payday");
  await page.goto("/dashboard");
  const panel = page.locator(".safe-panel");
  await expect(panel.locator(".balance-main strong")).toHaveText("RM 250.00");
  await expect(panel.locator(".balance-estimates dd:first-of-type")).toHaveText(["RM 0.00", "RM 40.00", "RM 0.00"]);
  await expect(page.locator(".daily-allowance")).toHaveCount(0);
  await panel.locator(".balance-explanation summary").click();
  await expect(panel.locator(".daily-calculation")).toHaveText("RM 200.00 ÷ 5 hari berbaki = RM 40.00 sehari");
  await expect(panel.getByRole("link", { name: "Baki hingga gaji" })).toHaveAttribute("href", /basis=balance/);
  await page.getByRole("button", { name: "Sembunyi amaun" }).click();
  await expect(panel).not.toContainText("RM ");
  await page.goto("/dashboard?month=2020-01");
  await expect(page.locator(".overview-wallets, .daily-allowance")).toHaveCount(0);
});
