-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN "tags" VARCHAR(40)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(40)[] CHECK (cardinality("tags") <= 8);

-- AlterTable
ALTER TABLE "TransactionUndo" ADD COLUMN "tags" VARCHAR(40)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(40)[] CHECK (cardinality("tags") <= 8);

-- CreateTable
CREATE TABLE "Debt" (
    CHECK ("amount" > 0 AND "version" >= 0 AND ("dueOn" IS NULL OR "dueOn" >= "openedOn")),
    CHECK ("reminderConnectionId" IS NULL OR "dueOn" IS NOT NULL),
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "person" VARCHAR(60) NOT NULL,
    "note" VARCHAR(120) NOT NULL,
    "receivable" BOOLEAN NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "openedOn" DATE NOT NULL,
    "dueOn" DATE,
    "reminderConnectionId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Debt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DebtPayment" (
    CHECK ("amount" > 0),
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "debtId" TEXT NOT NULL,
    "paidOn" DATE NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DebtPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavingsGoal" (
    CHECK ("target" > 0 AND "monthly" > 0 AND "saved" > 0 AND "version" >= 0),
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "target" DECIMAL(12,2) NOT NULL,
    "saved" DECIMAL(12,2),
    "monthly" DECIMAL(12,2),
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SavingsGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalaryPlan" (
    CHECK ("salary" > 0 AND "payday" BETWEEN 1 AND 31 AND "version" >= 0),
    "userId" TEXT NOT NULL,
    "salary" DECIMAL(12,2) NOT NULL,
    "payday" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SalaryPlan_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "SalaryAllocation" (
    CHECK ("amount" > 0),
    "userId" TEXT NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "SalaryAllocation_pkey" PRIMARY KEY ("userId","name")
);

-- CreateIndex
CREATE INDEX "Debt_userId_dueOn_idx" ON "Debt"("userId", "dueOn");

-- CreateIndex
CREATE UNIQUE INDEX "Debt_id_userId_key" ON "Debt"("id", "userId");

-- CreateIndex
CREATE INDEX "DebtPayment_userId_debtId_idx" ON "DebtPayment"("userId", "debtId");

-- CreateIndex
CREATE UNIQUE INDEX "SavingsGoal_userId_name_key" ON "SavingsGoal"("userId", "name");

-- AddForeignKey
ALTER TABLE "Debt" ADD CONSTRAINT "Debt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DebtPayment" ADD CONSTRAINT "DebtPayment_debtId_userId_fkey" FOREIGN KEY ("debtId", "userId") REFERENCES "Debt"("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavingsGoal" ADD CONSTRAINT "SavingsGoal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryPlan" ADD CONSTRAINT "SalaryPlan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryAllocation" ADD CONSTRAINT "SalaryAllocation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "SalaryPlan"("userId") ON DELETE CASCADE ON UPDATE CASCADE;
