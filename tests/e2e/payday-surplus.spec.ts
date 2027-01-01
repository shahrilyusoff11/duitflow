import { expect, test } from "@playwright/test";
import { fixtureSessionCookie } from "../helpers/session-cookie";
import { changeAppearance } from "../helpers/appearance";

for (const choice of ["budget", "goal", "wallet"]) {
  test("review and confirm pre-payday surplus into " + choice, async ({ page, context }, info) => {
    test.setTimeout(60_000);
    const mobile = info.project.name.startsWith("mobile");
    const token = "browser-token-decision-" + choice + (mobile ? "-mobile" : "-desktop");
    const [name, value] = fixtureSessionCookie(token, "synthetic-browser-test-secret-at-least-32-characters").split("=");
    await context.addCookies([{ name, value, url: "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax" }]);
    await page.goto("/dashboard");
    const card = page.locator("#payday-surplus");
    const dialog = page.getByRole("dialog", { name: "Urus lebihan" });
    const confirm = dialog.getByRole("button", { name: "Sahkan pilihan" });
    await expect(card).toContainText("RM 180.50");
    await expect(page.locator(".payday-link")).toHaveCount(0);
    await expect(page.locator(".balance-main")).toContainText("RM 1,680.50");
    await expect(page.locator(".balance-estimates")).toContainText("RM 200.00");
    if (choice === "budget") {
      await page.screenshot({ path: info.outputPath("payday-card.png"), scale: "css", animations: "disabled" });
      await page.getByRole("button", { name: "Sembunyi amaun" }).click();
      await expect(card).not.toContainText("180.50");
      await card.getByRole("button").click();
      await dialog.getByRole("button", { name: /Tambah ke bajet/ }).click();
      await expect(confirm).toBeDisabled();
      await expect(dialog).not.toContainText("180.50");
      await dialog.getByRole("button", { name: "Tunjuk amaun" }).click();
      await expect(confirm).toBeEnabled();
      await dialog.getByRole("button", { name: "Batal" }).click();
      await page.reload();
      await expect(card).toBeVisible();
    }
    await card.getByRole("button").click();
    await expect(confirm).toBeDisabled();
    if (choice === "budget") await dialog.getByRole("button", { name: /Tambah ke bajet/ }).click();
    if (choice === "wallet") await dialog.getByRole("button", { name: "Kekalkan dalam dompet" }).click();
    if (choice === "goal") {
      await dialog.getByRole("button", { name: "Masuk tabung" }).click();
      await expect(confirm).toBeDisabled();
      await dialog.getByRole("combobox").selectOption({ label: "Basikal · Web" });
    }
    if (choice === "budget" || choice === "goal") {
      await page.screenshot({ path: info.outputPath("payday-review.png"), scale: "css", animations: "disabled" });
      if (mobile) {
        await page.setViewportSize({ width: 320, height: 570 });
        expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      }
    }
    await confirm.click();
    await expect(card).toHaveCount(0);
    await expect(page.locator(".payday-saved")).toBeVisible();
    await page.reload();
    await expect(card).toHaveCount(0);
    await expect(page.locator(".balance-estimates")).toContainText(choice === "budget" ? "RM 380.50" : "RM 200.00");
    await expect(page.locator(".overview-wallets")).toContainText("RM 1,680.50");
    await expect(page.locator(".flow-income")).toContainText("RM 1,500.00");
    if (choice === "goal") {
      await page.goto("/planning?tab=goals");
      await page.locator("#surplus-history summary").click();
      await expect(page.locator("#surplus-history")).toContainText("Lebihan sebelum gaji · Basikal");
      await expect(page.locator("#surplus-history")).toContainText("RM 180.50");
    }
    if (choice === "budget") {
      await changeAppearance(page, "English");
      await page.locator(".balance-explanation summary").click();
      await expect(page.locator(".balance-math")).toContainText("Pre-payday surplus");
    }
  });
}
