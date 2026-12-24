-- No category FK here. A deleted record must not prevent category removal.
-- Restoration rechecks ownership, category type and the live bill revision.
CREATE TABLE "TransactionUndo" (
  "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "token" UUID NOT NULL UNIQUE,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "id" TEXT NOT NULL,
  "categoryId" TEXT NOT NULL,
  "type" "TransactionType" NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL CHECK ("amount" > 0),
  "description" VARCHAR(500) NOT NULL,
  "occurredOn" DATE NOT NULL,
  "source" "TransactionSource" NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  "billId" TEXT,
  "billDueOn" DATE,
  "billPaidVersion" INTEGER,
  "paymentTrackingKnown" BOOLEAN NOT NULL
);
CREATE INDEX "TransactionUndo_expiresAt_idx" ON "TransactionUndo" ("expiresAt");
