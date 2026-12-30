BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TABLE "PaydayDecision" (
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "revision" UUID NOT NULL,
  "payday" DATE NOT NULL CHECK ("payday" BETWEEN DATE '2000-01-02' AND DATE '2100-12-31'),
  "choice" VARCHAR(6) NOT NULL CHECK ("choice" IN ('budget', 'goal', 'wallet')),
  "amount" DECIMAL(12,2) NOT NULL CHECK ("amount" > 0),
  "includedIncome" DECIMAL(12,2) CHECK (
    "includedIncome" IS NULL OR ("choice" = 'budget' AND "includedIncome" > 0 AND "includedIncome" <= "amount")
  ),
  -- Forget the link to a cleared Telegram goal without reopening the decision.
  "goalId" TEXT CHECK ("goalId" IS NULL OR ("choice" = 'goal' AND length("goalId") > 0)),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("userId", "revision")
);
CREATE INDEX "PaydayDecision_userId_payday_idx" ON "PaydayDecision" ("userId", "payday");
COMMIT;
