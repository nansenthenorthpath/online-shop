export function allocateDiscount(
  lineTotals: number[],
  discount: number,
): number[] {
  const total = lineTotals.reduce((sum, line) => sum + BigInt(line), 0n);
  if (discount < 0 || BigInt(discount) > total) {
    throw new RangeError('Discount must be between 0 and the sum of lines');
  }
  if (discount === 0) return lineTotals.map(() => 0);

  const shares = lineTotals.map((line, index) => {
    const exact = BigInt(discount) * BigInt(line);
    return { index, amount: Number(exact / total), remainder: exact % total };
  });

  let left = discount - shares.reduce((sum, share) => sum + share.amount, 0);
  const byRemainder = [...shares].sort((a, b) =>
    a.remainder === b.remainder
      ? a.index - b.index
      : a.remainder > b.remainder
        ? -1
        : 1,
  );
  for (const share of byRemainder) {
    if (left === 0) break;
    share.amount += 1;
    left -= 1;
  }

  return shares.map((share) => share.amount);
}
