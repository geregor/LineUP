-- CreateTable
CREATE TABLE "public"."schedule_snapshots" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_by_action" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "schedule_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."schedule_snapshot_items" (
    "id" UUID NOT NULL,
    "snapshot_id" UUID NOT NULL,
    "task_id" UUID,
    "time_block_id" UUID,
    "entry_type" "public"."EntryType" NOT NULL,
    "start_time" TIMESTAMP(3) NOT NULL,
    "end_time" TIMESTAMP(3) NOT NULL,
    "status" "public"."EntryStatus" NOT NULL DEFAULT 'planned',
    "source" "public"."EntrySource" NOT NULL DEFAULT 'system',
    "is_locked" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "schedule_snapshot_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "schedule_snapshots_user_id_created_at_idx" ON "public"."schedule_snapshots"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "schedule_snapshot_items_snapshot_id_idx" ON "public"."schedule_snapshot_items"("snapshot_id");

-- AddForeignKey
ALTER TABLE "public"."schedule_snapshots" ADD CONSTRAINT "schedule_snapshots_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."schedule_snapshot_items" ADD CONSTRAINT "schedule_snapshot_items_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "public"."schedule_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;
