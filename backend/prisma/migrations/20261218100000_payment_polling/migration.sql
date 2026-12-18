ALTER TABLE "payments" ADD COLUMN "next_check_at" TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX "payments_poll_idx" ON "payments" ("next_check_at")
  WHERE "status" = 'PENDING' AND "provider_id" IS NOT NULL;
