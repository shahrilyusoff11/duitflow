// Start the compiled app for manual checks against a fresh in-memory database.
// Keep the normal localhost GitHub OAuth flow. Never inherit a remote database,
// Telegram webhook, cron secret, production session secret or AI provider key.
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const db = await PGlite.create();
const migrations = join(process.cwd(), "prisma", "migrations");
const dirs = await readdir(migrations, { withFileTypes: true });
for (const name of dirs.filter(dir => dir.isDirectory()).map(dir => dir.name).sort()) {
  await db.exec(await readFile(join(migrations, name, "migration.sql"), "utf8"));
}
const socket = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 0 });
await socket.start();
const url = `postgresql://postgres@${socket.getServerConn()}/postgres?sslmode=disable`;
console.log("Temporary local database. All changes disappear on exit. Telegram and DeepSeek are disconnected.");
const app = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", "3000"], {
  windowsHide: true, stdio: "inherit",
  env: {
    ...process.env,
    DATABASE_URL: url, DATABASE_URL_UNPOOLED: url, DIRECT_URL: url,
    BETTER_AUTH_URL: "http://localhost:3000", BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
    NEXT_PUBLIC_APP_URL: "http://localhost:3000", NEXT_TELEMETRY_DISABLED: "1",
    TELEGRAM_BOT_TOKEN: "", TELEGRAM_BOT_USERNAME: "", TELEGRAM_WEBHOOK_SECRET: "", CRON_SECRET: "",
    AI_PROVIDER: "deterministic", DEEPSEEK_API_KEY: "", VERCEL: "",
  },
});
process.once("SIGINT", () => app.kill());
process.once("SIGTERM", () => app.kill());
app.once("exit", async code => {
  await socket.stop();
  await db.close();
  process.exitCode = code ?? 0;
});
