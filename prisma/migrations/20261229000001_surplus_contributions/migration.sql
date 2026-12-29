BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TABLE "SurplusContribution" (
  "userId" TEXT NOT NULL,
  "period" DATE NOT NULL CHECK (EXTRACT(DAY FROM "period") = 1),
  "revision" UUID NOT NULL,
  "goalId" TEXT CHECK (length("goalId") > 0),
  "amount" DECIMAL(12,2) NOT NULL CHECK ("amount" > 0),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("userId", "period", "revision"),
  FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
COMMIT;
