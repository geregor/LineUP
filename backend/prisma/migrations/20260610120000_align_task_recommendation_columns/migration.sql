-- Align physical database columns with the diploma database description.
ALTER TABLE "public"."tasks" RENAME COLUMN "preferred_start" TO "actual_start";
ALTER TABLE "public"."tasks" ADD COLUMN "actual_end" TIMESTAMP(3);

DROP INDEX IF EXISTS "public"."recommendations_user_id_is_applied_created_at_idx";
ALTER TABLE "public"."recommendations" RENAME COLUMN "is_applied" TO "status";
CREATE INDEX "recommendations_user_id_status_created_at_idx" ON "public"."recommendations"("user_id", "status", "created_at");