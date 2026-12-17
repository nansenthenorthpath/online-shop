import { calculateLineRefund } from './calculate-line-refund';

function refundInSteps(paid: number, quantity: number, steps: number[]) {
  let refundedQuantity = 0;
  return steps.map((step) => {
    const amount = calculateLineRefund(
      { paid, quantity, refundedQuantity },
      step,
    );
    refundedQuantity += step;
    return amount;
  });
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('calculateLineRefund (kopecks)', () => {
  it.each([
    [10000, 3, [3]],
    [10000, 3, [1, 1, 1]],
    [10000, 3, [2, 1]],
    [10000, 3, [1, 2]],
    [8999, 7, [3, 1, 3]],
    [1, 5, [1, 1, 1, 1, 1]],
    [0, 2, [1, 1]],
  ])(
    'paid %i for %i units, refunded as %j, returns every kopeck',
    (paid, qty, steps) => {
      const amounts = refundInSteps(paid, qty, steps);

      expect(sum(amounts)).toBe(paid);
      amounts.forEach((a) => {
        expect(Number.isInteger(a)).toBe(true);
        expect(a).toBeGreaterThanOrEqual(0);
      });
    },
  );

  it('never refunds more than was paid at any intermediate step', () => {
    for (let paid = 0; paid <= 500; paid++) {
      for (let qty = 1; qty <= 10; qty++) {
        const amounts = refundInSteps(paid, qty, Array<number>(qty).fill(1));
        expect(sum(amounts)).toBe(paid);
        expect(Math.max(...amounts) - Math.min(...amounts)).toBeLessThanOrEqual(
          1,
        );
      }
    }
  });

  it.each([
    [0, 0],
    [-1, 0],
    [1.5, 0],
    [4, 0],
    [2, 2],
  ])(
    'rejects refunding %p units when %i of 3 are already refunded',
    (step, refundedQuantity) => {
      expect(() =>
        calculateLineRefund(
          { paid: 10000, quantity: 3, refundedQuantity },
          step,
        ),
      ).toThrow(RangeError);
    },
  );
});
