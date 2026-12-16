-- Existing connections must explicitly opt in through a confirmed proposal.
ALTER TABLE "TelegramConnection" ADD COLUMN "spendingAlerts" BOOLEAN NOT NULL DEFAULT false;
