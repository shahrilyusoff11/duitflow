-- A prior permission to classify messages never enables conversation mode.
ALTER TABLE "User" ADD COLUMN "deepseekAssistantEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT "User_assistant_requires_chat" CHECK (NOT "deepseekAssistantEnabled" OR "deepseekChatEnabled");
