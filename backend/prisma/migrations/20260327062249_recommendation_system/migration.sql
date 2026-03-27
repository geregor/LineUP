-- AlterTable
ALTER TABLE "public"."recommendations" ADD COLUMN     "action_payload" JSON,
ADD COLUMN     "impact" JSON,
ADD COLUMN     "target_date" TIMESTAMP(3);
