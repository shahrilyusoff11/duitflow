import { expect, test, type Page } from "@playwright/test";
import { signInBrowserFixture } from "../helpers/session-cookie";

async function controlled(page: Page) {
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toMatch(/\/sw\.js$/);
}

test("the installed app has branded assets and launches through the protected dashboard", async ({ page, request, browserName }) => {
  await page.goto("/");
  await controlled(page);
  if (browserName === "chromium") {
    const client = await page.context().newCDPSession(page);
    const { installabilityErrors } = await client.send("Page.getInstallabilityErrors");
    expect(installabilityErrors).toEqual([]);
    await client.detach();
  }
  const path = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(path).toBe("/manifest.webmanifest");
  const manifest = await (await request.get(path!)).json();
  expect(manifest).toMatchObject({ id: "/", name: "DuitFlow", start_url: "/dashboard", scope: "/", display: "standalone" });
  expect(manifest.icons).toEqual(expect.arrayContaining([
    expect.objectContaining({ sizes: "192x192" }),
    expect.objectContaining({ sizes: "512x512", purpose: "maskable" }),
  ]));
  const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
  const launch = await page.locator('link[rel="apple-touch-startup-image"]').evaluateAll(nodes =>
    nodes.map(node => node.getAttribute("href")!));
  expect(launch.length).toBeGreaterThan(0);
  for (const icon of [...manifest.icons, { src: apple, sizes: "180x180" },
    ...launch.map(src => ({ src, sizes: src.split("/").pop()!.replace(".png", "") }))]) {
    const response = await request.get(icon.src);
    expect(response.headers()["content-type"]).toMatch(/^image\/png/);
    const file = await response.body();
    expect(file.readUInt32BE(16) + "x" + file.readUInt32BE(20)).toBe(icon.sizes);
  }
  const worker = await request.get("/sw.js");
  expect(worker.headers()["cache-control"]).toContain("no-store");
  expect(worker.headers()["content-security-policy"]).toContain("script-src 'self'");
  await page.goto(manifest.start_url);
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("native installation is user-initiated and a dismissed prompt can fall back to instructions", async ({ page }, info) => {
  await page.goto("/");
  const install = page.getByRole("button", { name: "Pasang DuitFlow" });
  await expect(install).toBeVisible();
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(event, { prompt: async () => {
      document.body.dataset.prompted = "yes";
      return { outcome: "dismissed" };
    } });
    window.dispatchEvent(event);
  });
  await expect(page.locator("body")).not.toHaveAttribute("data-prompted");
  await install.click();
  await expect(page.locator("body")).toHaveAttribute("data-prompted", "yes");
  await install.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(info.project.name.startsWith("mobile") ? "Pasang apl" : "Edge");
  await page.keyboard.press("Escape");
  await expect(install).toBeFocused();
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(install).toHaveCount(0);
});

test("iPhone installation guide fits a short screen and hides in standalone mode", async ({ page }, info) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", { value: "iPhone Safari" });
    Object.defineProperty(navigator, "standalone", { value: location.search === "?app" });
  });
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto("/");
  await page.getByRole("button", { name: "Pasang DuitFlow" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Add to Home Screen");
  await expect(dialog).toContainText("Open as Web App");
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("install-guide.png"), scale: "css" });
  await dialog.getByRole("button", { name: "Tutup" }).click();
  await page.goto("/?app");
  await controlled(page);
  await expect(page.locator(".install-app")).toHaveCount(0);
});

test("offline launch discloses no records and reconnecting rechecks authentication", async ({ page, context }, info) => {
  const device = info.project.name.startsWith("mobile") ? "mobile" : "desktop";
  await signInBrowserFixture(context, "quick-" + device);
  await page.goto("/settings");
  await expect(page.getByRole("button", { name: "Pasang DuitFlow" })).toBeVisible();
  await controlled(page);
  await page.goto("/dashboard");
  await expect(page.locator(".workspace")).toBeVisible();
  await page.getByRole("button", { name: "Tambah transaksi", exact: true }).click();
  const entry = page.getByRole("dialog", { name: "Tambah transaksi" });
  await entry.getByLabel("Amaun (MYR)").fill("7.90");
  await entry.getByLabel("Kategori", { exact: true }).selectOption({ index: 1 });
  const posts: string[] = [];
  page.on("request", req => { if (req.method() === "POST") posts.push(req.method()); });
  await context.setOffline(true);
  await entry.getByRole("button", { name: "Simpan transaksi" }).click();
  await expect(entry.getByRole("alert")).toContainText("Tiada internet");
  await expect(entry.getByLabel("Amaun (MYR)")).toHaveValue("7.90");
  await page.keyboard.press("Escape");
  await expect(page.locator(".offline-notice")).toBeVisible();
  const response = await page.reload();
  expect(response?.fromServiceWorker()).toBe(true);
  expect(response?.status()).toBe(503);
  await expect(page.getByRole("heading")).toHaveText("You’re offline");
  await expect(page.locator("body")).toContainText("Tiada sambungan internet");
  await expect(page.locator("body")).not.toContainText(/RM|Aina|7\.90/);
  expect(await page.evaluate(() => caches.keys())).toEqual([]);
  expect(await page.evaluate(() => fetch("/api/profile").then(() => "response", () => "network error"))).toBe("network error");
  await page.screenshot({ path: info.outputPath("offline.png"), scale: "css" });
  await context.clearCookies();
  await context.setOffline(false);
  await page.getByRole("link", { name: /Cuba lagi/ }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  expect(posts).toEqual([]);
});
