-- A line belongs to its owner's month even without a heading. Keep every
-- existing group, receipt, allocation, plan revision and source association.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "MonthlyItem"
  ADD COLUMN "saving" BOOLEAN,
  ALTER COLUMN "groupIndex" DROP NOT NULL,
  ADD CONSTRAINT "MonthlyItem_userId_period_fkey"
    FOREIGN KEY ("userId", "period") REFERENCES "MonthlyPlan"("userId", "period")
    ON DELETE CASCADE ON UPDATE CASCADE;

-- NULL lets rows written by the previous deployment during rollout keep
-- inheriting the group's type. The new editor writes an explicit value.
UPDATE "MonthlyItem" AS i SET "saving" = g."saving"
FROM "MonthlyGroup" AS g
WHERE i."userId" = g."userId"
  AND i."period" = g."period" AND i."groupIndex" = g."position";
COMMIT;
