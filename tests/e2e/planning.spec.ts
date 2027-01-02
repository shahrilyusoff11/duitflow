import { changeAppearance } from "../helpers/appearance";
import { expect, test } from "@playwright/test";
import { fixtureSessionCookie } from "../helpers/session-cookie";
import { todayInMalaysia } from "../../src/lib/finance/dates";

test("start with today's balance, spend, reset and remove a one-off payday estimate", async ({ page, context }, info) => {
  test.setTimeout(60_000);
  const device = info.project.name.startsWith("mobile") ? "mobile" : "desktop";
  const [name, value] = fixtureSessionCookie("browser-token-payday-" + device, "synthetic-browser-test-secret-at-least-32-characters").split("=");
  await context.addCookies([{ name, value, url: "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax" }]);
  await page.goto("/dashboard");
  await page.getByRole("link", { name: /Mula dengan baki hari ini/ }).click();
  const opening = page.getByLabel("Baki sekarang (MYR)");
  const payday = page.getByLabel("Tarikh gaji seterusnya");
  await expect(opening).toBeEnabled();
  const today = await page.locator('input[name="today"]').inputValue();
  const next = new Date((await payday.getAttribute("min"))!);
  next.setUTCDate(next.getUTCDate() + 9);
  await opening.fill("800");
  await payday.fill(next.toISOString().slice(0, 10));
  await page.getByLabel(/Wang untuk diasingkan/).fill("100");
  await page.screenshot({ path: info.outputPath("payday-start.png"), fullPage: true, scale: "css" });
  await page.getByRole("button", { name: "Simpan dan kira" }).click();
  const estimate = page.locator(".salary-hero");
  await expect(estimate).toContainText("RM 70.00");
  await expect(estimate).toContainText("RM 700.00");
  await page.getByRole("link", { name: "Lihat dashboard" }).click();
  await expect(page.locator(".flow-income")).toContainText("0.00");
  await page.getByRole("button", { name: "Tambah transaksi" }).click();
  const entry = page.getByRole("dialog", { name: "Tambah transaksi" });
  await entry.getByLabel("Amaun (MYR)").fill("50");
  await entry.getByRole("combobox", { name: "Kategori" }).selectOption({ label: "Makanan & Minuman" });
  await entry.getByRole("button", { name: "Simpan transaksi" }).click();
  const link = page.locator(".payday-link");
  await expect(link).toContainText("RM 65.00");
  await expect(link).toContainText("RM 650.00");
  await page.getByRole("button", { name: "Tutup pemberitahuan" }).click();
  const summary = page.locator(".summary-grid");
  const partial = page.locator(".partial-records");
  if (!today.endsWith("-01")) {
    await expect(summary.getByRole("heading").first()).toHaveText("Baki semasa");
    await expect(summary.locator(".net-panel")).toContainText("750.00");
    await expect(summary.locator("time")).toHaveAttribute("datetime", today);
    await expect(summary.locator(".flow-expense")).toContainText("50.00");
    await expect(summary).not.toContainText("Pendapatan bersih");
    await expect(partial.getByText("Pendapatan bersih direkod")).toBeHidden();
    await partial.getByText("Rekod separa bulan").click();
    await expect(partial).toContainText("−RM 50.00");
    await expect(partial.getByRole("link", { name: "Lihat rekod perbelanjaan" })).toHaveAttribute("href", /type=EXPENSE/);
    await partial.getByText("Rekod separa bulan").click();
  } else {
    await expect(summary.getByRole("heading").first()).toHaveText("Pendapatan bersih direkod");
  }
  await page.screenshot({ path: info.outputPath("payday-dashboard.png"), scale: "css", animations: "disabled" });
  await page.getByRole("button", { name: "Sembunyi amaun" }).click();
  await expect(link.locator(".amount-mask")).toHaveCount(2);
  await expect(summary).not.toContainText("750.00");
  if (!today.endsWith("-01")) await expect(partial.locator(".amount-mask")).toHaveCount(3);
  await link.click();
  await expect(estimate).not.toContainText("RM ");
  await page.getByRole("button", { name: "Tunjuk amaun" }).click();
  await expect(estimate).toContainText("RM 65.00");
  await page.getByText("Kemas kini baki atau tarikh gaji").click();
  await opening.fill("50");
  await page.getByRole("button", { name: "Gantikan baki dan kira semula" }).click();
  await expect(estimate).toContainText("Kekurangan · RM 50.00");
  await expect(estimate).toContainText("RM 0.00");
  await changeAppearance(page, "English");
  await changeAppearance(page, "Dark mode");
  if (device === "mobile") await page.setViewportSize({ width: 320, height: 568 });
  await expect(estimate).toContainText("Shortfall · RM 50.00");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("payday-shortfall.png"), fullPage: true, scale: "css" });
  await page.getByRole("button", { name: "Delete this estimate" }).click();
  await page.getByRole("button", { name: "Confirm deletion" }).click();
  await expect(page.getByLabel("Current balance (MYR)")).toBeVisible();
  await page.goto("/dashboard");
  await expect(link).toContainText("Start with today");
  await expect(page.locator(".flow-expense")).toContainText("50.00");
  await expect(summary.getByRole("heading").first()).toHaveText("Recorded net income");
});

