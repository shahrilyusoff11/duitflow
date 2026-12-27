-- Additive. Calendar plans and their checklist do not post to the ledger.
BEGIN;
CREATE TABLE "MonthlyPlan" (
    "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "period" DATE NOT NULL CHECK ("period" BETWEEN DATE '2000-01-01' AND DATE '2100-12-01'
                                AND EXTRACT(DAY FROM "period") = 1),
    "salary" DECIMAL(12,2) CHECK ("salary" > 0 AND "salary" <= 10000000),
    "revision" UUID NOT NULL,
    PRIMARY KEY ("userId", "period")
);

CREATE TABLE "MonthlyGroup" (
    "userId" TEXT NOT NULL,
    "period" DATE NOT NULL,
    "position" INTEGER NOT NULL CHECK ("position" BETWEEN 0 AND 39),
    "name" VARCHAR(100) NOT NULL CHECK (length(trim("name")) > 0),
    "saving" BOOLEAN NOT NULL,
    "categoryId" TEXT,
    "type" "TransactionType" NOT NULL DEFAULT 'EXPENSE' CHECK ("type" = 'EXPENSE'),
    PRIMARY KEY ("userId", "period", "position"),
    UNIQUE ("userId", "period", "categoryId"),
    CHECK (NOT "saving" OR "categoryId" IS NULL),
    FOREIGN KEY ("userId", "period") REFERENCES "MonthlyPlan"("userId", "period")
      ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY ("categoryId", "userId", "type") REFERENCES "Category"("id", "userId", "transactionType")
      ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE "MonthlyItem" (
    "userId" TEXT NOT NULL,
    "period" DATE NOT NULL,
    "groupIndex" INTEGER NOT NULL,
    "position" INTEGER NOT NULL CHECK ("position" BETWEEN 0 AND 199),
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL CHECK (length(trim("name")) > 0),
    "amount" DECIMAL(12,2) NOT NULL CHECK ("amount" > 0 AND "amount" <= 10000000),
    "paid" BOOLEAN NOT NULL,
    "receiptId" TEXT,
    PRIMARY KEY ("userId", "period", "id"),
    UNIQUE ("userId", "receiptId"),
    FOREIGN KEY ("userId", "period", "groupIndex") REFERENCES "MonthlyGroup"("userId", "period", "position")
      ON DELETE CASCADE ON UPDATE CASCADE
);
COMMIT;
