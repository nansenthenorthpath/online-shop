import { calculateDiscount, DiscountRule } from './calculate-discount';

const percent = (value: number): DiscountRule => ({ type: 'PERCENT', value });
const fixed = (value: number): DiscountRule => ({ type: 'FIXED', value });

describe('calculateDiscount (kopecks, percent rounds half up)', () => {
  it.each([
    [10000, percent(10), 1000],
    [9999, percent(10), 1000],
    [9994, percent(10), 999],
    [9995, percent(10), 1000],
    [1, percent(50), 1],
    [1, percent(49), 0],
    [3333, percent(33), 1100],
    [10000, percent(100), 10000],
    [0, percent(20), 0],
    [10000, fixed(2500), 2500],
    [2000, fixed(2500), 2000],
    [0, fixed(2500), 0],
  ])('subtotal %i with %j -> %i', (subtotal, rule, expected) => {
    expect(calculateDiscount(subtotal, rule)).toBe(expected);
  });

  it.each([
    [-1, percent(10)],
    [10.5, percent(10)],
    [NaN, percent(10)],
    [Infinity, fixed(100)],
    [10000, percent(0)],
    [10000, percent(101)],
    [10000, percent(-5)],
    [10000, fixed(-100)],
    [10000, fixed(0.5)],
  ])('rejects subtotal %p with %j', (subtotal, rule) => {
    expect(() => calculateDiscount(subtotal, rule)).toThrow(RangeError);
  });
});
