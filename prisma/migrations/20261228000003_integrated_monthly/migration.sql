-- Existing monthly notes remain manual. No existing entries are posted or copied.
BEGIN;
ALTER TABLE "MonthlyPlan" ADD COLUMN "integrated" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "MonthlyItem"
  ADD COLUMN "linkKind" VARCHAR(12),
  ADD COLUMN "linkId" TEXT,
  ADD CONSTRAINT "MonthlyItem_link_check" CHECK (
    ("linkKind" IS NULL AND "linkId" IS NULL) OR
    ("linkKind" IS NOT NULL AND "linkId" IS NOT NULL AND
     "linkKind" IN ('category','bill','debt','goal') AND length("linkId") BETWEEN 1 AND 100)
  ),
  ADD CONSTRAINT "MonthlyItem_userId_period_linkKind_linkId_key" UNIQUE ("userId","period","linkKind","linkId");

CREATE TABLE "MonthlySaving" (
    "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "period" DATE NOT NULL CHECK ("period" BETWEEN DATE '2000-01-01' AND DATE '2100-12-01'
                                AND EXTRACT(DAY FROM "period") = 1),
    "goalId" TEXT NOT NULL CHECK (length("goalId") BETWEEN 1 AND 100),
    "amount" DECIMAL(12,2) NOT NULL CHECK ("amount" > 0),
    PRIMARY KEY ("userId", "period", "goalId")
);
COMMIT;
