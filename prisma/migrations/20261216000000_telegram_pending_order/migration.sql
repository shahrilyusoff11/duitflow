-- Keep a per-link high-water mark even when /cancel found no active action.
ALTER TABLE "TelegramConnection"
  ADD COLUMN "pendingUpdateId" BIGINT,
  ADD COLUMN "pendingUpdatedAt" TIMESTAMPTZ(3),
  ADD CONSTRAINT "TelegramConnection_pending_order" CHECK (
    ("pendingUpdateId" IS NULL) = ("pendingUpdatedAt" IS NULL)
    AND "pendingUpdateId" >= 0
  );
