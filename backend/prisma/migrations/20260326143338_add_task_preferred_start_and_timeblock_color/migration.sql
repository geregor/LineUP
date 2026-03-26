-- AlterTable
ALTER TABLE "public"."tasks" ADD COLUMN     "preferred_start" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "public"."time_blocks" ADD COLUMN     "color" VARCHAR(32);
