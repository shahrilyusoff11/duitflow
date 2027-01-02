-- Existing alert choices are preserved. List visibility is independent.
ALTER TABLE "User"
  ALTER COLUMN "categoryAlerts" SET DEFAULT 'all',
  ADD COLUMN "categoryDisplay" VARCHAR(10) NOT NULL DEFAULT 'expanded'
    CHECK ("categoryDisplay" IN ('expanded', 'collapsed', 'hidden'));

CREATE TABLE "MonthlyCategoryLimit" (
  "userId" TEXT NOT NULL,
  "period" DATE NOT NULL,
  "categoryId" TEXT NOT NULL,
  "categoryType" "TransactionType" NOT NULL DEFAULT 'EXPENSE' CHECK ("categoryType" = 'EXPENSE'),
  "limitAmount" DECIMAL(12,2) CHECK ("limitAmount" > 0 AND "limitAmount" <= 10000000),
  "warningAt" INTEGER NOT NULL DEFAULT 80 CHECK ("warningAt" BETWEEN 1 AND 99),
  PRIMARY KEY ("userId", "period", "categoryId"),
  FOREIGN KEY ("userId", "period") REFERENCES "MonthlyPlan" ("userId", "period")
    ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY ("categoryId", "userId", "categoryType") REFERENCES "Category" ("id", "userId", "transactionType")
    ON DELETE CASCADE ON UPDATE RESTRICT
);
