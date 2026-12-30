BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "MonthlyPlan"
  ADD COLUMN "cycleStart" DATE,
  ADD COLUMN "cycleEnd" DATE,
  ADD CONSTRAINT "MonthlyPlan_cycle_dates" CHECK (
    ("cycleStart" IS NULL AND "cycleEnd" IS NULL) OR
    ("cycleStart" IS NOT NULL AND "cycleEnd" IS NOT NULL
      AND "cycleStart" >= DATE '2000-01-01' AND "cycleEnd" <= DATE '2100-12-31'
      AND "cycleStart" < "cycleEnd"
      AND "cycleStart" < "period" + INTERVAL '1 month' AND "cycleEnd" > "period")
  );

CREATE TABLE "SavingDay" (
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "day" DATE NOT NULL CHECK ("day" BETWEEN DATE '2000-01-01' AND DATE '2100-12-31'),
  "goalId" TEXT NOT NULL CHECK (length("goalId") BETWEEN 1 AND 100),
  "amount" DECIMAL(12,2) NOT NULL CHECK ("amount" > 0),
  PRIMARY KEY ("userId", "day", "goalId")
);
COMMIT;
