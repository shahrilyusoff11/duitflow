BEGIN;

ALTER TABLE "User"
  ADD COLUMN "suspended" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "accessVersion" INTEGER NOT NULL DEFAULT 0 CHECK ("accessVersion" >= 0);

CREATE TABLE "SystemSettings" (
  "id" INTEGER PRIMARY KEY DEFAULT 1 CHECK ("id" = 1),
  "version" INTEGER NOT NULL DEFAULT 0 CHECK ("version" >= 0),
  "aiEnabled" BOOLEAN NOT NULL DEFAULT false,
  "telegramEnabled" BOOLEAN NOT NULL DEFAULT true,
  "signupEnabled" BOOLEAN NOT NULL DEFAULT true,
  "maintenance" BOOLEAN NOT NULL DEFAULT false,
  "announcement" VARCHAR(400) NOT NULL DEFAULT ''
);
INSERT INTO "SystemSettings" DEFAULT VALUES;

CREATE TYPE "SystemEventKind" AS ENUM (
  'AI','TELEGRAM','SIGNUP','MAINTENANCE','ANNOUNCEMENT','SUSPEND','RESTORE','REVOKE',
  'AI_TIMEOUT','AI_UNAVAILABLE','AI_INVALID','WEBHOOK_FAILED','DELIVERY_FAILED','AUTH_FAILED'
);
CREATE TABLE "SystemEvent" (
  "id" TEXT PRIMARY KEY,
  "kind" "SystemEventKind" NOT NULL,
  "actorId" TEXT,
  "targetId" TEXT,
  "enabled" BOOLEAN,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (CASE
    WHEN "kind" IN ('SUSPEND','RESTORE','REVOKE') THEN
      "actorId" IS NOT NULL AND "targetId" IS NOT NULL AND "actorId" <> "targetId" AND "enabled" IS NULL
    WHEN "kind" IN ('AI','TELEGRAM','SIGNUP','MAINTENANCE','ANNOUNCEMENT') THEN
      "actorId" IS NOT NULL AND "targetId" IS NULL AND "enabled" IS NOT NULL
    ELSE "actorId" IS NULL AND "targetId" IS NULL AND "enabled" IS NULL
  END)
);
CREATE INDEX "SystemEvent_createdAt_id_idx" ON "SystemEvent" ("createdAt", "id");

-- Enforce at insertion, including OAuth callbacks already in flight. Leave the
-- existing AFTER INSERT category trigger and the adapter transaction intact.
CREATE FUNCTION "checkSignupOpen"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM "SystemSettings" WHERE "id" = 1 AND "signupEnabled" AND NOT "maintenance" FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SIGNUP_CLOSED'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "checkSignupOpen" BEFORE INSERT ON "User"
  FOR EACH ROW EXECUTE FUNCTION "checkSignupOpen"();

-- Serialize sign-in against suspension and session revocation.
CREATE FUNCTION "checkSessionAccess"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM "User" WHERE "id" = NEW."userId" AND NOT "suspended" FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SESSION_DENIED'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "checkSessionAccess" BEFORE INSERT ON "Session"
  FOR EACH ROW EXECUTE FUNCTION "checkSessionAccess"();

COMMIT;
