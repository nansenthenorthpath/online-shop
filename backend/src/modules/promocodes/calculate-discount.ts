export type DiscountRule =
  | { type: 'PERCENT'; value: number }
  | { type: 'FIXED'; value: number };

export function calculateDiscount(
  eligibleSubtotal: number,
  rule: DiscountRule,
): number {
  throw new Error(`not implemented: ${eligibleSubtotal}, ${rule.type}`);
}
