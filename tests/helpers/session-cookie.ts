import { createHmac } from "node:crypto";
import type { BrowserContext } from "@playwright/test";

// Test fixtures only. Production cookies are issued and verified by Better Auth.
// This signs an actual seeded DB session token; no app test/bypass endpoint exists.
export function fixtureSessionCookie(token: string, secret: string): string {
  const signature = createHmac("sha256", secret).update(token).digest("base64");
  return `duitflow.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
}

export async function signInBrowserFixture(context: BrowserContext, user: string) {
  const [name, value] = fixtureSessionCookie(`browser-token-${user}`, "synthetic-browser-test-secret-at-least-32-characters").split("=");
  await context.addCookies([{ name, value, url: "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax" }]);
}
