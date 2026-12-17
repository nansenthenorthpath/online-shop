-- DropIndex
DROP INDEX "webhook_events_event_id_key";

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "refunded_amount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "is_duplicate" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "refunds" ADD COLUMN     "payment_id" UUID;

-- CreateTable
CREATE TABLE "processed_webhook_events" (
    "event_id" TEXT NOT NULL,
    "processed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "processed_webhook_events_pkey" PRIMARY KEY ("event_id")
);

-- CreateTable
CREATE TABLE "promocode_usages" (
    "promocode_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "used_count" INTEGER NOT NULL DEFAULT 0,
    "max_uses" INTEGER NOT NULL,

    CONSTRAINT "promocode_usages_pkey" PRIMARY KEY ("promocode_id","email")
);

-- CreateIndex
CREATE INDEX "refunds_payment_id_idx" ON "refunds"("payment_id");

-- CreateIndex
CREATE INDEX "webhook_events_event_id_idx" ON "webhook_events"("event_id");

-- CreateIndex
CREATE INDEX "webhook_events_received_at_idx" ON "webhook_events"("received_at");

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promocode_usages" ADD CONSTRAINT "promocode_usages_promocode_id_fkey" FOREIGN KEY ("promocode_id") REFERENCES "promocodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;


DROP INDEX "payments_one_succeeded_per_order";

CREATE UNIQUE INDEX "payments_one_active_per_order" ON "payments" ("order_id")
  WHERE "status" IN ('PENDING', 'SUCCEEDED') AND NOT "is_duplicate";

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_refunded_within_total" CHECK ("refunded_amount" >= 0 AND "refunded_amount" <= "total");

ALTER TABLE "promocode_usages"
  ADD CONSTRAINT "promocode_usages_within_limit" CHECK ("used_count" >= 0 AND "used_count" <= "max_uses"),
  ADD CONSTRAINT "promocode_usages_max_positive" CHECK ("max_uses" > 0);
