-- Public store contact details and per-governorate delivery fees (editable in admin settings).
ALTER TABLE "store_settings" ADD COLUMN "phone" TEXT NOT NULL DEFAULT '';
ALTER TABLE "store_settings" ADD COLUMN "email" TEXT NOT NULL DEFAULT '';
ALTER TABLE "store_settings" ADD COLUMN "address" TEXT NOT NULL DEFAULT '';
ALTER TABLE "store_settings" ADD COLUMN "delivery_zones" JSONB;
