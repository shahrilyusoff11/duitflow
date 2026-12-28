-- Additive only. NULL settlement = legacy full payment. Do not rewrite ledger history.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "MonthlyItem" ADD COLUMN "spendingType" VARCHAR(10)
  CHECK ("spendingType" IN ('fixed','flexible'));
ALTER TABLE "MonthlyPlan" ADD COLUMN "closeChoice" VARCHAR(8), ADD COLUMN "closeAmount" DECIMAL(12,2),
  ADD CONSTRAINT "MonthlyPlan_close_check" CHECK (
    ("closeChoice" IS NULL AND "closeAmount" IS NULL) OR
    ("closeChoice" IS NOT NULL AND "closeChoice" IN ('carry','save','free')
      AND "closeAmount" IS NOT NULL AND "closeAmount" >= 0 AND integrated));
ALTER TABLE "Transaction" ADD COLUMN "billSettlement" VARCHAR(12),
  ADD COLUMN "billPreviousAmount" DECIMAL(12,2),
  ADD CONSTRAINT "Transaction_settlement_check" CHECK (
    ("billSettlement" IS NULL OR ("billId" IS NOT NULL AND "billSettlement" IN ('full','partial','discount','permanent','other')))
    AND (("billPreviousAmount" IS NULL AND "billSettlement" IS DISTINCT FROM 'permanent') OR
      ("billPreviousAmount" IS NOT NULL AND "billPreviousAmount" > 0 AND "billSettlement" IS NOT DISTINCT FROM 'permanent')));
ALTER TABLE "TransactionUndo" ADD COLUMN "billSettlement" VARCHAR(12),
  ADD COLUMN "billPreviousAmount" DECIMAL(12,2),
  ADD CONSTRAINT "TransactionUndo_settlement_check" CHECK (
    ("billSettlement" IS NULL OR ("billId" IS NOT NULL AND "billSettlement" IN ('full','partial','discount','permanent','other')))
    AND (("billPreviousAmount" IS NULL AND "billSettlement" IS DISTINCT FROM 'permanent') OR
      ("billPreviousAmount" IS NOT NULL AND "billPreviousAmount" > 0 AND "billSettlement" IS NOT DISTINCT FROM 'permanent')));
CREATE INDEX "Transaction_bill_period" ON "Transaction" ("userId","billDueOn","billId") WHERE "billId" IS NOT NULL;
COMMIT;
