CREATE TYPE "TimeBlockAvailabilityMode" AS ENUM ('visual_only', 'blocks_time', 'allows_tasks');

ALTER TABLE "time_blocks"
ADD COLUMN "availability_mode" "TimeBlockAvailabilityMode" NOT NULL DEFAULT 'visual_only';

UPDATE "time_blocks"
SET "availability_mode" = CASE
  WHEN "is_fixed" = true AND "type" IN ('sleep', 'meeting', 'sport', 'other') THEN 'blocks_time'::"TimeBlockAvailabilityMode"
  ELSE 'visual_only'::"TimeBlockAvailabilityMode"
END;
