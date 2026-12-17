import { calculateTotals, TotalsInput } from './calculate-totals';

const input = (over: Partial<TotalsInput>): TotalsInput => ({
  lines: [{ price: 10000, quantity: 1 }],
  discount: 0,
  delivery: 0,
  ...over,
});

describe('calculateTotals (kopecks)', () => {
  it.each([
    ['one line', input({}), [10000, 0, 0, 10000]],
    [
      'the classic 0.10 + 0.20',
      input({
        lines: [
          { price: 10, quantity: 1 },
          { price: 20, quantity: 1 },
        ],
      }),
      [30, 0, 0, 30],
    ],
    [
      '19.99 x 3',
      input({ lines: [{ price: 1999, quantity: 3 }] }),
      [5997, 0, 0, 5997],
    ],
    [
      'discount and delivery',
      input({ discount: 1500, delivery: 7000 }),
      [10000, 1500, 7000, 15500],
    ],
    [
      'discount never eats delivery',
      input({ discount: 99999, delivery: 7000 }),
      [10000, 10000, 7000, 7000],
    ],
  ])('%s', (_name, given, [subtotal, discount, delivery, total]) => {
    expect(calculateTotals(given)).toEqual({
      subtotal,
      discount,
      delivery,
      total,
    });
  });

  it.each([
    ['negative price', input({ lines: [{ price: -1, quantity: 1 }] })],
    ['fractional price', input({ lines: [{ price: 99.9, quantity: 1 }] })],
    ['zero quantity', input({ lines: [{ price: 100, quantity: 0 }] })],
    ['negative quantity', input({ lines: [{ price: 100, quantity: -2 }] })],
    ['fractional quantity', input({ lines: [{ price: 100, quantity: 1.5 }] })],
    ['NaN price', input({ lines: [{ price: NaN, quantity: 1 }] })],
    ['negative discount', input({ discount: -100 })],
    ['negative delivery', input({ delivery: -100 })],
    [
      'result beyond safe integer',
      input({ lines: [{ price: Number.MAX_SAFE_INTEGER, quantity: 2 }] }),
    ],
  ])('rejects %s', (_name, given) => {
    expect(() => calculateTotals(given)).toThrow(RangeError);
  });
});
