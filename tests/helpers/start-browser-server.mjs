import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

// Test-only launcher. Never imported by the application or used by npm run dev.
// All credentials and identities are synthetic. No test endpoint is deployed.
const require = createRequire(import.meta.url);
const embedded = await PGlite.create();
const socket = new PGLiteSocketServer({ db: embedded, host: "127.0.0.1", port: 0, maxConnections: 10 });
await socket.start();
const connectionString = `postgresql://postgres@${socket.getServerConn()}/postgres?sslmode=disable`;
const environment = {
  ...process.env,
  DATABASE_URL: connectionString, DATABASE_URL_UNPOOLED: connectionString, DIRECT_URL: connectionString,
  BETTER_AUTH_URL: "http://127.0.0.1:3100",
  BETTER_AUTH_SECRET: "synthetic-browser-test-secret-at-least-32-characters",
  GITHUB_CLIENT_ID: "synthetic-browser-client",
  GITHUB_CLIENT_SECRET: "synthetic-browser-client-secret",
  SYSTEM_ADMIN_GITHUB_ID: "740000001",
  TELEGRAM_BOT_TOKEN: "123456:synthetic-telegram-token-longer-than-twenty",
  TELEGRAM_WEBHOOK_SECRET: "synthetic-telegram-webhook-secret-longer-than32",
  TELEGRAM_BOT_USERNAME: "DuitFlowTestBot",
  CRON_SECRET: "synthetic-browser-cron-secret-longer-than32",
  AI_PROVIDER: "deterministic", DEEPSEEK_API_KEY: "",
  DEEPSEEK_MODEL: "deepseek-flash", AI_DAILY_LIMIT_PER_USER: "30", AI_MINUTE_LIMIT_PER_USER: "2",
  NEXT_TELEMETRY_DISABLED: "1", VERCEL: "",
};

let application;
let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  application?.kill();
  await socket.stop();
  await embedded.close();
  process.exit(code);
}
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());

