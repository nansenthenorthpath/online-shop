export type CartLine = { variantId: string; quantity: number };

export function mergeCarts(
  guest: CartLine[],
  user: CartLine[],
  stockByVariant: Record<string, number>,
): CartLine[] {
  throw new Error(
    `not implemented: ${guest.length}, ${user.length}, ${Object.keys(stockByVariant).length}`,
  );
}
