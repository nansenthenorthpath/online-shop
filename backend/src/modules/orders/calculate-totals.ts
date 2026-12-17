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

function assertInt(value: number, min: number, name: string) {
  if (!Number.isSafeInteger(value) || value < min) {
    throw new RangeError(`${name} must be an integer >= ${min}`);
  }
}

export function calculateTotals(input: TotalsInput): Totals {
  assertInt(input.discount, 0, 'discount');
  assertInt(input.delivery, 0, 'delivery');

  let subtotal = 0;
  for (const line of input.lines) {
    assertInt(line.price, 0, 'price');
    assertInt(line.quantity, 1, 'quantity');
    subtotal += line.price * line.quantity;
    assertInt(subtotal, 0, 'subtotal');
  }

  const discount = Math.min(input.discount, subtotal);
  const total = subtotal - discount + input.delivery;
  assertInt(total, 0, 'total');

  return { subtotal, discount, delivery: input.delivery, total };
}