try {
  // Prisma's real migration command runs through the PostgreSQL wire protocol.
  // The server must remain asynchronous while the child connects to it.
  const prismaPackagePath = require.resolve("prisma/package.json");
  const prismaCli = resolve(dirname(prismaPackagePath), JSON.parse(readFileSync(prismaPackagePath, "utf8")).bin.prisma);
  const migrate = spawn(process.execPath, [prismaCli, "migrate", "deploy"], {
    env: environment, stdio: "inherit", windowsHide: true,
  });
  const migrationCode = await new Promise((resolve, reject) => {
    migrate.on("error", reject);
    migrate.on("exit", resolve);
  });
  if (migrationCode !== 0) throw new Error("Browser test migration failed");

  for (const project of ["leave-desktop","leave-mobile","series-desktop","series-mobile","flow-desktop", "flow-mobile", "surplus-desktop", "surplus-mobile", "item-desktop", "item-mobile", "integrated-desktop", "integrated-mobile", "monthly-desktop", "monthly-mobile", "rollover-desktop", "rollover-mobile", "payday-desktop", "payday-mobile", "overview", "wallets-desktop", "wallets-mobile", "planning-desktop", "planning-mobile", "desktop", "mobile", "language-desktop", "language-mobile", "finance-desktop", "finance-mobile", "activity-desktop", "activity-mobile", "quick-desktop", "quick-mobile", "entry-desktop", "entry-mobile", "workspace-desktop", "workspace-mobile", "budget-desktop", "budget-mobile", "bills-desktop", "bills-mobile", "finite-bills-desktop", "finite-bills-mobile", "telegram-desktop", "telegram-mobile", "telegram-linked-desktop", "telegram-linked-mobile", "telegram-confirm-desktop", "telegram-confirm-mobile", "ai-desktop", "ai-mobile"]) {
    await embedded.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ($1, $2, $3, now())`,
      [`browser-${project}`, project.startsWith("quick-") || project.startsWith("wallets-") ? "Aina" : `${project === "desktop" ? "Desktop" : "Mobile"} Test`, `${project}@example.test`]);
    await embedded.query(`INSERT INTO "Session" ("id", "token", "userId", "expiresAt", "updatedAt") VALUES ($1, $2, $3, now() + interval '1 hour', now())`,
      [`browser-session-${project}`, `browser-token-${project}`, `browser-${project}`]);
  }
  for (const device of ["desktop", "mobile"]) {
    await embedded.query(`INSERT INTO "RecurringBill" ("id","userId","categoryId","name","amount","cadence","nextDueOn","dayOfMonth","updatedAt")
      SELECT $1, $2, "id",'Studio',100,'MONTHLY','2024-09-15',15,now() FROM "Category" WHERE "userId"=$2 AND "transactionType"='EXPENSE' LIMIT 1`,
      ["studio-" + device, "browser-integrated-" + device]);
    await embedded.query(`INSERT INTO "SavingsGoal" ("id","userId","name","target","monthly") VALUES ($1,$2,'Trip',800,45)`,
      ["trip-" + device, "browser-integrated-" + device]);
    const surplus = "browser-surplus-" + device;
    await embedded.query(`INSERT INTO "SavingsGoal" ("id","userId","name","target") VALUES ($1,$2,'Dana kecemasan',1000),($3,$2,'Cuti',200)`,
      ["goal-" + device, surplus, "holiday-" + device]);
    await embedded.query(`INSERT INTO "Transaction" ("id","userId","categoryId","type","amount","description","occurredOn","updatedAt")
      VALUES ($1 || ':pay', $1, $1 || ':default:salary', 'INCOME', 850, 'Gaji', '2024-12-15', now())`, [surplus]);
  }
  const paydayCases = ["budget", "goal", "wallet"].flatMap(choice =>
    ["desktop", "mobile"].map(device => "decision-" + choice + "-" + device));
  // The admin journey reviews these synthetic accounts on the newest page.
  for (const project of ["regular-mobile", "regular-desktop", "member", "v2", "v2-payday", ...paydayCases,
    "cycles-mobile", "cycles-desktop", "active-mobile", "active-desktop", "managed-desktop", "managed-mobile", "admin"]) {
    await embedded.query(`INSERT INTO "User" ("id","name","email","updatedAt") VALUES ($1,$2,$3,now())`,
      [`browser-${project}`, project === "admin" ? "Aina" : "Synthetic member", `${project}@example.test`]);
    await embedded.query(`INSERT INTO "Session" ("id","token","userId","expiresAt","updatedAt")
      VALUES ($1,$2,$3,now()+interval '1 hour',now())`,
      [`browser-session-${project}`, `browser-token-${project}`, `browser-${project}`]);
  }
  // A saved calendar budget and an independent active cycle, each with synthetic records.
  await embedded.exec(`
    UPDATE "User" SET name='Aina' WHERE id LIKE 'browser-cycles-%' OR id LIKE 'browser-active-%';
    INSERT INTO "MonthlyPlan" ("userId",period,integrated,salary,revision)
      SELECT id,period,true,2400,gen_random_uuid() FROM "User"
      CROSS JOIN (VALUES (DATE '2027-01-01'), (DATE '2027-02-01')) AS labels(period)
      WHERE id LIKE 'browser-cycles-%';
    INSERT INTO "MonthlyPlan" ("userId",period,integrated,salary,revision,"cycleStart","cycleEnd")
      SELECT id,(date_trunc('month',day)-interval '1 month')::date,true,2400,gen_random_uuid(),
        (date_trunc('month',day)-interval '5 days')::date, day+4
      FROM "User" CROSS JOIN (SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS day) d WHERE id LIKE 'browser-active-%';
    INSERT INTO "MonthlyItem" (id,"userId",period,position,name,amount,paid,saving,"linkKind","linkId")
      SELECT gen_random_uuid(),"userId",period,0,'Makan',320,false,false,'category',"userId" || ':default:food'
      FROM "MonthlyPlan" WHERE "userId" LIKE 'browser-cycles-%' OR "userId" LIKE 'browser-active-%';
    INSERT INTO "Transaction" (id,"userId","categoryId","type",amount,description,"occurredOn","updatedAt")
      SELECT id || suffix,id,id || ':default:food','EXPENSE',amount,'Cafe',day,now()
      FROM "User" CROSS JOIN (VALUES ('-jan',35,DATE '2027-01-02'),('-feb',12,DATE '2027-02-03')) AS data(suffix,amount,day)
      WHERE id LIKE 'browser-cycles-%';
  `);
  // Today's salary must never inflate yesterday's available balance.
  await embedded.exec(`
    UPDATE "User" SET "walletsEnabled" = true, name = 'Aina' WHERE id LIKE 'browser-decision-%';
    INSERT INTO "PaydayBalance" ("userId", revision, opening, "startsOn", payday)
      SELECT id, gen_random_uuid(), 180.50, (date_trunc('month',day) - interval '2 days')::date, day
      FROM "User" CROSS JOIN (SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS day) d WHERE id LIKE 'browser-decision-%';
    INSERT INTO "FinancialAccount" (id, "userId", name, kind, opening, "isDefault")
      SELECT id || '-wallet', id, 'Tunai', 'CASH', 180.50, true FROM "User" WHERE id LIKE 'browser-decision-%';
    INSERT INTO "SavingsGoal" (id, "userId", name, target)
      SELECT id || '-goal', id, 'Basikal', 500 FROM "User" WHERE id LIKE 'browser-decision-%';
    INSERT INTO "MonthlyPlan" ("userId", period, salary, integrated, revision)
      SELECT "userId", date_trunc('month',payday), 1500, true, gen_random_uuid()
      FROM "PaydayBalance" WHERE "userId" LIKE 'browser-decision-%';
    INSERT INTO "MonthlyItem" (id, "userId", period, position, name, amount, paid, saving)
      SELECT gen_random_uuid(), "userId", period, 0, 'Sewa', 1300, false, false
      FROM "MonthlyPlan" WHERE "userId" LIKE 'browser-decision-%';
    INSERT INTO "Transaction" (id, "userId", "categoryId", "type", amount, description, "occurredOn", "financialAccountId", "updatedAt")
      SELECT "userId" || '-salary', "userId", "userId" || ':default:salary', 'INCOME', 1500, 'Gaji', payday, "userId" || '-wallet', now()
      FROM "PaydayBalance" WHERE "userId" LIKE 'browser-decision-%';
  `);
  await embedded.exec(`INSERT INTO "Account" (id,"accountId","providerId","userId","updatedAt") VALUES
    ('synthetic-owner','740000001','github','browser-admin',now()),
    ('synthetic-member','740000002','github','browser-member',now())`);
  // A separate starting balance supplies the single daily suggestion until payday.
  await embedded.exec(`
    UPDATE "User" SET "walletsEnabled" = true WHERE id = 'browser-v2-payday';
    INSERT INTO "FinancialAccount" (id,"userId",name,kind,opening,"isDefault")
      VALUES ('v2-cash','browser-v2-payday','Cash','BANK',250,true);
    INSERT INTO "PaydayBalance" ("userId",revision,opening,reserved,"startsOn",payday)
      SELECT 'browser-v2-payday',gen_random_uuid(),250,50,day,day+5
        FROM (SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS day) d;
    INSERT INTO "MonthlyPlan" ("userId",period,salary,integrated,revision)
      VALUES ('browser-v2-payday',date_trunc('month',now() AT TIME ZONE 'Asia/Kuala_Lumpur'),3000,true,gen_random_uuid());
  `);
  // Current-month dashboard with a planned salary above recorded income.
  await embedded.exec(`
    UPDATE "User" SET "name" = 'Aina', "walletsEnabled" = true WHERE id = 'browser-v2';
    INSERT INTO "FinancialAccount" (id,"userId",name,kind,opening,"isDefault","savingsOnly") VALUES
      ('v2-spending','browser-v2','RHB','BANK',NULL,true,false),
      ('v2-savings','browser-v2','Reserve','BANK',4000,false,true);
    INSERT INTO "MonthlyPlan" ("userId",period,salary,integrated,revision)
      VALUES ('browser-v2',date_trunc('month',now() AT TIME ZONE 'Asia/Kuala_Lumpur'),3500,true,gen_random_uuid());
    INSERT INTO "RecurringBill" (id,"userId","categoryId",name,amount,cadence,"nextDueOn","dayOfMonth","updatedAt")
      SELECT 'v2-bill','browser-v2','browser-v2:default:bills','Internet',120,'MONTHLY',day,extract(day from day),now()
      FROM (SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS day) today;
    INSERT INTO "MonthlyItem" (id,"userId",period,position,name,amount,paid,saving,"linkKind","linkId")
      SELECT gen_random_uuid(),p."userId",p.period,i.pos,i.label,i.amount,false,i.saving,i.kind,i.link
      FROM "MonthlyPlan" p CROSS JOIN (VALUES
        (0,'Sewa',1000,false,null,null),(1,'Tabung cuti',300,true,null,null),
        (2,'Makan',200,false,'category','browser-v2:default:food'),(3,'Internet',120,false,'bill','v2-bill'),
        (4,'Elektrik',180,false,null,null),(5,'Minyak',100,false,null,null)
      ) AS i(pos,label,amount,saving,kind,link) WHERE p."userId" = 'browser-v2';
    INSERT INTO "Transaction" (id,"userId","categoryId",type,amount,description,"occurredOn","updatedAt")
      SELECT i.id,p."userId",p."userId" || ':default:' || i.category,i.direction::"TransactionType",i.amount,i.label,
        p.period - make_interval(months => i.months_back),now()
      FROM "MonthlyPlan" p CROSS JOIN (VALUES
        ('v2-salary','salary','INCOME',3200,'Gaji',0),('v2-food','food','EXPENSE',180,'Barang dapur',0),
        ('v2-fuel','transport','EXPENSE',20,'Petrol',0),('v2-before','food','EXPENSE',160,'Barang dapur',1)
      ) AS i(id,category,direction,amount,label,months_back) WHERE p."userId" = 'browser-v2';
    UPDATE "Transaction" SET "financialAccountId" = 'v2-spending'
      WHERE "userId" = 'browser-v2' AND id IN ('v2-salary','v2-food','v2-fuel');
  `);
  // Dedicated read-only browser fixture with all the optional dashboard sections.
  await embedded.exec(`
    UPDATE "User" SET "name" = 'Aina', "walletsEnabled" = true WHERE "id" = 'browser-overview';
    INSERT INTO "FinancialAccount" ("id","userId","name","kind","opening","isDefault") VALUES
      ('wallet-bank','browser-overview','Bank','BANK',400,true),
      ('wallet-cash','browser-overview','Tunai','CASH',130,false);
    INSERT INTO "SalaryPlan" ("userId",salary,payday) VALUES ('browser-overview',3500,1);
    INSERT INTO "SavingsGoal" (id,"userId",name,target,saved,monthly) VALUES
      ('fund-1','browser-overview','Dana kecemasan',3000,2250,300),
      ('fund-2','browser-overview','Percutian',1000,400,150);
    INSERT INTO "Debt" (id,"userId",person,note,receivable,amount,"openedOn","dueOn") VALUES
      ('debt-1','browser-overview','Ali','',false,150,'2020-01-01','2020-01-02'),
      ('debt-2','browser-overview','Mei','',true,25,'2020-01-01',null);
    INSERT INTO "Transaction" (id,"userId","categoryId",type,amount,description,"occurredOn","financialAccountId","updatedAt")
      SELECT id, 'browser-overview', 'browser-overview:default:' || category, direction::"TransactionType",
        amount, label, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 'wallet-bank', now()
      FROM (VALUES ('a','salary','INCOME',3500,'Gaji'),('b','food','EXPENSE',85,'Barang dapur'),
        ('c','transport','EXPENSE',50,'Petrol'),('d','food','EXPENSE',12.50,'Nasi ayam')) AS entries(id,category,direction,amount,label);
    INSERT INTO "Budget" (id,"userId","categoryId",year,month,"limitAmount","updatedAt")
      SELECT 'food-budget','browser-overview','browser-overview:default:food',extract(year from day),extract(month from day),100,now()
      FROM (SELECT now() AT TIME ZONE 'Asia/Kuala_Lumpur' AS day) local_date;
    INSERT INTO "RecurringBill" (id,"userId","categoryId",name,amount,cadence,"nextDueOn","dayOfMonth","updatedAt")
      SELECT 'bill-1','browser-overview','browser-overview:default:bills','Internet rumah',89.9,'MONTHLY',
        day,extract(day from day),now() FROM (SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS day) local_date;
  `);
  for (const device of ["desktop", "mobile"]) {
    const rollover = "browser-rollover-" + device;
    await embedded.query(`INSERT INTO "PaydayBalance" ("userId",revision,opening,"startsOn",payday)
      SELECT $1, gen_random_uuid(), 400, (date_trunc('month', day) - interval '1 day')::date, day + 5
      FROM (SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS day) local_date`, [rollover]);
    await embedded.query(`INSERT INTO "TelegramConnection" ("id", "userId", "telegramUserId", "planningMemory")
      VALUES ($1, $2, $3, $4::jsonb)`, [`browser-goal-${device}`, `browser-workspace-${device}`,
      device === "desktop" ? "900000007" : "900000008",
      JSON.stringify({ goal: { name: "Test fund", target: "100.00" }, saved: "100.00" })]);
    const budgetUser = `browser-budget-${device}`;
    await embedded.query(`
      INSERT INTO "Budget" ("id", "userId", "categoryId", "year", "month", "limitAmount", "warningAt", "updatedAt") VALUES
      ($1 || ':prev-food', $1, $1 || ':default:food', 2026, 12, 450.50, 70, now()),
      ($1 || ':prev-home', $1, $1 || ':default:home', 2026, 12, 1400, 95, now()),
      ($1 || ':prev-transport', $1, $1 || ':default:transport', 2026, 12, 200, 85, now()),
      ($1 || ':prev-leisure', $1, $1 || ':default:leisure', 2026, 12, 80, 75, now()),
      ($1 || ':jan-home', $1, $1 || ':default:home', 2027, 1, 1500, 90, now())`, [budgetUser]);
    await embedded.query(`
      INSERT INTO "Transaction" ("id", "userId", "categoryId", "type", "amount", "description", "occurredOn", "updatedAt")
      SELECT $1 || ':jan-' || category, $1, $1 || ':default:' || category, 'EXPENSE', amount, label, '2027-01-01', now()
      FROM (VALUES ('food', 325.50, 'Barang dapur'), ('home', 1250, 'Sewa rumah'),
        ('transport', 62.50, 'Petrol'), ('leisure', 28, 'Tiket wayang')) AS records(category, amount, label)`, [budgetUser]);
    const quickUser = `browser-quick-${device}`;
    // Prior activity exercises the chart and verifies that the selected count
    // excludes previous periods without being capped at five recent records.
    await embedded.query(`
      INSERT INTO "Transaction" ("id", "userId", "categoryId", "type", "amount", "description", "occurredOn", "updatedAt")
      SELECT $1 || ':sample:' || n, $1, $1 || ':default:' || category,
        (CASE WHEN category = 'salary' THEN 'INCOME' ELSE 'EXPENSE' END)::"TransactionType", amount, label, day::date, now()
      FROM (VALUES
        (1, '2026-06-01', 'salary', 3200, 'Gaji Jun'), (2, '2026-06-13', 'home', 1210, 'Sewa Jun'),
        (3, '2026-07-01', 'salary', 3500, 'Gaji Julai'), (4, '2026-07-21', 'home', 1470, 'Sewa Julai'),
        (5, '2026-08-01', 'salary', 3250, 'Gaji Ogos'), (6, '2026-08-13', 'home', 1350, 'Sewa Ogos'),
        (7, '2026-09-01', 'salary', 3700, 'Gaji September'), (8, '2026-09-10', 'home', 1520, 'Sewa September'),
        (9, '2026-10-01', 'salary', 3500, 'Gaji Oktober'), (10, '2026-10-10', 'home', 1320, 'Sewa Oktober'),
        (11, '2026-11-01', 'salary', 3800, 'Gaji November'), (12, '2026-11-02', 'home', 1250, 'Sewa rumah'),
        (13, '2026-11-04', 'transport', 62.50, 'Petrol'), (14, '2026-11-05', 'leisure', 28, 'Tiket wayang'),
        (15, '2026-11-07', 'food', 85, 'Barang dapur')
      ) AS records(n, day, category, amount, label)`, [quickUser]);
    await embedded.query(`
      INSERT INTO "Budget" ("id", "userId", "categoryId", "year", "month", "limitAmount", "updatedAt") VALUES
      ($1 || ':budget-food', $1, $1 || ':default:food', 2026, 11, 120, now()),
      ($1 || ':budget-transport', $1, $1 || ':default:transport', 2026, 11, 200, now())`, [quickUser]);
    const finiteBillOwner = `browser-finite-bills-${device}`;
    await embedded.query(`
      INSERT INTO "RecurringBill" ("id", "userId", "categoryId", "name", "amount", "cadence", "nextDueOn", "dayOfMonth", "paymentLimit", "paymentsMade", "updatedAt")
      SELECT $1 || '-finite', $1, $1 || ':default:bills', 'Synthetic installment', 55, 'MONTHLY',
             due_on, extract(day from due_on), 2, 1, now()
      FROM (SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS due_on) AS schedule
    `, [finiteBillOwner]);
    const userId = `browser-activity-${device}`;
    await embedded.query('UPDATE "User" SET "categoryAlerts" = $1 WHERE id IN ($2,$3,$4)',["all",userId,quickUser,"browser-overview"]);
    await embedded.query(`INSERT INTO "Budget" ("id", "userId", "categoryId", "year", "month", "limitAmount", "updatedAt") VALUES
      ($1 || ':budget-food', $1, $1 || ':default:food', 2026, 8, 15, now()),
      ($1 || ':budget-home', $1, $1 || ':default:home', 2026, 8, 100, now())`, [userId]);
    await embedded.query(`
      INSERT INTO "RecurringBill" ("id", "userId", "categoryId", "name", "amount", "cadence", "nextDueOn", "dayOfMonth", "updatedAt")
      SELECT owner_id || ':bill:' || offset_days, owner_id, owner_id || ':default:bills', name, amount, 'YEARLY',
             due_on, extract(day from due_on), now()
      FROM (VALUES ('Ansuran kereta', 720, 2), ('Internet rumah', 139, 5),
                   ('Bil elektrik', 125.50, 9), ('Insurans kenderaan', 1050, 21)) AS bills(name, amount, offset_days)
      CROSS JOIN (VALUES ($1::text), ($2::text)) AS owners(owner_id)
      CROSS JOIN LATERAL (SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date + offset_days AS due_on) AS schedule
    `, [userId, quickUser]);
  }
  for (const [device, telegramUserId] of [["desktop", "900000001"], ["mobile", "900000002"]]) {
    await embedded.query(`INSERT INTO "TelegramConnection" ("id", "userId", "telegramUserId") VALUES ($1, $2, $3)`,
      [`browser-telegram-connection-${device}`, `browser-telegram-linked-${device}`, telegramUserId]);
  }
  for (const [device, sender, digit] of [["desktop", "900000003", "3"], ["mobile", "900000004", "4"]]) {
    await embedded.query(`INSERT INTO "TelegramLinkToken" ("id", "userId", "hashedToken", "pendingTelegramUserId", "expiresAt")
      VALUES ($1, $2, $3, $4, now() + interval '10 minutes')`, [`browser-link-${device}`, `browser-telegram-confirm-${device}`, digit.repeat(64), sender]);
  }
  application = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", "3100"], {
    env: environment, stdio: "inherit", windowsHide: true,
  });
  application.on("error", () => void stop(1));
  application.on("exit", (code) => void stop(code ?? 0));
} catch (error) {
  console.error("BROWSER_TEST_SERVER_FAILED", error instanceof Error ? error.message : "Unknown error");
  await stop(1);
}
