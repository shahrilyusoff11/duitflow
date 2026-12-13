-- Explicitly confirmed preferences belong to the current private Telegram link.
ALTER TABLE "TelegramConnection"
  ADD COLUMN "planningMemory" JSONB,
  ADD COLUMN "planningVersion" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "TelegramConnection_planningMemory_object" CHECK (
    "planningMemory" IS NULL OR jsonb_typeof("planningMemory") = 'object'
  );
