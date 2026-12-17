-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "access_token" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
ADD COLUMN     "paid_at" TIMESTAMPTZ;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "payment_url" TEXT;

-- AlterTable
ALTER TABLE "outbox_messages" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "next_attempt_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "orders_paid_at_idx" ON "orders"("paid_at");

