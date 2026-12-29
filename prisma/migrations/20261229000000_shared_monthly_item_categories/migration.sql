-- Expense categories can fund multiple rows. Bills, debts and goals still
-- identify an individual source and may only be linked once per month.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE UNIQUE INDEX "MonthlyItem_unique_individual_source"
  ON "MonthlyItem" ("userId", "period", "linkKind", "linkId")
  WHERE "linkKind" IN ('bill', 'debt', 'goal');
ALTER TABLE "MonthlyItem" DROP CONSTRAINT "MonthlyItem_userId_period_linkKind_linkId_key";
COMMIT;
