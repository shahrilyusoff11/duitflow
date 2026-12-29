import { expect, test } from "@playwright/test";
import { signInBrowserFixture } from "../helpers/session-cookie";
import { changeAppearance } from "../helpers/appearance";

test("dashboard prioritises safe spending, explains reserved funds and compares matched totals", async ({ page, context }, info) => {
  test.setTimeout(65_000);
  const mobile = info.project.name.startsWith("mobile");
  await signInBrowserFixture(context, "v2");
  await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 950 });
  await page.goto("/dashboard");
  const main = page.getByRole("main");
  const panel = main.getByRole("region", { name: "Baki selamat dibelanjakan" });
  await expect(panel.locator(".balance-main strong")).toHaveText("RM 1,280.00");
  await expect(panel.locator(".balance-estimates")).toContainText("sehari hingga akhir bulan");
  await expect(panel.locator(".balance-estimates")).toContainText("RM 1,580.00");
  await expect(main.getByRole("link", { name: "1 bil hari ini" })).toBeInViewport();
  const tops = await Promise.all([".safe-panel", ".dashboard-shortcuts", ".summary-grid", ".integrated-overview", "#terkini", "#trend"]
    .map(selector => main.locator(selector).evaluate(el => el.getBoundingClientRect().top)));
  expect(tops).toEqual(tops.toSorted((a, b) => a - b));
  const toggle = main.locator(".allocation-toggle");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(main.locator(".flow-savings")).toContainText("RM 0.00");
  const capture = async (file: string, fullPage = false) => {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.mouse.move(0, 0);
    await page.screenshot({ path: info.outputPath(file + ".png"), scale: "css", animations: "disabled", fullPage });
  };
  await capture("dashboard", !mobile);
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
  await panel.locator("summary").click();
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
  await changeAppearance(page, "Dark mode");
  await expect(main.locator(".balance-explanation summary")).toHaveText("How is my balance calculated?");
  await expect(notes).toContainText("Spending rose by RM 40.00 (25%)");
  if (await main.locator(".balance-explanation").getAttribute("open") !== null) {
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
