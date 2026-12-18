ALTER TABLE "promocode_usages"
  DROP CONSTRAINT "promocode_usages_within_limit",
  DROP CONSTRAINT "promocode_usages_max_positive",
  DROP COLUMN "max_uses",
  ADD CONSTRAINT "promocode_usages_count_not_negative" CHECK ("used_count" >= 0);
