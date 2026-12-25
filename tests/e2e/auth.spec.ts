import { changeAppearance } from "../helpers/appearance";
import { expect, test } from "@playwright/test";
import { fixtureSessionCookie } from "../helpers/session-cookie";

test("a real database session opens only its owner's space and sign-out revokes it", async ({ page, context }, testInfo) => {
  const project = testInfo.project.name.startsWith("mobile") ? "mobile" : "desktop";
  const cookie = fixtureSessionCookie(`browser-token-${project}`, "synthetic-browser-test-secret-at-least-32-characters");
  const separator = cookie.indexOf("=");
  await context.addCookies([{ name: cookie.slice(0, separator), value: cookie.slice(separator + 1), url: "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax" }]);
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await expect(page.getByText(`Selamat datang, ${project === "desktop" ? "Desktop" : "Mobile"} Test.`)).toBeVisible();
  await expect(page.getByRole("link", { name: "Tetapkan bajet" })).toBeVisible();
  await expect(page.locator('#terkini [data-mood="welcome"]')).toBeVisible();
  await expect(page.locator('#bil [data-mood="resting"]')).toBeVisible();
  await expect(page.locator('#bajet [data-mood="planning"]')).toBeVisible();
  await expect(page.getByText(`${project}@example.test`, { exact: true })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("dashboard.png"), fullPage: true, scale: "css", animations: "disabled" });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await changeAppearance(page, "Mod gelap");
  await expect(page.locator(".empty-ledger .wallet-body")).toHaveCSS("animation-name", "none");
  await page.mouse.move(0, 0);
  await page.screenshot({ path: testInfo.outputPath("empty-dark.png"), fullPage: true, scale: "css" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  const nav = page.getByRole("navigation", { name: "Navigasi kewangan" });
  const profileButton = page.locator(".profile-menu summary");
  const destinations = project === "mobile" ? page.getByRole("dialog", { name: "Lagi" }) : nav;
  const more = nav.getByRole("button", { name: "Lagi", exact: true });
  if (project === "mobile") await more.press("Enter");
  await destinations.getByRole("link", { name: "Tetapan" }).press("Enter");
  if (project === "mobile") await profileButton.click();
  await expect(page.getByRole("button", { name: "Mod terang" })).toBeVisible();
  if (project === "mobile") await page.keyboard.press("Escape");
  await expect(page.getByRole("region", { name: "Maklumat akaun" })).toContainText(`${project}@example.test`);
  await expect(page.getByRole("region", { name: "Privasi dan penghuraian AI" })).toContainText("Dimatikan");
  if (project === "mobile") await more.click();
  await destinations.getByRole("link", { name: "Kategori" }).click();
  await expect(page.locator(".category-editor")).toHaveCount(10);
  const profile = await context.request.get("/api/profile?userId=someone-else");
  expect(profile.status(), await profile.text()).toBe(200);
  expect(await profile.json()).toMatchObject({ id: `browser-${project}`, aiParsingEnabled: false });
  await profileButton.click();
  await page.getByRole("button", { name: "Log keluar", exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  expect((await context.request.get("/api/profile")).status()).toBe(401);
  // Replaying the old signed cookie still fails because the DB session is gone.
  expect((await context.request.get("/api/profile", { headers: { cookie } })).status()).toBe(401);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("GitHub button starts the real OAuth flow without requesting repository scope", async ({ page }, testInfo) => {
  let authorization: URL | undefined;
  await page.route("https://github.com/**", async (route) => {
    authorization = new URL(route.request().url());
    await route.fulfill({ contentType: "text/html", body: "<h1>Mock GitHub authorization boundary</h1>" });
  });
  await page.goto("/sign-in");
  await page.screenshot({ path: testInfo.outputPath("sign-in.png"), fullPage: true });
  await page.getByRole("button", { name: "Teruskan dengan GitHub" }).click();
  await expect(page).toHaveURL(/https:\/\/github.com\/login\/oauth\/authorize/);
  expect(authorization?.searchParams.get("redirect_uri")).toBe("http://127.0.0.1:3100/api/auth/callback/github");
  expect(authorization?.searchParams.get("scope")).not.toContain("repo");
});
