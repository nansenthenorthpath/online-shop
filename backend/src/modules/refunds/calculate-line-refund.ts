export type RefundableLine = {
  paid: number;
  quantity: number;
  refundedQuantity: number;
};

export function calculateLineRefund(
  line: RefundableLine,
  quantity: number,
): number {
  if (
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    line.refundedQuantity + quantity > line.quantity
  ) {
    throw new RangeError('Invalid quantity to refund');
  }

  const upTo = (units: number) =>
    Number((BigInt(line.paid) * BigInt(units)) / BigInt(line.quantity));
  return upTo(line.refundedQuantity + quantity) - upTo(line.refundedQuantity);
}
