-- CreateTable
CREATE TABLE "public"."google_integrations" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "google_email" VARCHAR(255) NOT NULL,
    "google_subject" VARCHAR(255) NOT NULL,
    "access_token" TEXT NOT NULL,
    "refresh_token" TEXT NOT NULL,
    "token_expiry_date" TIMESTAMP(3) NOT NULL,
    "calendar_id" VARCHAR(255) NOT NULL DEFAULT 'primary',
    "is_calendar_connected" BOOLEAN NOT NULL DEFAULT true,
    "last_synced_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "google_integrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."google_calendar_event_links" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "source_type" VARCHAR(64) NOT NULL,
    "source_id" UUID NOT NULL,
    "google_event_id" VARCHAR(255) NOT NULL,
    "calendar_id" VARCHAR(255) NOT NULL,
    "last_synced_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "google_calendar_event_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "google_integrations_user_id_key" ON "public"."google_integrations"("user_id");

-- CreateIndex
CREATE INDEX "google_integrations_google_email_idx" ON "public"."google_integrations"("google_email");

-- CreateIndex
CREATE INDEX "google_calendar_event_links_user_id_source_type_idx" ON "public"."google_calendar_event_links"("user_id", "source_type");

-- CreateIndex
CREATE UNIQUE INDEX "google_calendar_event_links_source_type_source_id_key" ON "public"."google_calendar_event_links"("source_type", "source_id");

-- AddForeignKey
ALTER TABLE "public"."google_integrations" ADD CONSTRAINT "google_integrations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."google_calendar_event_links" ADD CONSTRAINT "google_calendar_event_links_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
