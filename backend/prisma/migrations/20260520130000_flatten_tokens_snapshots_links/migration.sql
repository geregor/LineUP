-- ============================================================
-- Flatten auth tokens into users
-- ============================================================

ALTER TABLE "users"
  ADD COLUMN "password_reset_token_hash"   VARCHAR(64),
  ADD COLUMN "password_reset_token_expiry" TIMESTAMPTZ,
  ADD COLUMN "verify_token_hash"           VARCHAR(64),
  ADD COLUMN "verify_token_expiry"         TIMESTAMPTZ;

CREATE INDEX "users_password_reset_token_hash_idx" ON "users"("password_reset_token_hash");
CREATE INDEX "users_verify_token_hash_idx" ON "users"("verify_token_hash");

DROP TABLE IF EXISTS "password_reset_tokens";
DROP TABLE IF EXISTS "email_verification_tokens";

-- ============================================================
-- Flatten schedule_snapshots into schedule_snapshot_items
-- ============================================================

-- Clear stale snapshot data before restructuring
DELETE FROM "schedule_snapshot_items";
DELETE FROM "schedule_snapshots";

ALTER TABLE "schedule_snapshot_items"
  DROP CONSTRAINT IF EXISTS "schedule_snapshot_items_snapshot_id_fkey",
  DROP COLUMN IF EXISTS "snapshot_id",
  ADD COLUMN "user_id"            UUID         NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN "snapshot_group_id"  UUID         NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN "created_by_action"  VARCHAR(64)  NOT NULL DEFAULT 'manual_snapshot',
  ADD COLUMN "snapshot_created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Remove temp defaults (values must be supplied by application)
ALTER TABLE "schedule_snapshot_items"
  ALTER COLUMN "user_id"             DROP DEFAULT,
  ALTER COLUMN "snapshot_group_id"   DROP DEFAULT,
  ALTER COLUMN "created_by_action"   DROP DEFAULT,
  ALTER COLUMN "snapshot_created_at" DROP DEFAULT;

DROP INDEX IF EXISTS "schedule_snapshot_items_snapshot_id_idx";
CREATE INDEX "schedule_snapshot_items_user_id_snapshot_group_id_idx"
  ON "schedule_snapshot_items"("user_id", "snapshot_group_id");

DROP TABLE IF EXISTS "schedule_snapshots";

-- ============================================================
-- Flatten google_calendar_event_links into tasks
-- ============================================================

ALTER TABLE "tasks"
  ADD COLUMN "google_event_id" VARCHAR(255),
  ADD COLUMN "google_imported" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "tasks_user_id_google_event_id_idx" ON "tasks"("user_id", "google_event_id");

DROP TABLE IF EXISTS "google_calendar_event_links";