test("a new month puts the monthly summary first while an open tab rechecks the date at midnight", async ({ page, context }, info) => {
  const device = info.project.name.startsWith("mobile") ? "mobile" : "desktop";
  const [name, value] = fixtureSessionCookie("browser-token-rollover-" + device, "synthetic-browser-test-secret-at-least-32-characters").split("=");
  await context.addCookies([{ name, value, url: "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax" }]);
  await page.clock.install({ time: new Date(todayInMalaysia() + "T23:55:00+08:00") });
  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: "Tambah transaksi" })).toBeEnabled();
  await expect(page.locator(".month-overview > :first-child")).toContainText("Pendapatan bersih direkod");
  await expect(page.locator(".partial-records")).toHaveCount(0);
  await expect(page.locator(".payday-link")).toContainText("RM 80.00");
  const refresh = page.waitForRequest(request =>
    new URL(request.url()).pathname === "/dashboard" && request.headers().rsc === "1");
  await page.clock.fastForward(301_000);
  await refresh;
});

test("current overview groups alerts, wallets and plans without crowding phone screens", async ({ page, context }, info) => {
  const [name, value] = fixtureSessionCookie("browser-token-overview", "synthetic-browser-test-secret-at-least-32-characters").split("=");
  await context.addCookies([{ name, value, url: "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax" }]);
  await page.goto("/dashboard");
  const shortcuts = page.locator(".dashboard-shortcuts");
  await expect(shortcuts).toContainText("Perlu perhatian");
  await expect(shortcuts.getByRole("link", { name: "1 hutang tertunggak" })).toHaveAttribute("href", "/planning?tab=debts");
  await expect(shortcuts.locator('[data-alert="true"]:visible')).toHaveCount(3);
  await expect(page.locator(".overview-wallets")).toContainText("Tunai");
  await expect(page.locator(".overview-goals progress")).toHaveCount(2);
  await expect(page.locator(".overview-debts")).toContainText("RM 150.00");
  await expect(page.locator(".daily-allowance")).toContainText("RM ");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath("current.png"), fullPage: true, animations: "disabled", scale: "css" });
  if (info.project.name.startsWith("mobile")) {
    const wallets = page.locator(".overview-wallets");
    await wallets.locator("summary").click();
    await expect(wallets.getByRole("link", { name: /Tunai/ })).toHaveAttribute("href", /walletId=wallet-cash/);
    await wallets.locator("summary").click();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    for (const [width, height] of [[390, 844], [375, 740], [320, 568]]) {
      await page.setViewportSize({ width, height });
      await page.screenshot({ path: info.outputPath(`current-${width}.png`), scale: "css", animations: "disabled" });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  } else {
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const [width, height] of [[1025, 720], [1366, 768], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      await expect(page.locator(".profile-menu summary")).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole("link", { name: "Urus dompet" })).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".activity-ledger .ledger-row").last()).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".category-ring")).toBeInViewport({ ratio: 1 });
      const recent = (await page.locator("#terkini").boundingBox())!;
      const categories = (await page.locator("#kategori").boundingBox())!;
      expect(categories.x).toBeGreaterThan(recent.x + recent.width);
      expect(categories.y).toBeCloseTo(recent.y);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath(`current-${width}.png`), scale: "css" });
    }
    await page.setViewportSize({ width: 1366, height: 768 });
  }
  await changeAppearance(page, "English");
  await changeAppearance(page, "Dark mode");
  await expect(shortcuts).toContainText("1 overdue debt");
  await page.screenshot({ path: info.outputPath("current-dark.png"), fullPage: true, animations: "disabled", scale: "css" });
  await page.goto("/dashboard?month=2020-01");
  await expect(page.locator(".planning-overview, .daily-allowance")).toHaveCount(0);
  await expect(shortcuts).not.toContainText("overdue debt");
});

