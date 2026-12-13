-- Neither existing AI permission authorizes free-text processing.
ALTER TABLE "User" ADD COLUMN "deepseekFreeChatEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT "User_free_chat_requires_assistant" CHECK (NOT "deepseekFreeChatEnabled" OR "deepseekAssistantEnabled");

ALTER TABLE "TelegramConnection"
  ADD COLUMN "dialogue" TEXT,
  ADD COLUMN "dialogueExpiresAt" TIMESTAMPTZ(3),
  ADD COLUMN "dialogueUpdateId" BIGINT;
CREATE INDEX "TelegramConnection_dialogueExpiresAt_idx" ON "TelegramConnection" ("dialogueExpiresAt");
