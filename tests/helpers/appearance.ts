import type { Page } from "@playwright/test";

export async function changeAppearance(page: Page, name: string) {
  if (page.viewportSize()!.width <= 1024) await page.locator(".profile-menu summary").click();
  await page.getByRole("button", { name, exact: true }).click();
}
