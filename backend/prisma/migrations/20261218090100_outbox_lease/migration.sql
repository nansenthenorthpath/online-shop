ALTER TABLE "outbox_messages"
  ADD COLUMN "locked_until" TIMESTAMPTZ,
  ADD COLUMN "last_error" TEXT;

CREATE INDEX "outbox_messages_due_idx" ON "outbox_messages" ("next_attempt_at")
  WHERE "status" IN ('PENDING', 'PROCESSING');
