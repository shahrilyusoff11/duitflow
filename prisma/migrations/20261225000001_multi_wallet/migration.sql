-- AlterTable
ALTER TABLE "User" ADD COLUMN     "walletVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "walletsEnabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "financialAccountId" TEXT;

-- AlterTable
ALTER TABLE "TransactionUndo" ADD COLUMN     "financialAccountId" TEXT;

-- AlterTable
ALTER TABLE "Debt" ADD COLUMN     "financialAccountId" TEXT;

-- AlterTable
ALTER TABLE "DebtPayment" ADD COLUMN     "financialAccountId" TEXT;

-- AlterTable
ALTER TABLE "SavingsGoal" ADD COLUMN     "financialAccountId" TEXT;

-- AlterTable
ALTER TABLE "SalaryAllocation" ADD COLUMN     "financialAccountId" TEXT;

-- AlterTable
ALTER TABLE "RecurringBill" ADD COLUMN     "financialAccountId" TEXT;

-- CreateTable
CREATE TABLE "FinancialAccount" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "kind" VARCHAR(12) NOT NULL,
    "opening" DECIMAL(12,2),
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CHECK ("opening" IS NULL OR "opening" > 0),
    CHECK ("kind" IN ('BANK', 'CASH', 'EWALLET', 'OTHER')),
    CONSTRAINT "FinancialAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WalletMovement" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "fromId" TEXT,
    "toId" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "note" VARCHAR(120) NOT NULL,
    "occurredOn" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CHECK ("amount" > 0 AND "fromId" IS DISTINCT FROM "toId"),
    CONSTRAINT "WalletMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FinancialAccount_id_userId_key" ON "FinancialAccount"("id", "userId");
CREATE UNIQUE INDEX "FinancialAccount_one_default" ON "FinancialAccount"("userId") WHERE "isDefault";

-- CreateIndex
CREATE UNIQUE INDEX "FinancialAccount_userId_name_key" ON "FinancialAccount"("userId", "name");

-- CreateIndex
CREATE INDEX "WalletMovement_userId_occurredOn_idx" ON "WalletMovement"("userId", "occurredOn");

-- CreateIndex
CREATE INDEX "Transaction_userId_financialAccountId_occurredOn_idx" ON "Transaction"("userId", "financialAccountId", "occurredOn");

-- AddForeignKey
ALTER TABLE "FinancialAccount" ADD CONSTRAINT "FinancialAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletMovement" ADD CONSTRAINT "WalletMovement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletMovement" ADD CONSTRAINT "WalletMovement_fromId_userId_fkey" FOREIGN KEY ("fromId", "userId") REFERENCES "FinancialAccount"("id", "userId") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "WalletMovement" ADD CONSTRAINT "WalletMovement_toId_userId_fkey" FOREIGN KEY ("toId", "userId") REFERENCES "FinancialAccount"("id", "userId") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_financialAccountId_userId_fkey" FOREIGN KEY ("financialAccountId", "userId") REFERENCES "FinancialAccount"("id", "userId") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "TransactionUndo" ADD CONSTRAINT "TransactionUndo_financialAccountId_userId_fkey" FOREIGN KEY ("financialAccountId", "userId") REFERENCES "FinancialAccount"("id", "userId") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Debt" ADD CONSTRAINT "Debt_financialAccountId_userId_fkey" FOREIGN KEY ("financialAccountId", "userId") REFERENCES "FinancialAccount"("id", "userId") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "DebtPayment" ADD CONSTRAINT "DebtPayment_financialAccountId_userId_fkey" FOREIGN KEY ("financialAccountId", "userId") REFERENCES "FinancialAccount"("id", "userId") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "SavingsGoal" ADD CONSTRAINT "SavingsGoal_financialAccountId_userId_fkey" FOREIGN KEY ("financialAccountId", "userId") REFERENCES "FinancialAccount"("id", "userId") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "SalaryAllocation" ADD CONSTRAINT "SalaryAllocation_financialAccountId_userId_fkey" FOREIGN KEY ("financialAccountId", "userId") REFERENCES "FinancialAccount"("id", "userId") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "RecurringBill" ADD CONSTRAINT "RecurringBill_financialAccountId_userId_fkey" FOREIGN KEY ("financialAccountId", "userId") REFERENCES "FinancialAccount"("id", "userId") ON DELETE NO ACTION ON UPDATE NO ACTION;
