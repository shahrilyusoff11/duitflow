import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

let database: PGlite;
const migrationRoot = join(process.cwd(), "prisma", "migrations");
const telegramPrivacyMigration = "20261118000002_telegram_privacy";
const telegramFinanceTopicMigration = "20261119000000_telegram_finance_topic";
const telegramFinanceToolsMigration = "20261119000001_telegram_finance_tools";
const deepseekChatMigration = "20261119000002_deepseek_chat_consent";

async function applyMigrations(target: PGlite, before?: string) {
  const directories = await readdir(migrationRoot, { withFileTypes: true });
  for (const directory of directories.filter((entry) => entry.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    if (directory.name === before) break;
    await target.exec(await readFile(join(migrationRoot, directory.name, "migration.sql"), "utf8"));
  }
}

beforeAll(async () => {
  database = await PGlite.create();
  await applyMigrations(database);
});

beforeEach(async () => {
  await database.exec(`
    TRUNCATE TABLE "User" CASCADE;
    INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES
      ('alice', 'Alice Test', 'alice@example.test', now()),
      ('bob', 'Bob Test', 'bob@example.test', now());
    INSERT INTO "Category" ("id", "userId", "name", "transactionType") VALUES
      ('alice-food', 'alice', 'Makanan', 'EXPENSE'),
      ('bob-food', 'bob', 'Makanan', 'EXPENSE'),
      ('alice-salary', 'alice', 'Gaji Ujian', 'INCOME');
  `);
});

afterAll(async () => { await database?.close(); });

it("upgrades a populated January plan in place with calendar defaults and preserves undated savings", async () => {
  const migration = "20261230000001_budget_cycles";
  const db = await PGlite.create();
  try {
    await applyMigrations(db, migration);
    await db.exec(`
      INSERT INTO "User" (id,name,email,"updatedAt") VALUES ('sample','Sample','sample@example.test',now());
      INSERT INTO "MonthlyPlan" ("userId",period,integrated,salary,revision)
        VALUES ('sample','2027-01-01',true,2400,gen_random_uuid());
      INSERT INTO "MonthlyGroup" ("userId",period,position,name,saving)
        VALUES ('sample','2027-01-01',0,'Bills',false);
      INSERT INTO "MonthlyItem" ("userId",period,id,"groupIndex",position,name,amount,paid,"receiptId")
        VALUES ('sample','2027-01-01',gen_random_uuid(),0,0,'Broadband',80,true,'receipt');
      INSERT INTO "MonthlySaving" ("userId",period,"goalId",amount)
        VALUES ('sample','2027-01-01','trip',45);
    `);
    const snapshot = async () => (await db.query(`
      SELECT p."userId", p.period, p.integrated, p.salary, p.revision, g.name AS heading,
        i.id, i.name, i.paid, i.amount, i."receiptId", s."goalId", s.amount AS saved
      FROM "MonthlyPlan" p JOIN "MonthlyGroup" g USING ("userId",period)
      JOIN "MonthlyItem" i USING ("userId",period) JOIN "MonthlySaving" s USING ("userId",period)
      WHERE p."userId" = 'sample' AND g.position = i."groupIndex"`)).rows;
    const before = await snapshot();
    expect(before).toHaveLength(1);
    await db.exec(await readFile(join(migrationRoot, migration, "migration.sql"), "utf8"));
    expect((await db.query('SELECT "cycleStart","cycleEnd" FROM "MonthlyPlan"')).rows)
      .toEqual([{ cycleStart: null, cycleEnd: null }]);
    expect(await snapshot()).toEqual(before);
    await db.exec(`UPDATE "MonthlyPlan" SET "cycleStart"='2027-01-04', "cycleEnd"='2027-02-04' WHERE "userId"='sample'`);
    expect(await snapshot()).toEqual(before);
    expect((await db.query('SELECT * FROM "SavingDay"')).rows).toEqual([]);
  } finally { await db.close(); }
});

it("keeps existing calendar plans valid, constrains cycle dates and scopes daily savings", async () => {
  await database.exec(`INSERT INTO "MonthlyPlan" ("userId",period,revision,integrated)
    VALUES ('alice','2027-01-01',gen_random_uuid(),true)`);
  const dates = (start: string | null, end: string | null) => database.query(
    'UPDATE "MonthlyPlan" SET "cycleStart"=$1, "cycleEnd"=$2 WHERE "userId"=$3', [start, end, "alice"]);
  await expect(dates(null, "2027-02-04")).rejects.toThrow();
  await expect(dates("2027-01-04", null)).rejects.toThrow();
  await expect(dates("2027-01-04", "2027-01-04")).rejects.toThrow();
  await expect(dates("2027-02-04", "2027-03-01")).rejects.toThrow();
  await dates("2027-01-04", "2027-02-04");
  const save = (owner: string, amount: string) => database.query(
    'INSERT INTO "SavingDay" ("userId",day,"goalId",amount) VALUES ($1, $2, $3, $4)', [owner, "2027-02-03", "trip", amount]);
  await expect(save("alice", "0")).rejects.toThrow();
  await save("alice", "1.00");
  await expect(save("alice", "1.00")).rejects.toThrow();
  await save("bob", "2.50");
  await database.exec(`DELETE FROM "User" WHERE "id"='alice'`);
  expect((await database.query('SELECT "userId" FROM "SavingDay"')).rows).toEqual([{ userId: "bob" }]);
});

it("keeps one positive payday choice per owner and estimate, independently of the next estimate", async () => {
  const revision = crypto.randomUUID();
  const insert = (owner: string, choice: string, amount: string, goal: string | null = null) => database.query(`
    INSERT INTO "PaydayDecision" ("userId","revision","payday","choice","amount","goalId")
    VALUES ($1, $2, '2025-01-04', $3, $4, $5)`, [owner, revision, choice, amount, goal]);
  await expect(insert("alice", "income", "1.00")).rejects.toThrow();
  await expect(insert("alice", "wallet", "0")).rejects.toThrow();
  await expect(insert("alice", "budget", "1.00", "goal")).rejects.toThrow();
  await expect(insert("missing", "budget", "1.00")).rejects.toThrow();
  await insert("alice", "goal", "1.00", "goal");
  await expect(insert("alice", "wallet", "1.00")).rejects.toThrow();
  await insert("bob", "budget", "2.50");
  await database.exec(`DELETE FROM "User" WHERE "id" = 'alice'`);
  expect((await database.query('SELECT "userId" FROM "PaydayDecision"')).rows).toEqual([{ userId: "bob" }]);
});

it("accepts one positive surplus contribution per owner, month and reviewed revision", async () => {
  const revision = crypto.randomUUID();
  const insert = (owner: string, period: string, amount: string) => database.query(`
    INSERT INTO "SurplusContribution" ("userId","period","revision","goalId","amount")
    VALUES ($1, $2, $3, 'synthetic-goal', $4)`, [owner, period, revision, amount]);
  await expect(insert("alice", "2024-01-02", "1.01")).rejects.toThrow();
  await expect(insert("alice", "2024-01-01", "0")).rejects.toThrow();
  await expect(insert("missing", "2024-01-01", "1.01")).rejects.toThrow();
  await insert("alice", "2024-01-01", "1.01");
  await expect(insert("alice", "2024-01-01", "2.00")).rejects.toThrow();
  await insert("bob", "2024-01-01", "2.03");
  await database.exec(`DELETE FROM "User" WHERE "id" = 'alice'`);
  expect((await database.query('SELECT "userId", "amount"::text FROM "SurplusContribution"')).rows)
    .toEqual([{ userId: "bob", amount: "2.03" }]);
});

it("upgrades grouped budgets without losing the checklist, receipt, savings or revision and scopes loose rows", async () => {
  const migration = "20261228000005_monthly_items";
  const db = await PGlite.create();
  try {
    await applyMigrations(db, migration);
    await db.exec(`
      INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('sample','Sample','sample@example.test',now());
      INSERT INTO "MonthlyPlan" ("userId","period","revision") VALUES ('sample','2024-01-01','00000000-0000-4000-8000-000000000001');
      INSERT INTO "MonthlyGroup" ("userId","period","position","name","saving") VALUES
        ('sample','2024-01-01',0,'Bills',false), ('sample','2024-01-01',1,'Goals',true);
      INSERT INTO "MonthlyItem" ("userId","period","groupIndex","position","id","name","amount","paid","receiptId") VALUES
        ('sample','2024-01-01',0,0,gen_random_uuid(),'A',23.10,true,'receipt'),
        ('sample','2024-01-01',1,0,gen_random_uuid(),'B',10,false,NULL);
    `);
    await db.exec(await readFile(join(migrationRoot, migration, "migration.sql"), "utf8"));
    const rows = await db.query(`SELECT i."saving", i."paid", i."receiptId", p."revision" FROM "MonthlyItem" i
      JOIN "MonthlyPlan" p USING ("userId","period") ORDER BY i."groupIndex"`);
    expect(rows.rows).toMatchObject([
      { saving: false, paid: true, receiptId: "receipt", revision: "00000000-0000-4000-8000-000000000001" },
      { saving: true, paid: false, receiptId: null },
    ]);
    await db.exec('UPDATE "MonthlyItem" SET "groupIndex" = NULL');
    await expect(db.exec(`UPDATE "MonthlyItem" SET "period" = '2024-02-01'`)).rejects.toThrow();
    await db.exec('DELETE FROM "MonthlyGroup"');
    expect((await db.query('SELECT "id" FROM "MonthlyItem"')).rows).toHaveLength(2);
  } finally { await db.close(); }
});

it("allows repeated category links while keeping bill, debt and goal links unique", async () => {
  await database.exec(`INSERT INTO "MonthlyPlan" ("userId", "period", "revision") VALUES ('alice', '2024-01-01', gen_random_uuid())`);
  const insert = (kind: string, id: string) => database.query(`
    INSERT INTO "MonthlyItem" ("userId", "period", "id", "position", "name", "amount", "paid", "linkKind", "linkId")
    VALUES ('alice', '2024-01-01', gen_random_uuid(), 0, 'Loan', 100, false, $1, $2)`, [kind, id]);
  await insert("category", "alice-food");
  await insert("category", "alice-food");
  for (const kind of ["bill", "debt", "goal"]) {
    await insert(kind, "synthetic-source");
    await expect(insert(kind, "synthetic-source")).rejects.toMatchObject({ code: "23505" });
  }
});

it("defaults Telegram AI to the Super Admin and migrates explicit decisions and historical audit rows safely", async () => {
  const currentMode = async (db: PGlite) => (await db.query<{ aiMode: string }>('SELECT "aiMode" FROM "SystemSettings"')).rows[0].aiMode;
  expect(await currentMode(database)).toBe("SUPER_ADMIN_ONLY");
  const migration = "20261228000001_telegram_ai_modes";
  const db = await PGlite.create();
  try {
    await applyMigrations(db, migration);
    const sql = await readFile(join(migrationRoot, migration, "migration.sql"), "utf8");
    await db.exec(`INSERT INTO "SystemEvent" ("id", "kind", "actorId", "enabled")
      VALUES ('a', 'AI', 'synthetic-admin', true), ('b', 'AI', 'synthetic-admin', false)`);
    await db.exec(sql);
    expect(await currentMode(db)).toBe("OFF");
    const modes = await db.query<{ aiMode: string }>('SELECT "aiMode" FROM "SystemEvent" ORDER BY "id"');
    expect(modes.rows.map(row => row.aiMode)).toEqual(["ALL_USERS", "OFF"]);
    await expect(db.exec(`INSERT INTO "SystemEvent" ("id", "kind", "actorId", "enabled", "aiMode")
      VALUES ('c', 'AI', 'synthetic-admin', true, 'OFF')`)).rejects.toThrow();
    await db.exec('TRUNCATE "SystemSettings"; INSERT INTO "SystemSettings" DEFAULT VALUES');
    expect(await currentMode(db)).toBe("SUPER_ADMIN_ONLY");
  } finally { await db.close(); }
});

function insertTransaction(amount: string, categoryId = "alice-food", type = "EXPENSE", date = "2026-11-01") {
  return database.query(`
    INSERT INTO "Transaction" ("id", "userId", "categoryId", "type", "amount", "description", "occurredOn", "updatedAt")
    VALUES ('test-transaction', 'alice', $1, $2::"TransactionType", $3::numeric, 'Synthetic test record', $4::date, now())
  `, [categoryId, type, amount, date]);
}

function insertBudget(categoryId: string, type: string, month = 11) {
  return database.query(`
    INSERT INTO "Budget" ("id", "userId", "categoryId", "categoryType", "year", "month", "limitAmount", "updatedAt")
    VALUES ('test-budget', 'alice', $1, $2::"TransactionType", 2026, $3, 500, now())
  `, [categoryId, type, month]);
}

describe("reviewed PostgreSQL migrations", () => {
  it("preserves legacy accounts, schedules and expenses while defaulting notifications off and tracking new payments", async () => {
    const upgrade = await PGlite.create();
    try {
      await applyMigrations(upgrade, telegramFinanceToolsMigration);
      await upgrade.exec(`
        INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES
          ('legacy', 'Legacy Test', 'legacy@example.test', now());
        INSERT INTO "TelegramConnection" ("id", "userId", "telegramUserId") VALUES ('legacy-link', 'legacy', '123456');
        INSERT INTO "RecurringBill" ("id", "userId", "categoryId", "name", "amount", "cadence", "nextDueOn", "dayOfMonth", "updatedAt")
          VALUES ('legacy-bill', 'legacy', 'legacy:default:bills', 'Synthetic bill', 50, 'MONTHLY', '2026-12-01', 1, now());
        INSERT INTO "Transaction" ("id", "userId", "categoryId", "type", "amount", "description", "occurredOn", "updatedAt")
          VALUES ('legacy-expense', 'legacy', 'legacy:default:bills', 'EXPENSE', 50, 'Synthetic expense', '2026-11-01', now());
      `);
      await upgrade.exec(await readFile(join(migrationRoot, telegramFinanceToolsMigration, "migration.sql"), "utf8"));
      expect((await upgrade.query('SELECT "billReminderDays", "budgetReminderPercent", "weeklyDigestDay", "recordContext" FROM "TelegramConnection"')).rows)
        .toEqual([{ billReminderDays: null, budgetReminderPercent: null, weeklyDigestDay: null, recordContext: null }]);
      expect((await upgrade.query('SELECT "active", "completed", "paymentsMade", "paymentLimit" FROM "RecurringBill"')).rows)
        .toEqual([{ active: true, completed: false, paymentsMade: 0, paymentLimit: null }]);
      await upgrade.exec(`
        INSERT INTO "Transaction" ("id", "userId", "categoryId", "type", "amount", "description", "occurredOn", "updatedAt")
          VALUES ('new-expense', 'legacy', 'legacy:default:bills', 'EXPENSE', 50, 'Synthetic expense', '2026-11-02', now());
      `);
      expect((await upgrade.query('SELECT "paymentTrackingKnown" FROM "Transaction" ORDER BY "id"')).rows)
        .toEqual([{ paymentTrackingKnown: false }, { paymentTrackingKnown: true }]);
      await expect(upgrade.query('UPDATE "RecurringBill" SET "paymentLimit" = 0')).rejects.toMatchObject({ code: "23514" });
      await expect(upgrade.query('UPDATE "TelegramConnection" SET "weeklyDigestDay" = 8')).rejects.toMatchObject({ code: "23514" });
      await expect(upgrade.query(`UPDATE "Transaction" SET "billId" = 'legacy-bill' WHERE "id" = 'new-expense'`)).rejects.toMatchObject({ code: "23514" });
    } finally { await upgrade.close(); }
  });

  it("preserves existing Telegram links when adding optional financial conversation context", async () => {
    const upgrade = await PGlite.create();
    try {
      await applyMigrations(upgrade, telegramFinanceTopicMigration);
      await upgrade.exec(`
        INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES
          ('existing', 'Existing Test', 'existing@example.test', now());
        INSERT INTO "TelegramConnection" ("id", "userId", "telegramUserId") VALUES
          ('existing-link', 'existing', '123456');
      `);
      await upgrade.exec(await readFile(join(migrationRoot, telegramFinanceTopicMigration, "migration.sql"), "utf8"));
      const result = await upgrade.query('SELECT "userId", "telegramUserId", "financeTopic", "financeTopicExpiresAt" FROM "TelegramConnection" WHERE "id" = $1', ["existing-link"]);
      expect(result.rows).toEqual([{ userId: "existing", telegramUserId: "123456", financeTopic: null, financeTopicExpiresAt: null }]);
    } finally { await upgrade.close(); }
  });
  it("clears legacy terminal payloads while preserving active proposals and replay rows", async () => {
    const upgrade = await PGlite.create();
    try {
      await applyMigrations(upgrade, telegramPrivacyMigration);
      await upgrade.exec(`
        INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES
          ('active', 'Active Test', 'active@example.test', now()),
          ('expired', 'Expired Test', 'expired@example.test', now());
        INSERT INTO "PendingTelegramAction" ("id", "userId", "telegramUserId", "kind", "payload", "expiresAt", "consumedAt") VALUES
          ('00000000-0000-4000-8000-000000000001', 'active', '123456', 'PROPOSAL', '{"amount":"12"}', now() + interval '10 minutes', NULL),
          ('00000000-0000-4000-8000-000000000002', 'active', '123456', 'PROPOSAL', '{"amount":"20"}', now() + interval '10 minutes', now()),
          ('00000000-0000-4000-8000-000000000003', 'expired', '234567', 'CLARIFICATION', '{"description":"Synthetic"}', now() - interval '1 minute', NULL);
      `);
      await upgrade.exec(await readFile(join(migrationRoot, telegramPrivacyMigration, "migration.sql"), "utf8"));
      const result = await upgrade.query('SELECT "payload" FROM "PendingTelegramAction" ORDER BY "id"');
      expect(result.rows).toEqual([{ payload: { amount: "12" } }, { payload: null }, { payload: null }]);
    } finally { await upgrade.close(); }
  });
  it("defaults AI consent off", async () => {
    const result = await database.query('SELECT "deepseekParsingEnabled", "deepseekChatEnabled", "deepseekAssistantEnabled" FROM "User" WHERE "id" = $1', ["alice"]);
    expect(result.rows).toEqual([{ deepseekParsingEnabled: false, deepseekChatEnabled: false, deepseekAssistantEnabled: false }]);
  });

  it("adds a fresh default-off setting for an existing DeepSeek category opt-in", async () => {
    const upgrade = await PGlite.create();
    try {
      await applyMigrations(upgrade, deepseekChatMigration);
      await upgrade.exec("INSERT INTO \"User\" (\"id\", \"name\", \"email\", \"updatedAt\", \"deepseekParsingEnabled\") VALUES ('legacy-ai', 'Synthetic User', 'legacy-ai@example.test', now(), true)");
      await upgrade.exec(await readFile(join(migrationRoot, deepseekChatMigration, "migration.sql"), "utf8"));
      expect((await upgrade.query('SELECT "deepseekParsingEnabled", "deepseekChatEnabled" FROM "User"')).rows)
        .toEqual([{ deepseekParsingEnabled: true, deepseekChatEnabled: false }]);
    } finally { await upgrade.close(); }
  });

  it("permits equal category names for different users but rejects duplicate defaults for one user", async () => {
    await expect(database.query(`INSERT INTO "Category" ("id", "userId", "name", "transactionType") VALUES ('duplicate', 'alice', 'Makanan', 'EXPENSE')`)).rejects.toMatchObject({ code: "23505" });
  });

  it("rejects another user's category even if the transaction userId is valid", async () => {
    await expect(insertTransaction("12.00", "bob-food")).rejects.toMatchObject({ code: "23503" });
  });

  it("rejects a category whose type does not match the transaction", async () => {
    await expect(insertTransaction("12.00", "alice-salary")).rejects.toMatchObject({ code: "23503" });
  });

  it.each(["0", "-1", "10000000.01"])("rejects an amount outside the allowed range (%s)", async (amount) => {
    await expect(insertTransaction(amount)).rejects.toMatchObject({ code: "23514" });
  });

  it("preserves exact decimal arithmetic and DATE values regardless of DB timezone", async () => {
    await insertTransaction("0.10");
    await database.exec("SET TIME ZONE 'America/Los_Angeles'");
    const result = await database.query<{ total: string; date: string }>(`
      SELECT ("amount" + 0.20)::text AS total, "occurredOn"::text AS date FROM "Transaction"
    `);
    expect(result.rows).toEqual([{ total: "0.30", date: "2026-11-01" }]);
  });

  it("blocks deleting a category that is in use", async () => {
    await insertTransaction("12.00");
    await expect(database.query('DELETE FROM "Category" WHERE "id" = $1', ["alice-food"])).rejects.toMatchObject({ code: "23001" });
  });

  it("rejects cross-user budgets", async () => {
    await expect(insertBudget("bob-food", "EXPENSE")).rejects.toMatchObject({ code: "23503" });
  });

  it("rejects income-category budgets", async () => {
    await expect(insertBudget("alice-salary", "INCOME")).rejects.toMatchObject({ code: "23514" });
  });

  it.each([0, 13])("rejects invalid budget month %s", async (month) => {
    await expect(insertBudget("alice-food", "EXPENSE", month)).rejects.toMatchObject({ code: "23514" });
  });

  it("enforces one unconsumed pending action and allows an atomic replacement", async () => {
    const insert = (id: string) => database.query(`
      INSERT INTO "PendingTelegramAction" ("id", "userId", "telegramUserId", "kind", "payload", "expiresAt")
      VALUES ($1::uuid, 'alice', '123456', 'PROPOSAL', '{}', now() + interval '10 minutes')
    `, [id]);
    await insert("00000000-0000-4000-8000-000000000001");
    await expect(insert("00000000-0000-4000-8000-000000000002")).rejects.toMatchObject({ code: "23505" });
    await database.transaction(async (tx) => {
      await tx.query('UPDATE "PendingTelegramAction" SET "consumedAt" = now() WHERE "userId" = $1', ["alice"]);
      await tx.query(`
        INSERT INTO "PendingTelegramAction" ("id", "userId", "telegramUserId", "kind", "payload", "expiresAt")
        VALUES ('00000000-0000-4000-8000-000000000002', 'alice', '123456', 'CLARIFICATION', '{}', now() + interval '10 minutes')
      `);
    });
    const result = await database.query<{ count: number }>('SELECT count(*)::int AS count FROM "PendingTelegramAction" WHERE "userId" = $1 AND "consumedAt" IS NULL', ["alice"]);
    expect(result.rows[0].count).toBe(1);
  });

  it("prevents one Telegram identity from linking to two users", async () => {
    await database.query(`INSERT INTO "TelegramConnection" ("id", "userId", "telegramUserId") VALUES ('first', 'alice', '123456')`);
    await expect(database.query(`INSERT INTO "TelegramConnection" ("id", "userId", "telegramUserId") VALUES ('second', 'bob', '123456')`)).rejects.toMatchObject({ code: "23505" });
  });
});

it("upgrades dated contributions and salary defaults without inventing transfers", async () => {
  const previous = await PGlite.create();
  const migration = "20270102000000_finance_flow";
  try {
    await applyMigrations(previous, migration);
    await previous.exec(`
      INSERT INTO "User" (id,name,email,"updatedAt") VALUES ('upgrade','Test','upgrade@example.test',now());
      INSERT INTO "MonthlyPlan" ("userId",period,revision,integrated,salary) VALUES
        ('upgrade','2026-10-01',gen_random_uuid(),false,NULL),
        ('upgrade','2026-11-01',gen_random_uuid(),true,NULL),
        ('upgrade','2026-12-01',gen_random_uuid(),true,3500);
      INSERT INTO "SavingsGoal" (id,"userId",name,target,saved) VALUES ('fund','upgrade','Trip',500,50);
      INSERT INTO "SavingDay" ("userId",day,"goalId",amount) VALUES ('upgrade','2026-11-09','fund',50);
    `);
    await previous.exec(await readFile(join(migrationRoot, migration, "migration.sql"), "utf8"));
    expect(
      (await previous.query('SELECT "inheritSalary" AS inherited FROM "MonthlyPlan" ORDER BY period')).rows,
    ).toEqual([{ inherited: false }, { inherited: true }, { inherited: false }]);
    expect(
      (await previous.query('SELECT label, amount::text AS amount, "movementId" FROM "SavingEntry"')).rows,
    ).toEqual([{ label: "Trip", amount: "50.00", movementId: null }]);
    expect((await previous.query('SELECT id FROM "WalletMovement"')).rows).toHaveLength(0);
    expect((await previous.query('SELECT id FROM "Category"')).rows).toHaveLength(10);
    await previous.exec(`UPDATE "User" SET "categoryAlerts" = 'hidden' WHERE id = 'upgrade'`);
    await previous.exec(await readFile(join(migrationRoot, "20270102000001_monthly_limits", "migration.sql"), "utf8"));
    await previous.exec(`INSERT INTO "User" (id,name,email,"updatedAt") VALUES ('fresh','Test','fresh@example.test',now())`);
    expect((await previous.query('SELECT "categoryAlerts", "categoryDisplay" FROM "User" ORDER BY id')).rows).toEqual([
      { categoryAlerts: "all", categoryDisplay: "expanded" }, { categoryAlerts: "hidden", categoryDisplay: "expanded" },
    ]);
    const insert = (id: string, warning: number) => previous.query(
      `INSERT INTO "MonthlyCategoryLimit" ("userId", period, "categoryId", "warningAt") VALUES ('upgrade','2026-11-01',$1,$2)`,
      [id, warning]);
    await expect(insert("fresh:default:food", 50)).rejects.toMatchObject({ code: "23503" });
    await expect(insert("upgrade:default:salary", 50)).rejects.toMatchObject({ code: "23503" });
    await expect(insert("upgrade:default:food", 100)).rejects.toMatchObject({ code: "23514" });
    await insert("upgrade:default:food", 50);
  } finally {
    await previous.close();
  }
});
