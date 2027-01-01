import { defineConfig, devices } from "@playwright/test";

const globalControls = "**/admin-global.spec.ts";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  // Existing bilingual journeys explicitly start in BM. English-default cases use an empty state.
  use: { storageState: {cookies:[{name:"duitflow-language",value:"ms",domain:"127.0.0.1",path:"/",expires:-1,httpOnly:false,secure:false,sameSite:"Lax"}],origins:[]},baseURL: "http://127.0.0.1:3100", trace: "retain-on-failure" },
  projects: [
    { name: "desktop-chromium", testIgnore: globalControls, use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-chromium", testIgnore: globalControls, use: { ...devices["Pixel 7"] } },
    // Do not pause the shared disposable app while the other suites are using it.
    { name: "system-controls", testMatch: globalControls, dependencies: ["desktop-chromium", "mobile-chromium"],
      use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command: "node tests/helpers/start-browser-server.mjs",
    url: "http://127.0.0.1:3100",
    reuseExistingServer: false,
    timeout: 60_000,
    env: { NEXT_TELEMETRY_DISABLED: "1" },
  },
});
