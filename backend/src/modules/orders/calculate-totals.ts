export type TotalsInput = {
  lines: { price: number; quantity: number }[];
  discount: number;
  delivery: number;
};

export type Totals = {
  subtotal: number;
  discount: number;
  delivery: number;
  total: number;
};

export function calculateTotals(input: TotalsInput): Totals {
  throw new Error(`not implemented: ${input.lines.length}`);
}
