import { expect, test } from "@playwright/test";
import { signInBrowserFixture } from "../helpers/session-cookie";

test("global changes affect a separate signed-in browser and the owner can resume service", async ({ browser, context, page }) => {
  const member = await browser.newContext({ baseURL: "http://127.0.0.1:3100" });
  const other = await member.newPage();
  await signInBrowserFixture(member, "member");
  await signInBrowserFixture(context, "admin");
  await page.goto("/admin");
  const confirm = page.getByRole("dialog").getByRole("button", { name: "Sahkan" });
  const modes = page.getByRole("group", { name: "AI Telegram" });
  async function chooseMode(name: string) {
    await modes.getByRole("button", { name, exact: true }).click();
    await expect(page.getByRole("dialog")).toContainText("caj");
    await confirm.click();
    await expect(modes.getByRole("button", { name, pressed: true })).toBeVisible();
    await expect(page.getByRole("switch", { name: "Bot Telegram" })).toBeChecked();
  }
  await other.goto("/settings");
  await expect(other.locator("#tafsiran")).toContainText("dihadkan kepada Super Admin");
  await chooseMode("Semua pengguna");
  await page.reload();
  await expect(modes.getByRole("button", { name: "Semua pengguna", pressed: true })).toBeVisible();
  await other.reload();
  await expect(other.locator("#tafsiran")).not.toContainText("dihadkan kepada Super Admin");
  await chooseMode("OFF");
  await other.reload();
  await expect(other.locator("#tafsiran")).toContainText("Pentadbir menjeda AI Telegram");
  await chooseMode("Super Admin sahaja");
  await page.locator(".admin-tabs").getByText("Log audit").click();
  for (const mode of ["OFF", "Semua pengguna", "Super Admin sahaja"]) {
    await expect(page.locator(".admin-list")).toContainText("AI Telegram · " + mode);
  }
  await page.locator(".admin-tabs").getByText("Ringkasan").click();
  await page.getByRole("link", { name: "Semak persetujuan AI saya" }).click();
  await expect(page.locator("#tafsiran")).toContainText("Mod Super Admin sahaja aktif");
  await page.goto("/admin");
  async function setSwitch(name: string, on: boolean) {
    const control = page.getByRole("switch", { name });
    if ((await control.isChecked()) !== on) {
      await control.click();
      await confirm.click();
      await expect(control).toBeChecked({ checked: on });
    }
  }
  const text = "Synthetic <b>notice</b>";
  await page.locator("#notice").fill(text);
  await page.getByRole("button", { name: "Siarkan" }).click();
  await confirm.click();
  await expect(page.locator(".system-banner")).toContainText(text);
  await other.goto("/dashboard");
  await expect(other.locator(".system-banner")).toContainText(text);
  await expect(other.locator(".system-banner b")).toHaveCount(0);
  await page.getByRole("button", { name: "Tarik balik" }).click();
  await confirm.click();
  await expect(page.locator(".system-banner")).toHaveCount(0);
  await setSwitch("Pendaftaran baharu", false);
  await other.goto("/settings");
  await expect(other.getByRole("heading", { name: "Tetapan", exact: true })).toBeVisible();
  await expect(other.locator(".system-banner")).toHaveCount(0);
  await setSwitch("Bot Telegram", false);
  await other.reload();
  await expect(other.getByRole("button", { name: "Jana pautan Telegram" })).toBeDisabled();
  await setSwitch("Mod penyelenggaraan", true);
  await other.goto("/dashboard");
  await expect(other).toHaveURL(/\/sign-in$/);
  await expect(other.getByText(/DuitFlow sedang diselenggara/)).toBeVisible();
  await expect((await member.request.get("/api/profile")).status()).toBe(401);
  await page.reload();
  await setSwitch("Mod penyelenggaraan", false);
  await setSwitch("Bot Telegram", true);
  await setSwitch("Pendaftaran baharu", true);
  await other.goto("/dashboard");
  await expect(other.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await member.close();
});
