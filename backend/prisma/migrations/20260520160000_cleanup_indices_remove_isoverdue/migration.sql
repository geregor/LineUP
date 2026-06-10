-- Remove is_overdue column (now computed dynamically from deadline + status)
ALTER TABLE "tasks" DROP COLUMN "is_overdue";

-- Replace single deadline index with user-scoped composite index
DROP INDEX IF EXISTS "tasks_deadline_idx";
CREATE INDEX "tasks_user_id_deadline_idx" ON "tasks"("user_id", "deadline");

-- Remove redundant taskId index from task_dependencies
-- (covered by the unique index tasks_task_id_depends_on_id_key)
DROP INDEX IF EXISTS "task_dependencies_task_id_idx";

-- Add tagId index to task_tags for tag-based filtering
CREATE INDEX IF NOT EXISTS "task_tags_tag_id_idx" ON "task_tags"("tag_id");

-- Remove unused enum values buffer and break from EntryType
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "schedule_entries" WHERE "entry_type"::text IN ('buffer', 'break')) THEN
    RAISE EXCEPTION 'Cannot remove enum values: rows with buffer/break exist in schedule_entries';
  END IF;
  IF EXISTS (SELECT 1 FROM "schedule_snapshot_items" WHERE "entry_type"::text IN ('buffer', 'break')) THEN
    RAISE EXCEPTION 'Cannot remove enum values: rows with buffer/break exist in schedule_snapshot_items';
  END IF;
END $$;

ALTER TYPE "EntryType" RENAME TO "EntryType_old";
CREATE TYPE "EntryType" AS ENUM ('task', 'time_block');
ALTER TABLE "schedule_entries"
  ALTER COLUMN "entry_type" TYPE "EntryType" USING "entry_type"::text::"EntryType";
ALTER TABLE "schedule_snapshot_items"
  ALTER COLUMN "entry_type" TYPE "EntryType" USING "entry_type"::text::"EntryType";
DROP TYPE "EntryType_old";
