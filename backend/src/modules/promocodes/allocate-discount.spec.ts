import { allocateDiscount } from './allocate-discount';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('allocateDiscount (amounts in kopecks)', () => {
  it('splits 10.00 over three lines of 33.33', () => {
    const lines = [3333, 3333, 3333];
    const parts = allocateDiscount(lines, 1000);

    expect(parts).toHaveLength(3);
    expect(sum(parts)).toBe(1000);
    expect(sum(lines) - sum(parts)).toBe(8999);
    expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
  });

  it.each([
    [[10000], 999, [999]],
    [[5000, 5000], 0, [0, 0]],
    [[7500, 2500], 1000, [750, 250]],
    [[100, 200], 300, [100, 200]],
    [[0, 1000], 500, [0, 500]],
  ])('%j with discount %i -> %j', (lines, discount, expected) => {
    expect(allocateDiscount(lines, discount)).toEqual(expected);
  });

  it('keeps the invariants on 5000 generated orders', () => {
    let seed = 42;
    const rand = (max: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % max;
    };

    for (let i = 0; i < 5000; i++) {
      const lines = Array.from(
        { length: 1 + rand(10) },
        () => 1 + rand(500000),
      );
      const discount = rand(sum(lines) + 1);
      const parts = allocateDiscount(lines, discount);

      expect(parts).toHaveLength(lines.length);
      expect(sum(parts)).toBe(discount);
      parts.forEach((part, j) => {
        expect(Number.isInteger(part)).toBe(true);
        expect(part).toBeGreaterThanOrEqual(0);
        expect(part).toBeLessThanOrEqual(lines[j]);
      });
    }
  });
});
