BEGIN;

CREATE TYPE "TelegramAiMode" AS ENUM ('OFF', 'SUPER_ADMIN_ONLY', 'ALL_USERS');

-- Preserve exactly what earlier audit entries meant. New entries record
-- the selected audience as well as the original on/off indicator.
ALTER TABLE "SystemEvent" ADD COLUMN "aiMode" "TelegramAiMode";
UPDATE "SystemEvent" SET "aiMode" = CASE WHEN "enabled"
  THEN 'ALL_USERS'::"TelegramAiMode" ELSE 'OFF'::"TelegramAiMode" END
  WHERE "kind" = 'AI';
ALTER TABLE "SystemEvent" ADD CONSTRAINT "SystemEvent_aiMode_check" CHECK (
  CASE WHEN "kind" = 'AI' THEN "aiMode" IS NOT NULL AND "enabled" = ("aiMode" <> 'OFF')
  ELSE "aiMode" IS NULL END
);

-- Narrow a previous global ON to the owner. Keep an explicit operator OFF
-- decision, but replace the old unconfigured default with owner-only access.
ALTER TABLE "SystemSettings" RENAME COLUMN "aiEnabled" TO "aiMode";
ALTER TABLE "SystemSettings" ALTER COLUMN "aiMode" DROP DEFAULT;
ALTER TABLE "SystemSettings" ALTER COLUMN "aiMode" TYPE "TelegramAiMode"
  USING CASE WHEN "aiMode" THEN 'SUPER_ADMIN_ONLY'::"TelegramAiMode" ELSE 'OFF'::"TelegramAiMode" END;
ALTER TABLE "SystemSettings" ALTER COLUMN "aiMode" SET DEFAULT 'SUPER_ADMIN_ONLY';
UPDATE "SystemSettings" SET "aiMode" = 'SUPER_ADMIN_ONLY'
  WHERE NOT EXISTS (SELECT 1 FROM "SystemEvent" WHERE "kind" = 'AI');

COMMIT;
