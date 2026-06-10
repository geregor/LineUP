-- Fill existing NULL values before making columns non-nullable
UPDATE "users"
SET "preferred_day_start" = '09:00:00'::time
WHERE "preferred_day_start" IS NULL;

UPDATE "users"
SET "preferred_day_end" = '18:00:00'::time
WHERE "preferred_day_end" IS NULL;

-- Set column defaults and make non-nullable
ALTER TABLE "users"
  ALTER COLUMN "preferred_day_start" SET DEFAULT '09:00:00'::time,
  ALTER COLUMN "preferred_day_start" SET NOT NULL,
  ALTER COLUMN "preferred_day_end"   SET DEFAULT '18:00:00'::time,
  ALTER COLUMN "preferred_day_end"   SET NOT NULL;
