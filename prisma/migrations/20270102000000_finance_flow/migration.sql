ALTER TABLE "User" ADD "categoryAlerts" VARCHAR(10) NOT NULL DEFAULT 'exceeded'
  CHECK ("categoryAlerts" IN ('all','exceeded','hidden'));
ALTER TABLE "Category" ADD "icon" VARCHAR(24), ADD "colour" VARCHAR(12);
ALTER TABLE "FinancialAccount" ADD "snapshotOn" DATE, ADD "savingsOnly" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Transaction" ADD "inOpening" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TransactionUndo" ADD "inOpening" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "RecurringBill" ADD "variable" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "RecurringBill_id_userId_key" ON "RecurringBill" ("id", "userId");
CREATE TABLE "BillStatement" (
  "userId" TEXT NOT NULL, "billId" TEXT NOT NULL, "dueOn" DATE NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL CHECK ("amount" > 0),
  PRIMARY KEY ("userId","billId","dueOn"),
  FOREIGN KEY ("billId","userId") REFERENCES "RecurringBill" ("id","userId") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "WalletMovement_id_userId_key" ON "WalletMovement" ("id","userId");
CREATE TABLE "SavingEntry" (
  "id" UUID PRIMARY KEY, "userId" TEXT NOT NULL REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "goalId" TEXT, "label" VARCHAR(80) NOT NULL, "day" DATE NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL CHECK ("amount" > 0), "movementId" UUID UNIQUE,
  "reused" BOOLEAN NOT NULL DEFAULT false, "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("movementId", "userId"),
  FOREIGN KEY ("movementId","userId") REFERENCES "WalletMovement" ("id","userId")
);
CREATE INDEX "SavingEntry_userId_day_idx" ON "SavingEntry" ("userId","day");
-- Preserve prior fallback behaviour only for already integrated plans.
ALTER TABLE "MonthlyPlan" ADD "inheritSalary" BOOLEAN NOT NULL DEFAULT false;
UPDATE "MonthlyPlan" SET "inheritSalary" = true WHERE "integrated" AND "salary" IS NULL;

-- Prior deposits were aggregated by day. Preserve that granularity without
-- creating a wallet movement or copying a Telegram goal name.
INSERT INTO "SavingEntry" ("id","userId","day","goalId","amount","label")
SELECT gen_random_uuid(), s."userId", s.day, s."goalId", s.amount, COALESCE(g.name,'')
FROM "SavingDay" s LEFT JOIN "SavingsGoal" g ON g."userId"=s."userId" AND g.id=s."goalId"
WHERE s.amount > 0;
