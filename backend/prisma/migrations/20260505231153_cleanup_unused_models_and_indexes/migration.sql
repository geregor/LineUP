/*
  Warnings:

  - You are about to drop the column `related_recommendation_id` on the `notification_logs` table. All the data in the column will be lost.
  - You are about to drop the `load_metrics` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "public"."load_metrics" DROP CONSTRAINT "load_metrics_user_id_fkey";

-- DropForeignKey
ALTER TABLE "public"."notification_logs" DROP CONSTRAINT "notification_logs_related_recommendation_id_fkey";

-- DropIndex
DROP INDEX "public"."notification_logs_related_recommendation_id_idx";

-- AlterTable
ALTER TABLE "public"."notification_logs" DROP COLUMN "related_recommendation_id";

-- DropTable
DROP TABLE "public"."load_metrics";

-- DropEnum
DROP TYPE "public"."PeriodType";

-- CreateIndex
CREATE INDEX "notification_logs_user_id_channel_type_sent_at_idx" ON "public"."notification_logs"("user_id", "channel", "type", "sent_at");

-- CreateIndex
CREATE INDEX "tasks_parent_id_status_idx" ON "public"."tasks"("parent_id", "status");
