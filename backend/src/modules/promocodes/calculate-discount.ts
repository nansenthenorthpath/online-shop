export type DiscountRule =
  { type: 'PERCENT'; value: number } | { type: 'FIXED'; value: number };

export function calculateDiscount(
  eligibleSubtotal: number,
  rule: DiscountRule,
): number {
  if (!Number.isSafeInteger(eligibleSubtotal) || eligibleSubtotal < 0) {
    throw new RangeError('Subtotal must be a non-negative integer');
  }
  if (!Number.isSafeInteger(rule.value) || rule.value < 1) {
    throw new RangeError('Discount value must be a positive integer');
  }

  if (rule.type === 'FIXED') return Math.min(rule.value, eligibleSubtotal);

  if (rule.value > 100) throw new RangeError('Percent cannot exceed 100');
  return Number((BigInt(eligibleSubtotal) * BigInt(rule.value) + 50n) / 100n);
}
