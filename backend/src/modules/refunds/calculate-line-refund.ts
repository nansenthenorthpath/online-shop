export type RefundableLine = {
  paid: number;
  quantity: number;
  refundedQuantity: number;
};

export function calculateLineRefund(
  line: RefundableLine,
  quantity: number,
): number {
  throw new Error(`not implemented: ${line.paid}, ${quantity}`);
}
