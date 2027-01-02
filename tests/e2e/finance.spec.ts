import { changeAppearance } from "../helpers/appearance";
import { expect, test, type Page } from "@playwright/test";
import { fixtureSessionCookie } from "../helpers/session-cookie";

async function ledgerEntry(page: Page, mobile: boolean) {
  if (mobile) await page.getByRole("button", { name: "Tambah transaksi", exact: true }).click();
  const add = mobile ? page.getByRole("dialog", { name: "Tambah transaksi" }) : page.locator("#tambah form");
  const category = add.getByRole("combobox", { name: "Kategori", exact: true });
  const type = add.getByRole("combobox", { name: "Jenis", exact: true });
  const choose = async (direction: string) => {
    if (mobile) await add.getByRole("radiogroup").getByText(direction === "INCOME" ? "Pendapatan" : "Perbelanjaan").click();
    else await type.selectOption(direction);
  };
  const submit = add.getByRole("button", { name: mobile ? "Simpan transaksi" : "Tambah transaksi", exact: true });
  if (mobile) await expect(add.getByRole("radio", { name: "Perbelanjaan" })).toBeChecked();
  else await expect(type).toHaveValue("EXPENSE");
  await expect(category).toHaveValue("");
  return { add, category, choose, submit };
}

test("workspace loading respects motion preferences and disappears when records arrive", async ({ page, context }, testInfo) => {
  const mobile = testInfo.project.name.startsWith("mobile");
  const url = "http://127.0.0.1:3100";
  const [name, value] = fixtureSessionCookie(`browser-token-quick-${mobile ? "mobile" : "desktop"}`, "synthetic-browser-test-secret-at-least-32-characters").split("=");
  await context.addCookies([{ name, value, url, httpOnly: true, sameSite: "Lax" }]);
  if (mobile) await context.addCookies([{ name: "duitflow-language", value: "en", url }]);

  // Let Next prefetch the layout, then hold the navigation until the fallback is checked.
  const records = Promise.withResolvers<void>();
  await page.route(url => url.pathname === "/dashboard", async route => {
    const headers = route.request().headers();
    if (headers.rsc && !headers["next-router-prefetch"]) await records.promise;
    await route.continue();
  });
  // The router fetches the route tree first. Wait for the layout payload
  // containing loading.tsx before holding back the page data on navigation.
  const layout = page.waitForEvent("requestfinished", request => {
    const headers = request.headers();
    return new URL(request.url()).pathname === "/dashboard" &&
      !!headers["next-router-prefetch"] && !headers["next-router-segment-prefetch"];
  });
  await page.goto("/transactions");
  await layout;
  const loading = page.getByRole("status").filter({ hasText: mobile ? "Loading your records…" : "Memuatkan rekod anda…" });
  try {
    await page.getByRole("link", { name: mobile ? "Home" : "Dashboard", exact: true }).click();
    await expect(loading).toBeVisible();
    await expect(loading.locator(".wallet-coin")).toHaveCSS("animation-name", "coin-toss");
    await expect(loading.locator(".loading-stripe")).toBeInViewport({ ratio: 1 });
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
    await expect(loading.locator(".wallet-coin")).toHaveCSS("animation-name", "none");
    expect(await loading.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
    if (mobile) {
      await page.getByRole("button", { name: "Add transaction" }).click();
      await expect(page.getByRole("dialog").getByLabel("Amount (MYR)")).toBeFocused();
      await page.keyboard.press("Escape");
    }
  } finally {
    records.resolve();
  }
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await expect(loading).toHaveCount(0);
});

test("dashboard quick entry keeps errors editable and refreshes totals, alerts and month links", async ({ page, context }, testInfo) => {
  const device = testInfo.project.name.startsWith("mobile") ? "mobile" : "desktop";
  const cookie = fixtureSessionCookie(`browser-token-quick-${device}`, "synthetic-browser-test-secret-at-least-32-characters");
  const separator = cookie.indexOf("=");
  await context.addCookies([{ name: cookie.slice(0, separator), value: cookie.slice(separator + 1), url: "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax" }]);
  await page.goto("/dashboard?month=2026-11");
  const start = page.getByRole("button", { name: "Tambah transaksi" });
  const entry = page.getByRole("dialog", { name: "Tambah transaksi" });
  const save = entry.getByRole("button", { name: "Simpan transaksi" });
  const category = entry.getByRole("combobox", { name: "Kategori" });
  const amount = entry.getByLabel("Amaun (MYR)");
  const description = entry.getByLabel("Keterangan");
  let posts = 0;
  page.on("request", request => { if (request.method() === "POST") posts++; });
  await start.click();
  await expect(amount).toBeFocused();
  expect(posts).toBe(0);
  await page.screenshot({ path: testInfo.outputPath("entry-start.png"), scale: "css", animations: "disabled" });
  await page.keyboard.press("Tab");
  await expect(entry.getByRole("radio", { name: "Perbelanjaan" })).toBeFocused();
  const shortcuts = entry.getByRole("group", { name: "Kategori pantas" }).getByRole("button");
  await expect(shortcuts).toHaveCount(3);
  for (const shortcut of await shortcuts.all()) {
    await page.keyboard.press("Tab");
    await expect(shortcut).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(category).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(entry).toBeHidden();
  await expect(start).toBeFocused();
  await start.click();
  await shortcuts.first().click();
  await expect(description).toHaveValue((await shortcuts.first().textContent())!);
  await amount.fill("12.50");
  await shortcuts.filter({ hasText: "Makanan & Minuman" }).click();
  await expect(description).toHaveValue("Makanan & Minuman");
  await page.screenshot({ path: testInfo.outputPath("entry-expense.png"), scale: "css", animations: "disabled" });
  await entry.getByText("Pendapatan", { exact: true }).click();
  await expect(category).toHaveValue("");
  await expect(description).toHaveValue("");
  await entry.getByText("Perbelanjaan", { exact: true }).click();
  await entry.getByLabel("Keterangan").fill("Makan tengah hari");
  await category.selectOption({ label: "Makanan & Minuman" });
  await expect(description).toHaveValue("Makan tengah hari");
  await entry.getByLabel("Tarikh").fill("2026-11-12");
  await amount.fill("12.345");
  await save.click();
  await expect(entry.getByRole("alert")).toBeVisible();
  await expect(entry.getByLabel("Keterangan")).toHaveValue("Makan tengah hari");
  await amount.fill("12.50");
  await page.route("**/dashboard?month=2026-11", (route) => route.abort("failed"), { times: 1 });
  await save.click();
  await expect(entry.getByRole("alert")).toContainText("Semak senarai transaksi");
  await expect(page.locator('[data-mood="saved"]')).toHaveCount(0);
  await expect(amount).toHaveValue("12.50");
  await save.click();
  await expect(entry).toBeHidden();
  await expect(page.getByRole("status")).toContainText("12 Nov 2026");
  await expect(page.getByRole("status").locator(".wallet-wink")).toHaveCSS("animation-name", "wallet-wink");
  await expect(page.getByRole("status").locator("time")).toHaveAttribute("datetime", "2026-11-12");
  await expect(page.locator(".net-panel .metric-amount")).toHaveText("RM 2,362.00");
  if (device === "desktop") await expect(page.getByRole("link", { name: "6 transaksi" })).toBeVisible();
  await expect(page.getByRole("link", { name: "1 amaran bajet" })).toBeVisible();
  await expect(page.locator(".activity-ledger .ledger-row")).toHaveCount(5);
  await page.getByRole("button", { name: "Tutup pemberitahuan" }).click();
  await page.mouse.move(0, 0);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({ path: testInfo.outputPath("overview.png"), fullPage: device === "desktop", scale: "css", animations: "disabled" });
  if (device === "mobile") {
    const original = page.viewportSize()!;
    for (const [width, height, count] of [[original.width, original.height, 3], [390, 844, 3], [375, 740, 2]]) {
      await page.setViewportSize({ width, height });
      const row = (await page.locator(".activity-ledger .ledger-row").nth(count - 1).boundingBox())!;
      const bar = (await page.locator(".workspace-nav").boundingBox())!;
      expect(row.y + row.height).toBeLessThanOrEqual(bar.y);
    }
    await page.setViewportSize(original);
  }
  await changeAppearance(page, "Mod gelap");
  await page.mouse.move(0, 0);
  await page.screenshot({ path: testInfo.outputPath("overview-dark.png"), fullPage: device === "desktop", scale: "css", animations: "disabled" });
  await changeAppearance(page, "Mod terang");
  const chart = page.getByRole("region", { name: "Trend enam bulan" });
  const spendingOnly = chart.getByRole("checkbox", { name: "Belanja sahaja" });
  await spendingOnly.check();
  await expect(chart.locator(".plot-scale")).toContainText("RM 1,520.00");
  await expect(chart.locator(".plot-pair i:visible")).toHaveCount(6);
  await chart.getByRole("button", { name: "November 2026, perbelanjaan RM 1,438.00", exact: true }).focus();
  await expect(chart.locator(".plot-values")).toContainText("RM 1,438.00");
  await expect(chart.locator(".plot-values")).not.toContainText("Pendapatan");
  await spendingOnly.uncheck();
  await expect(chart.locator(".plot-scale")).toContainText("RM 3,800.00");
  await chart.getByText("Lihat angka bulanan").click();
  await expect(chart.getByRole("link", { name: "2026-10" })).toHaveAttribute("href", "/dashboard?month=2026-10");
  const viewport = page.viewportSize()!;
  for (const width of device === "mobile" ? [320, 375] : [768, 920, 1080]) {
    await page.setViewportSize({ width, height: 780 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await page.locator(".month-overview").screenshot({ path: testInfo.outputPath(`summary-${width}.png`), scale: "css" });
  }
  await page.setViewportSize(viewport);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await start.click();
  await expect(amount).toHaveValue("");
  await entry.getByText("Pendapatan", { exact: true }).click();
  await category.selectOption({ label: "Gaji" });
  await expect(description).toHaveValue("Gaji");
  await amount.fill("3750");
  await entry.getByLabel("Keterangan").fill("Gaji Disember");
  await entry.getByLabel("Tarikh").fill("2026-12-01");
  await page.screenshot({ path: testInfo.outputPath("quick-entry.png"), scale: "css" });
  await save.click();
  await page.getByRole("link", { name: "Lihat bulan tersebut" }).click();
  await expect(page.locator(".net-panel .metric-amount")).toHaveText("RM 3,750.00");
  await expect(page.getByRole("link", { name: "Gaji Disember" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});

test("month shortcuts and Malay month menu work across years and supported date limits", async ({ page, context }, testInfo) => {
  const device = testInfo.project.name.startsWith("mobile") ? "mobile" : "desktop";
  const cookie = fixtureSessionCookie(`browser-token-activity-${device}`, "synthetic-browser-test-secret-at-least-32-characters");
  const separator = cookie.indexOf("=");
  await context.addCookies([{ name: cookie.slice(0, separator), value: cookie.slice(separator + 1), url: "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax" }]);
  await page.goto("/dashboard?month=2028-01");
  const picker = page.getByRole("navigation", { name: "Pilihan bulan" });
  await picker.getByRole("link", { name: "Bulan sebelumnya" }).click();
  await expect(page.locator(".net-panel time")).toHaveText("Disember 2027");
  await expect(picker).toHaveCount(1);
  await expect(page.locator(".month-overview")).toHaveCSS("animation-name", "month-in");
  const trigger = picker.locator("summary");
  await trigger.press("Enter");
  await expect(picker.getByLabel("Tahun")).toHaveValue("2027");
  await page.screenshot({ path: testInfo.outputPath("month-picker.png"), scale: "css" });
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(picker.getByLabel("Tahun")).toBeHidden();
  await trigger.click();
  await picker.getByLabel("Tahun").selectOption("2000");
  await picker.getByRole("link", { name: "Januari 2000" }).click();
  await expect(page.locator(".net-panel time")).toHaveText("Januari 2000");
  await expect(picker.getByRole("link", { name: "Bulan sebelumnya" })).toHaveCount(0);
  await page.goto("/budgets/limits?month=2100-12");
  await expect(page.locator('.empty-card [data-mood="planning"]')).toBeVisible();
  await expect(picker.getByRole("link", { name: "Bulan seterusnya" })).toHaveCount(0);
  await picker.getByRole("link", { name: "Bulan sebelumnya" }).click();
  await expect(page.getByLabel("Bulan bajet")).toHaveValue("2100-11");
  await trigger.click();
  await picker.getByRole("link", { name: "Bulan ini" }).click();
  const month = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur", month: "2-digit", year: "numeric", day: "2-digit" }).format(new Date()).slice(0, 7);
  await expect(page.getByLabel("Bulan bajet")).toHaveValue(month);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});

test("web finance CRUD updates monthly totals and budget warnings", async ({ page, context }, testInfo) => {
  const device = testInfo.project.name.startsWith("mobile") ? "mobile" : "desktop";
  const cookie = fixtureSessionCookie(`browser-token-finance-${device}`, "synthetic-browser-test-secret-at-least-32-characters");
  const separator = cookie.indexOf("=");
  await context.addCookies([{ name: cookie.slice(0, separator), value: cookie.slice(separator + 1), url: "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax" }]);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/categories");
  if (device === "mobile") await page.getByRole("button", { name: "Lagi", exact: true }).click();
  await expect(page.getByRole("link", { name: "Kategori", exact: true })).toHaveAttribute("aria-current", "page");
  if (device === "mobile") await page.keyboard.press("Escape");
  const createCategory = page.locator("form").filter({ has: page.getByRole("button", { name: "Tambah kategori", exact: true }) });
  await createCategory.getByLabel("Nama kategori").fill("Synthetic food");
  await createCategory.locator(".df-icons summary").click();
  await createCategory.locator(".df-palette button:has([data-icon=ticket])").click();
  await createCategory.getByRole("button", { name: "Jingga", exact:true }).click();
  await createCategory.getByRole("button", { name: "Tambah kategori", exact: true }).click();
  const category = page.getByRole("region", { name: "Kategori Synthetic food", exact: true });
  await expect(category).toBeVisible();
  await expect(category.locator(".category-editor > summary .category-mark")).toHaveAttribute("data-icon","ticket");
  await category.locator(".category-editor > summary").click();
  await category.getByLabel("Nama kategori").fill("Synthetic meals");
  await category.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(page.getByRole("region", { name: "Kategori Synthetic meals", exact: true }).locator(".category-editor > summary")).toHaveText("Synthetic meals");
  const quick = page.getByRole("dialog", { name: "Tambah transaksi" });
  await page.getByRole("button", { name: device === "mobile" ? "Tambah transaksi" : "Catat pantas", exact: true }).click();
  await expect(quick.locator("select[name=categoryId] option")).toContainText(["Synthetic meals"]);
  await expect(quick.getByRole("option", { name: "Synthetic food" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.goto("/transactions");
  if (device === "mobile") {
    await expect(page.locator("#tambah")).toBeHidden();
    await expect(page.getByRole("link", { name: "Tambah transaksi" })).toHaveCount(0);
    await expect(page.locator("#rekod")).toBeInViewport();
  }
  const { add, category: entryCategory, choose, submit } = await ledgerEntry(page, device === "mobile");
  await expect(entryCategory.getByRole("option", { name: "Gaji", exact: true })).toHaveCount(0);
  await entryCategory.selectOption({ label: "Synthetic meals" });
  await choose("INCOME");
  await expect(entryCategory).toHaveValue("");
  await expect(entryCategory.getByRole("option", { name: "Synthetic meals" })).toHaveCount(0);
  await entryCategory.selectOption({ label: "Gaji" });
  await choose("EXPENSE");
  await expect(entryCategory).toHaveValue("");
  await entryCategory.selectOption({ label: "Synthetic meals" });
  await add.getByLabel("Keterangan", { exact: true }).fill("Synthetic lunch");
  await add.getByLabel("Tarikh", { exact: true }).fill("2026-11-01");
  await add.getByLabel("Amaun (MYR)").fill("80.123");
  await submit.click();
  await expect(add.getByRole("alert")).toBeVisible();
  await expect(add.locator(".wallet-mascot")).toHaveCount(0);
  await expect(add.getByLabel("Keterangan")).toHaveValue("Synthetic lunch");
  await expect(entryCategory.locator("option:checked")).toHaveText("Synthetic meals");
  await add.getByLabel("Amaun (MYR)").fill("RM80");
  await submit.click();
  if (device === "mobile") await expect(add).toBeHidden();
  else await expect(add.getByLabel("Keterangan")).toHaveValue("");
  await expect(page.getByRole("status").locator('[data-mood="saved"]')).toBeVisible();
  await expect(page.getByRole("link", { name: "Synthetic lunch", exact: true })).toBeVisible();

  await page.goto("/budgets/limits?month=2026-11");
  const addBudget = page.locator("form").filter({ has: page.getByRole("button", { name: "Tambah bajet", exact: true }) });
  await addBudget.getByRole("combobox", { name: "Kategori", exact: true }).selectOption({ label: "Synthetic meals (Perbelanjaan)" });
  await addBudget.getByLabel("Had (MYR)").fill("100");
  await addBudget.getByRole("button", { name: "Tambah bajet", exact: true }).click();
  const budget = page.getByRole("region", { name: "Bajet Synthetic meals", exact: true });
  await expect(budget.getByText("Amaran: sekurang-kurangnya 80% telah digunakan.")).toBeVisible();
  await expect(budget.locator('[data-mood="worried"]')).toBeVisible();
  await budget.getByText("Ubah bajet", { exact: true }).click();
  await budget.getByLabel("Had (MYR)").fill("50");
  await budget.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(budget.getByText("Had bajet dicapai atau dilebihi (100%).")).toBeVisible();
  await expect(budget.locator('[data-mood="surprised"]')).toBeVisible();
  await budget.getByRole("link", { name: "Lihat perbelanjaan" }).click();
  await expect(page.locator(".ledger-totals")).toHaveText("PerbelanjaanRM 80.00");
  await expect(page.getByRole("link", { name: "Buang penapis Synthetic meals" })).toBeVisible();

  await page.goto("/dashboard?month=2026-11");
  const expense = page.locator(".summary-grid section").filter({ has: page.getByRole("heading", { name: "Perbelanjaan", exact: true }) });
  await expect(expense).toContainText("RM 80.00");
  await expect(page.locator(".summary-grid")).toContainText("−RM 80.00");
  await page.screenshot({ path: testInfo.outputPath("finance-dashboard.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);

  await page.goto("/transactions?from=2026-11-01&to=2026-11-30&type=EXPENSE&search=Synthetic");
  await page.getByText("Cari dan tapis").click();
  const filter = page.locator("#rekod form");
  const filterCategory = filter.getByRole("combobox", { name: "Kategori", exact: true });
  const filterType = filter.getByRole("combobox", { name: "Jenis", exact: true });
  await expect(filterCategory.getByRole("option", { name: "Gaji", exact: true })).toHaveCount(0);
  const [selectedCategory] = await filterCategory.selectOption({ label: "Synthetic meals" });
  await filterType.selectOption("");
  await expect(filterCategory).toHaveValue(selectedCategory);
  await filterType.selectOption("INCOME");
  await expect(filterCategory).toHaveValue("");
  await filter.getByRole("button", { name: "Tapis" }).click();
  await expect(page.getByText("Tiada transaksi sepadan dengan penapis anda.")).toBeVisible();
  await expect(page.locator('.records-empty [data-mood="searching"]')).toBeVisible();
  await page.getByText("Cari dan tapis").click();
  await filter.getByRole("link", { name: "Tetapkan semula" }).click();
  const lunch = page.getByRole("link", { name: "Synthetic lunch", exact: true });
  // Before hydration the record is a direct link to its full details page.
  await expect(lunch).toHaveAttribute("aria-haspopup", "dialog");
  await lunch.click();
  await expect(page.getByRole("dialog", { name: "Butiran transaksi" })).toBeVisible();
  await page.getByRole("link", { name: "Ubah transaksi" }).click();
  await expect(page.getByRole("heading", { name: "Butiran transaksi", exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/transactions\/[^/]+$/);
  await expect(page.getByRole("navigation", { name: "Navigasi kewangan" }).getByRole("link", { name: "Transaksi", exact: true })).toHaveAttribute("aria-current", "page");
  const editCategory = page.getByRole("combobox", { name: "Kategori", exact: true });
  await expect(editCategory).toHaveValue(selectedCategory);
  const olderTab = await context.newPage();
  await olderTab.goto(page.url());
  await olderTab.getByLabel("Keterangan", { exact: true }).fill("Stale description");
  await page.getByRole("combobox", { name: "Jenis", exact: true }).selectOption("INCOME");
  await expect(editCategory).toHaveValue("");
  await expect(editCategory.getByRole("option", { name: "Synthetic meals" })).toHaveCount(0);
  await page.getByRole("combobox", { name: "Jenis", exact: true }).selectOption("EXPENSE");
  await editCategory.selectOption({ label: "Synthetic meals" });
  await page.getByLabel("Amaun (MYR)").fill("12 ringgit 50 sen");
  await page.getByRole("button", { name: "Simpan transaksi", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Perubahan disimpan.");
  await olderTab.getByRole("button", { name: "Simpan transaksi", exact: true }).click();
  await expect(olderTab.locator("form").getByRole("alert")).toContainText("Transaksi ini sudah berubah");
  await olderTab.reload();
  await expect(olderTab.getByLabel("Amaun (MYR)")).toHaveValue("12.50");
  await olderTab.close();
  await page.goto("/dashboard?month=2026-11");
  await expect(expense).toContainText("RM 12.50");
  await page.goto("/dashboard?month=2026-10");
  await expect(expense).toContainText("RM 0.00");

  await page.goto("/categories");
  const usedCategory = page.getByRole("region", { name: "Kategori Synthetic meals", exact: true });
  await usedCategory.locator(".category-editor > summary").click();
  await usedCategory.getByRole("button", { name: "Padam kategori", exact: true }).click();
  await usedCategory.getByRole("button", { name: "Sahkan padam", exact: true }).click();
  await expect(usedCategory.getByRole("alert")).toContainText("Kategori masih digunakan");

  await page.goto("/budgets/limits?month=2026-11");
  await budget.getByRole("button", { name: "Padam bajet", exact: true }).click();
  await budget.getByRole("button", { name: "Sahkan padam", exact: true }).click();
  await expect(budget).toHaveCount(0);
  await page.goto("/transactions");
  await expect(lunch).toHaveAttribute("aria-haspopup", "dialog");
  await lunch.click();
  await expect(page.getByRole("heading", { name: "Butiran transaksi", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Padam transaksi", exact: true }).click();
  await page.getByRole("button", { name: "Sahkan padam", exact: true }).click();
  await expect(page).toHaveURL(/\/transactions$/);
  await expect(page.getByRole("link", { name: "Synthetic lunch", exact: true })).toHaveCount(0);
  await page.goto("/categories");
  await usedCategory.locator(".category-editor > summary").click();
  await usedCategory.getByRole("button", { name: "Padam kategori", exact: true }).click();
  await usedCategory.getByRole("button", { name: "Sahkan padam", exact: true }).click();
  await expect(usedCategory).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("finance pages independently reject anonymous access", async ({ page }) => {
  for (const path of ["/transactions", "/transactions/unknown", "/budgets", "/budgets/limits", "/budgets/history", "/categories", "/bills", "/bills/unknown/payment"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/sign-in$/);
  }
});

test("populated dashboard keeps activity, trend, bills and budgets usable", async ({ page, context }, testInfo) => {
  const device = testInfo.project.name.startsWith("mobile") ? "mobile" : "desktop";
  const cookie = fixtureSessionCookie(`browser-token-activity-${device}`, "synthetic-browser-test-secret-at-least-32-characters");
  const separator = cookie.indexOf("=");
  await context.addCookies([{ name: cookie.slice(0, separator), value: cookie.slice(separator + 1), url: "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax" }]);
  const entries = [
    ["Gaji contoh", "Gaji", "INCOME", "3000"],
    ["Tambang tren contoh", "Pengangkutan", "EXPENSE", "6.40"],
    ["Makan tengah hari contoh", "Makanan & Minuman", "EXPENSE", "14"],
    ["Tiket wayang contoh", "Hiburan", "EXPENSE", "22"],
    ["Barang dapur contoh", "Keperluan Rumah", "EXPENSE", "48.50"],
  ];
  await page.goto("/transactions");
  for (const [index, [description, category, type, amount]] of entries.entries()) {
    const { add, choose, submit } = await ledgerEntry(page, device === "mobile");
    await choose(type);
    await add.getByRole("combobox", { name: "Kategori", exact: true }).selectOption({ label: category });
    await add.getByLabel("Amaun (MYR)").fill(amount);
    await add.getByLabel("Keterangan").fill(description);
    await add.getByLabel("Tarikh").fill(`2026-08-0${index + 1}`);
    await submit.click();
    await expect(page.getByRole("link", { name: description, exact: true })).toBeVisible();
    if (device === "mobile") {
      await expect(add).toBeHidden();
      await page.getByRole("button", { name: "Tutup pemberitahuan" }).click();
    } else {
      await expect(add.getByRole("combobox", { name: "Jenis", exact: true })).toHaveValue("EXPENSE");
      await expect(add.getByRole("combobox", { name: "Kategori", exact: true })).toHaveValue("");
    }
  }
  await page.screenshot({ path: testInfo.outputPath("transactions.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.goto("/dashboard?month=2026-08");
  const activity = page.locator(".dashboard-activity");
  const ledger = activity.getByRole("region", { name: "Transaksi terkini" });
  await expect(ledger.getByRole("listitem")).toHaveCount(5);
  await expect(ledger.getByRole("listitem").first()).toContainText("−RM 48.50");
  await expect(ledger.getByRole("listitem").last()).toContainText("+RM 3,000.00");
  const trend = activity.getByRole("region", { name: "Trend enam bulan" });
  const bills = activity.getByRole("region", { name: "Bil akan datang" });
  const budgets = activity.getByRole("region", { name: "Had Kategori" });
  await expect(budgets.getByRole("link", { name: "Urus bajet" })).toHaveAttribute("href", "/budgets/limits?month=2026-08");
  await expect(budgets.locator(".df-limits")).toHaveAttribute("open", "");
  await expect(budgets.getByText("93.3%")).toBeVisible();
  await expect(budgets.getByText(/sekurang-kurangnya 80%/)).toBeVisible();
  await expect(budgets.getByRole("heading", { level: 3 }).first()).toHaveText("Makanan & Minuman");
  await budgets.locator(".df-limits summary").click();
  await expect(budgets.getByText("93.3%")).toBeHidden();
  await budgets.locator(".df-limits summary").click();
  const shortcuts = page.getByRole("navigation", { name: "Bahagian dashboard" });
  if (device === "mobile") await expect(shortcuts.getByRole("link")).toHaveCount(2);
  else await expect(shortcuts.getByRole("link", { name: "5 transaksi" })).toHaveAttribute("href", "#terkini");
  await expect(shortcuts.getByRole("link", { name: "4 bil akan datang" })).toHaveAttribute("href", device === "mobile" ? "/bills" : "#bil");
  await expect(bills.getByText("2 hari lagi")).toBeVisible();
  await expect(bills.getByText("RM 2,034.50", { exact: true })).toBeVisible();
  await expect(bills.getByRole("link", { name: "Rekod bayaran Ansuran kereta" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.screenshot({ path: testInfo.outputPath("dashboard-activity.png"), fullPage: true, scale: "css" });
  await shortcuts.getByRole("link", { name: "1 amaran bajet" }).click();
  await expect(budgets).toBeInViewport();
  await expect(budgets.getByRole("link", { name: /Semak perbelanjaan bajet Makanan/ })).toHaveAttribute("href", /from=2026-08-01&to=2026-08-31&type=EXPENSE&categoryId=/);
  await expect(ledger.getByRole("link", { name: "Semua transaksi" })).toHaveAttribute("href", "/transactions?from=2026-08-01&to=2026-08-31#rekod");
  await expect(page.getByRole("link", { name: "Lihat rekod pendapatan" })).toHaveAttribute("href", /type=INCOME#rekod$/);
  await expect(page.getByRole("link", { name: "Lihat rekod perbelanjaan" })).toHaveAttribute("href", /type=EXPENSE#rekod$/);

  // Additional forecasts should not hold the chart below the left column.
  const moreBills = bills.getByText("Lihat 1 lagi", { exact: true });
  await expect(bills.getByText("Insurans kenderaan", { exact: true })).toBeHidden();
  await moreBills.press("Enter");
  await expect(bills.getByRole("link", { name: "Rekod bayaran Insurans kenderaan" })).toBeVisible();
  const trendGap = await trend.evaluate((chart) => {
    const recent = chart.previousElementSibling;
    if (recent?.getAttribute("aria-labelledby") !== "recent-title") throw new Error("Expected the chart below recent transactions");
    return chart.getBoundingClientRect().top - recent.getBoundingClientRect().bottom;
  });
  expect(trendGap).toBeGreaterThan(0);
  expect(trendGap).toBeLessThan(32);
  await moreBills.press("Enter");
  if (device === "mobile") {
    await page.setViewportSize({ width: 320, height: 720 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  }

  const august = trend.getByRole("button", { name: /Ogos 2026, pendapatan RM 3,000.00, perbelanjaan RM 90.90/ });
  const july = trend.getByRole("button", { name: /Julai 2026/ });
  const chartValues = trend.locator(".plot-values");
  await expect(chartValues).toBeHidden();
  if (device === "mobile") await august.tap();
  else await august.hover();
  await expect(chartValues).toContainText("Ogos 2026");
  await expect(chartValues).toContainText("RM 3,000.00");
  await expect(chartValues).toContainText("RM 90.90");
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await trend.screenshot({ path: testInfo.outputPath("chart-values.png") });

  if (device === "mobile") await july.tap();
  else await july.hover();
  await expect(chartValues).toContainText("Julai 2026");
  await expect(chartValues.getByText("RM 0.00", { exact: true })).toHaveCount(2);
  if (device === "desktop") {
    await page.keyboard.press("Escape");
    await expect(chartValues).toBeHidden();
    await august.focus();
    await expect(chartValues).toContainText("Ogos 2026");
    await page.keyboard.press("Escape");
    await expect(chartValues).toBeHidden();
  }

  await ledger.locator("summary").filter({ hasText: "Kalendar perbelanjaan" }).press("Enter");
  const peak = ledger.getByRole("radio", { name: /5 Ogo 2026, RM 48.50/ });
  await expect(peak).toBeChecked();
  await expect(ledger.getByRole("radio")).toHaveCount(4);
  if (device === "mobile") await ledger.locator(".calendar-grid label").nth(2).tap();
  else await peak.press("ArrowLeft");
  await expect(ledger.getByRole("radio", { name: /4 Ogo 2026, RM 22.00/ })).toBeChecked();
  await expect(ledger.locator(".calendar-selection")).toContainText("RM 22.00");
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  const calendar = ledger.locator(".daily-spending");
  await calendar.evaluate((element) => element.scrollIntoView({ behavior: "instant", block: "center" }));
  await calendar.screenshot({ path: testInfo.outputPath("calendar.png"), scale: "css" });
  await ledger.getByRole("link", { name: "Lihat rekod" }).click();
  await expect(page).toHaveURL(/transactions\?from=2026-08-04&to=2026-08-04&type=EXPENSE#rekod$/);
  await expect(page.locator(".ledger-totals dd")).toHaveText("RM 22.00");
  await expect(page.locator(".ledger-row")).toHaveCount(1);
  await page.getByRole("link", { name: "Tiket wayang contoh" }).click();
  await expect(page.getByRole("heading", { name: "Butiran transaksi", exact: true })).toBeVisible();
  await expect(page).toHaveURL(/transactions\?from=2026-08-04&to=2026-08-04&type=EXPENSE#rekod$/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: "Tiket wayang contoh" })).toBeFocused();
  await expect(page.locator(".ledger-totals dd")).toHaveText("RM 22.00");
  await page.getByRole("link", { name: "Buang penapis 4 Ogo 2026" }).click();
  await expect(page.locator(".ledger-totals dd")).toHaveText("RM 90.90");
  await page.goto("/dashboard?month=2026-08");
  await page.getByRole("region", { name: "Perbelanjaan mengikut kategori" }).getByRole("link", { name: "Makanan & Minuman" }).click();
  await expect(page.locator(".ledger-totals dd")).toHaveText("RM 14.00");
  await expect(page.locator(".ledger-row")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.locator("#rekod").screenshot({ path: testInfo.outputPath("filtered.png"), scale: "css" });
  await page.getByRole("link", { name: "Kosongkan penapis" }).click();
  await expect(page.locator(".ledger-totals dd")).toHaveText(["RM 3,000.00", "RM 90.90", "RM 2,909.10"]);
  await page.getByText("Cari dan tapis").click();
  await page.getByRole("link", { name: "Hari ini" }).click();
  await expect(page).toHaveURL(/from=(\d{4}-\d{2}-\d{2})&to=\1#rekod$/);
  await page.goto("/dashboard?month=2026-08");
  await ledger.getByRole("link", { name: /Barang dapur contoh/ }).press("Enter");
  await expect(page.getByRole("heading", { name: "Butiran transaksi" })).toBeVisible();
  await page.getByRole("button", { name: "Padam transaksi", exact: true }).click();
  await page.getByRole("button", { name: "Sahkan padam", exact: true }).click();
  await expect(page).toHaveURL(/transactions\?from=2026-08-01&to=2026-08-31#rekod$/);
  await expect(page.locator(".ledger-totals dd")).toHaveText(["RM 3,000.00", "RM 42.40", "RM 2,957.60"]);
  await expect(page.getByRole("timer")).toHaveText(/^\d+s$/);
  await page.getByRole("button", { name: "Pulihkan" }).click();
  await expect(page.getByText("Transaksi dipulihkan.")).toBeVisible();
  await expect(page.locator(".ledger-totals dd")).toHaveText(["RM 3,000.00", "RM 90.90", "RM 2,909.10"]);
  await expect(page.getByRole("link", { name: /Barang dapur contoh/ })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Pulihkan" })).toHaveCount(0);
});
