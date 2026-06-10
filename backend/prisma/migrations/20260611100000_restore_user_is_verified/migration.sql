ALTER TABLE "public"."users" ADD COLUMN IF NOT EXISTS "is_verified" BOOLEAN NOT NULL DEFAULT false;

UPDATE "public"."users"
SET "is_verified" = true
WHERE "verify_token_hash" IS NULL;
