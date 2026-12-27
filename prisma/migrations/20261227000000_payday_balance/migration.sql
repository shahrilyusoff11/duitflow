-- Optional, one row per owner. Existing plans and financial records stay intact.
CREATE TABLE "PaydayBalance" (
    "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "revision" UUID NOT NULL,
    "opening" DECIMAL(12,2),
    "reserved" DECIMAL(12,2),
    "startsOn" DATE NOT NULL,
    "payday" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaydayBalance_opening_check" CHECK ("opening" > 0 AND "opening" <= 10000000),
    CONSTRAINT "PaydayBalance_reserved_check" CHECK ("reserved" > 0 AND "reserved" <= 10000000),
    CONSTRAINT "PaydayBalance_dates_check" CHECK (
        "startsOn" >= DATE '2000-01-01' AND "payday" <= DATE '2100-12-31' AND "payday" > "startsOn"
    )
);
