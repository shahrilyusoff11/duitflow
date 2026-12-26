import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Deliberately separate from npm test and CI. Run explicitly with npm run verify:assistant.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
  test: { environment: "node", include: ["scripts/verify-assistant.live.ts"], testTimeout: 100_000 },
});
