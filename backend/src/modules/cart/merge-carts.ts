export type CartLine = { variantId: string; quantity: number };

export function mergeCarts(
  guest: CartLine[],
  user: CartLine[],
  stockByVariant: Record<string, number>,
): CartLine[] {
  const totals = new Map<string, number>();
  for (const { variantId, quantity } of [...user, ...guest]) {
    totals.set(variantId, (totals.get(variantId) ?? 0) + quantity);
  }

  return [...totals]
    .map(([variantId, quantity]) => ({
      variantId,
      quantity: Math.min(quantity, stockByVariant[variantId] ?? 0),
    }))
    .filter((line) => line.quantity > 0);
}
