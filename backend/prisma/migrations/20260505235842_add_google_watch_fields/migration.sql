-- AlterTable
ALTER TABLE "public"."google_integrations" ADD COLUMN     "watch_channel_id" VARCHAR(255),
ADD COLUMN     "watch_expiry" TIMESTAMP(3),
ADD COLUMN     "watch_resource_id" VARCHAR(255);

-- CreateIndex
CREATE INDEX "google_integrations_watch_channel_id_idx" ON "public"."google_integrations"("watch_channel_id");
