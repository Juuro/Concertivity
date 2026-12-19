-- AlterTable
ALTER TABLE "paddle_webhook_event" ADD COLUMN "customerId" TEXT;

-- Backfill from stored payloads: events carry the customer in data.customer_id,
-- customer.* events carry it as data.id.
UPDATE "paddle_webhook_event"
SET "customerId" = COALESCE(
  "payload"->'data'->>'customer_id',
  CASE WHEN "eventType" LIKE 'customer.%' THEN "payload"->'data'->>'id' END
);

-- CreateIndex
CREATE INDEX "paddle_webhook_event_customerId_idx" ON "paddle_webhook_event"("customerId");