test("private planning forms wait for JavaScript and never submit a native GET", async ({ page, context }, info) => {
  const device = info.project.name.startsWith("mobile") ? "mobile" : "desktop";
  const [name, value] = fixtureSessionCookie(`browser-token-planning-${device}`, "synthetic-browser-test-secret-at-least-32-characters").split("=");
  await context.addCookies([{ name, value, url: "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax" }]);
  await page.route("**/_next/static/**/*.js", route => route.abort());
  for (const tab of ["salary", "debts", "split", "goals", "files"]) {
    await page.goto("/planning?tab=" + tab);
    const forms = page.locator(".planning form.finance-form");
    await expect(forms.first()).toBeAttached();
    for (const form of await forms.all()) {
      await expect(form).toHaveAttribute("method", "post");
      await expect(form.locator("button").last()).toBeDisabled();
    }
    if (tab === "salary") await expect(page.locator("input[name=salary]")).toBeDisabled();
  }
});

test("loans, goals, salary, annual review and CSV use the private ledger", async ({ page, context }, info) => {
  test.setTimeout(90_000);
  const device = info.project.name.startsWith("mobile") ? "mobile" : "desktop";
  const cookie = fixtureSessionCookie(`browser-token-planning-${device}`, "synthetic-browser-test-secret-at-least-32-characters");
  const separator = cookie.indexOf("=");
  expect((await page.request.get("/planning/export")).status()).toBe(401);
  await page.goto("/planning");
  await expect(page).toHaveURL(/sign-in/);
  await context.addCookies([{ name: cookie.slice(0, separator), value: cookie.slice(separator + 1),
    url: "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax" }]);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.name));
  const main = page.getByRole("main");
  const press = (name: string) => main.getByRole("button", { name, exact: true }).click();
  const fill = (name: string, value: string) => main.getByLabel(name, { exact: true }).fill(value);
  const tab = async (name: string) => {
    if (device === "mobile") {
      await page.getByRole("button", { name: /^(Lagi|More)$/ }).click();
      const menu = page.getByRole("dialog");
      const label = name === "Import & eksport" ? "Import & eksport CSV" : name;
      await menu.getByRole("link", { name: label, exact: true }).click();
      await expect(menu).toBeHidden();
    } else await main.getByRole("navigation").getByRole("link", { name, exact: true }).click();
    await expect(main.getByRole("region", { name, exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth + 1)).toBe(true);
  };
  const capture = async (name: string) => {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.screenshot({ path: info.outputPath(name + ".png"), fullPage: true, animations: "disabled", scale: "css" });
  };
  await page.goto("/dashboard");
  if (device === "desktop") await page.getByRole("link", { name: "Perancangan", exact: true }).click();
  await tab("Pecah bil");
  await fill("Jumlah bil (MYR)", "4000");
  await fill("Nama bil", "Lunch");
  await main.getByLabel("Nama rakan").fill("Ali");
  await press("Semak pecahan");
  await expect(main.getByRole("status")).toContainText("RM 2,000.00");
  await fill("Jumlah bil (MYR)", "100");
  await main.getByLabel("Nama rakan").fill("Ali, Mei");
  await main.getByLabel("Rekod bahagian").selectOption({ label: "Makanan & Minuman" });
  await press("Semak pecahan");
  await expect(main.getByRole("status")).toContainText("RM 33.34");
  await press("Sahkan pecahan");
  await expect(main.getByRole("status")).toContainText("Perubahan disimpan");
  await tab("Hutang & piutang");
  await expect(main).toContainText("RM 66.66");
  const ali = main.getByRole("article").filter({ hasText: "Ali" });
  await ali.getByText("Rekod bayaran").click();
  await ali.getByLabel("Amaun (MYR)").fill("10.30");
  await ali.getByRole("button", { name: "Simpan bayaran" }).click();
  await expect(ali).toContainText("RM 23.03");
  await capture("debts");
  await tab("Tabung");
  await fill("Nama tabung", "Trip");
  await fill("Sasaran (MYR)", "500");
  await fill("Sudah disimpan (MYR)", "100");
  await fill("Simpanan bulanan (MYR)", "50");
  await press("Simpan tabung");
  await expect(main.getByRole("article")).toContainText("20%");
  await page.goto("/planning?tab=salary");
  await expect(page).toHaveURL(/\/budgets\/income/);
  await fill("Gaji bersih (MYR)", "2500");
  await fill("Peruntukan", "Food");
  await fill("Amaun (MYR)", "200");
  await press("Simpan pelan");
  await expect(main).toContainText("RM 2,216.66");
  await capture("salary");
  await page.goto("/budgets?month=2028-02");
  await expect(main.getByLabel("Gaji bersih (MYR)")).toHaveValue("2500.00");
  await expect(main.getByLabel("Tarikh mula gaji")).toHaveValue("2028-02-01");
  await expect(main.getByLabel("Tarikh gaji seterusnya")).toHaveValue("2028-03-01");
  await press("Bulan kalendar");
  await expect(main.getByLabel("Tarikh mula gaji")).toHaveCount(0);
  await page.goto("/dashboard");
  await expect(main.locator(".daily-allowance")).toHaveAttribute("href", /\/budgets\/income/);
  await expect(main.locator(".overview-debts")).toContainText("RM 56.36");
  await expect(main.getByRole("progressbar", { name: "Trip" })).toHaveAttribute("value", "20");
  await expect(main.locator(".overview-goals")).toContainText("RM 100.00 / RM 500.00");
  await capture("planning-dashboard");
  await page.getByRole("button", { name: "Sembunyi amaun" }).click();
  await expect(main.locator(".planning-overview")).not.toContainText("RM ");
  await expect(main.locator(".daily-allowance .amount-mask")).toBeVisible();
  await page.getByRole("button", { name: "Tunjuk amaun" }).click();
  await main.locator(".overview-goals a").click();
  await expect(page).toHaveURL(/planning\?tab=goals$/);
  await tab("Import & eksport");
  const csv = "date,type,amount,category,description,tags\n2024-12-31,INCOME,4400,Gaji,Test,Trip\n2024-12-31,INCOME,4400,Gaji,Test,Trip";
  await main.getByLabel("Fail CSV").setInputFiles({ name: "records.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await press("Semak fail");
  await expect(main.getByRole("status")).toContainText("1 baharu · 1 pendua");
  await expect(main.locator(".import-preview")).toContainText("RM 4,400.00");
  await page.getByRole("button", { name: "Sembunyi amaun" }).click();
  await expect(main.locator(".import-preview .amount-mask")).toHaveCount(2);
  await expect(main.locator(".import-preview")).not.toContainText("4,400.00");
  await page.getByRole("button", { name: "Tunjuk amaun" }).click();
  await press("Sahkan import");
  await expect(main.getByRole("status")).toContainText("Berjaya import 1 transaksi");
  const download = page.waitForEvent("download");
  await main.getByRole("link", { name: /Semua transaksi/ }).click();
  expect((await download).suggestedFilename()).toBe("duitflow-all.csv");
  await tab("Laporan tahunan");
  await main.getByRole("spinbutton", { name: "Tahun" }).fill("2024");
  await press("Lihat");
  await expect(main).toContainText("RM 4,400.00");
  await capture("annual");
  await tab("Import & eksport");
  await expect(main.locator("input[name=year]")).toHaveValue("2024");
  const yearFile = page.waitForEvent("download");
  await main.locator(".plan-year button").click();
  expect((await yearFile).suggestedFilename()).toBe("duitflow-2024.csv");
  await tab("Laporan tahunan");
  await expect(main.locator("input[name=year]")).toHaveValue("2024");
  await tab("Projek & tag");
  await main.getByRole("link", { name: "1 transaksi" }).click();
  await expect(page).toHaveURL(/tag=Trip/);
  await expect(main).toContainText("#Trip");
  await expect(main).toContainText("RM 4,400.00");
  await main.locator(".ledger-row").click();
  const detail = page.getByRole("dialog", { name: "Butiran transaksi" });
  await expect(detail.locator(".record-summary")).toContainText("#Trip");
  await detail.getByRole("link", { name: "Ubah transaksi" }).click();
  await expect(main.locator("section.record-summary")).toContainText("#Trip");
  await page.goto("/planning?tab=annual&year=1999");
  await expect(main.getByRole("alert")).toBeVisible();
  expect((await page.request.get("/planning/export?year=2024&year=2025")).status()).toBe(400);
  await page.goto("/planning?tab=goals");
  await changeAppearance(page, "English");
  await expect(main.getByRole("heading", { name: "Planning" })).toBeVisible();
  await page.getByRole("button", { name: "Hide amounts" }).click();
  await expect(main).not.toContainText("RM 100.00");
  await changeAppearance(page, "Dark mode");
  await page.setViewportSize({ width: device === "mobile" ? 320 : 1080, height: 780 });
  await tab("Debts & receivables");
  await expect(main).not.toContainText("RM 23.03");
  await tab("Savings goals");
  await capture("goals-en-hidden");
  await tab("Annual report");
  const labels = main.locator(".annual-bars span");
  await expect(labels).toHaveCount(12);
  const boxes = await labels.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
  for (const [i, box] of boxes.entries()) {
    expect(box.height).toBeLessThan(24);
    for (const other of boxes.slice(i + 1)) expect(box.right <= other.left || box.bottom <= other.top || other.bottom <= box.top).toBe(true);
  }
  await capture("annual-small-en");
  await tab("Savings goals");
  await page.getByRole("button", { name: "Show amounts" }).click();
  await expect(main).toContainText("RM 100.00");
  expect(errors).toEqual([]);
});
