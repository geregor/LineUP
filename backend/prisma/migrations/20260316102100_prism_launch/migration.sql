-- CreateEnum
CREATE TYPE "public"."TaskStatus" AS ENUM ('pending', 'scheduled', 'in_progress', 'done', 'cancelled');

-- CreateEnum
CREATE TYPE "public"."TimeBlockType" AS ENUM ('sleep', 'work', 'study', 'meeting', 'personal', 'sport', 'other');

-- CreateEnum
CREATE TYPE "public"."EntryType" AS ENUM ('task', 'time_block', 'buffer', 'break');

-- CreateEnum
CREATE TYPE "public"."EntryStatus" AS ENUM ('planned', 'moved', 'done', 'skipped');

-- CreateEnum
CREATE TYPE "public"."EntrySource" AS ENUM ('manual', 'system', 'recommendation');

-- CreateEnum
CREATE TYPE "public"."PeriodType" AS ENUM ('day', 'week');

-- CreateEnum
CREATE TYPE "public"."RecommendationType" AS ENUM ('move_task', 'split_task', 'add_buffer', 'reduce_load', 'reschedule_day');

-- CreateEnum
CREATE TYPE "public"."NotificationChannel" AS ENUM ('in_app', 'push', 'email');

-- CreateEnum
CREATE TYPE "public"."NotificationType" AS ENUM ('deadline_reminder', 'overload_warning', 'schedule_changed', 'recommendation_ready');

-- CreateEnum
CREATE TYPE "public"."NotificationStatus" AS ENUM ('queued', 'sent', 'failed', 'cancelled');

-- CreateTable
CREATE TABLE "public"."users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Europe/Moscow',
    "notifications_enabled" BOOLEAN NOT NULL DEFAULT true,
    "preferred_day_start" TIME(0),
    "preferred_day_end" TIME(0),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."tasks" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "deadline" TIMESTAMP(3),
    "duration_min" INTEGER NOT NULL,
    "priority" SMALLINT NOT NULL DEFAULT 3,
    "complexity" SMALLINT NOT NULL DEFAULT 3,
    "status" "public"."TaskStatus" NOT NULL DEFAULT 'pending',
    "is_split_allowed" BOOLEAN NOT NULL DEFAULT false,
    "scheduled_minutes" INTEGER NOT NULL DEFAULT 0,
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."time_blocks" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "type" "public"."TimeBlockType" NOT NULL,
    "start_time" TIMESTAMP(3) NOT NULL,
    "end_time" TIMESTAMP(3) NOT NULL,
    "repeat_rule" VARCHAR(128),
    "is_fixed" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "time_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."schedule_entries" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "task_id" UUID,
    "time_block_id" UUID,
    "entry_type" "public"."EntryType" NOT NULL,
    "start_time" TIMESTAMP(3) NOT NULL,
    "end_time" TIMESTAMP(3) NOT NULL,
    "status" "public"."EntryStatus" NOT NULL DEFAULT 'planned',
    "source" "public"."EntrySource" NOT NULL DEFAULT 'system',
    "is_locked" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "schedule_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."load_metrics" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "period_type" "public"."PeriodType" NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "total_minutes" INTEGER NOT NULL,
    "busy_minutes" INTEGER NOT NULL,
    "free_minutes" INTEGER NOT NULL,
    "task_minutes" INTEGER NOT NULL,
    "fixed_minutes" INTEGER NOT NULL,
    "load_index" DECIMAL(5,2) NOT NULL,
    "overload_risk" DECIMAL(5,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "load_metrics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."recommendations" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "task_id" UUID,
    "type" "public"."RecommendationType" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL,
    "reason" TEXT,
    "priority" SMALLINT NOT NULL DEFAULT 3,
    "is_applied" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "applied_at" TIMESTAMP(3),

    CONSTRAINT "recommendations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."notification_logs" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "related_task_id" UUID,
    "related_recommendation_id" UUID,
    "channel" "public"."NotificationChannel" NOT NULL,
    "type" "public"."NotificationType" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "message" TEXT NOT NULL,
    "status" "public"."NotificationStatus" NOT NULL DEFAULT 'queued',
    "scheduled_at" TIMESTAMP(3),
    "error_message" TEXT,
    "read_at" TIMESTAMP(3),
    "sent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "public"."users"("email");

-- CreateIndex
CREATE INDEX "tasks_user_id_status_idx" ON "public"."tasks"("user_id", "status");

-- CreateIndex
CREATE INDEX "tasks_deadline_idx" ON "public"."tasks"("deadline");

-- CreateIndex
CREATE INDEX "time_blocks_user_id_start_time_end_time_idx" ON "public"."time_blocks"("user_id", "start_time", "end_time");

-- CreateIndex
CREATE INDEX "schedule_entries_user_id_start_time_end_time_idx" ON "public"."schedule_entries"("user_id", "start_time", "end_time");

-- CreateIndex
CREATE INDEX "schedule_entries_task_id_idx" ON "public"."schedule_entries"("task_id");

-- CreateIndex
CREATE INDEX "schedule_entries_time_block_id_idx" ON "public"."schedule_entries"("time_block_id");

-- CreateIndex
CREATE INDEX "load_metrics_user_id_period_type_period_start_idx" ON "public"."load_metrics"("user_id", "period_type", "period_start");

-- CreateIndex
CREATE INDEX "recommendations_user_id_is_applied_created_at_idx" ON "public"."recommendations"("user_id", "is_applied", "created_at");

-- CreateIndex
CREATE INDEX "notification_logs_user_id_status_created_at_idx" ON "public"."notification_logs"("user_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "notification_logs_related_task_id_idx" ON "public"."notification_logs"("related_task_id");

-- CreateIndex
CREATE INDEX "notification_logs_related_recommendation_id_idx" ON "public"."notification_logs"("related_recommendation_id");

-- AddForeignKey
ALTER TABLE "public"."tasks" ADD CONSTRAINT "tasks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."time_blocks" ADD CONSTRAINT "time_blocks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."schedule_entries" ADD CONSTRAINT "schedule_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."schedule_entries" ADD CONSTRAINT "schedule_entries_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."schedule_entries" ADD CONSTRAINT "schedule_entries_time_block_id_fkey" FOREIGN KEY ("time_block_id") REFERENCES "public"."time_blocks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."load_metrics" ADD CONSTRAINT "load_metrics_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."recommendations" ADD CONSTRAINT "recommendations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."recommendations" ADD CONSTRAINT "recommendations_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."notification_logs" ADD CONSTRAINT "notification_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."notification_logs" ADD CONSTRAINT "notification_logs_related_task_id_fkey" FOREIGN KEY ("related_task_id") REFERENCES "public"."tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."notification_logs" ADD CONSTRAINT "notification_logs_related_recommendation_id_fkey" FOREIGN KEY ("related_recommendation_id") REFERENCES "public"."recommendations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
