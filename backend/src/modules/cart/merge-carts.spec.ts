import { CartLine, mergeCarts } from './merge-carts';

const line = (variantId: string, quantity: number): CartLine => ({
  variantId,
  quantity,
});

describe('mergeCarts', () => {
  const cases: [
    string,
    CartLine[],
    CartLine[],
    Record<string, number>,
    CartLine[],
  ][] = [
    ['both empty', [], [], {}, []],
    ['guest only', [line('a', 2)], [], { a: 5 }, [line('a', 2)]],
    ['user only', [], [line('a', 2)], { a: 5 }, [line('a', 2)]],
    [
      'different variants',
      [line('a', 1)],
      [line('b', 2)],
      { a: 5, b: 5 },
      [line('a', 1), line('b', 2)],
    ],
    [
      'same variant is summed',
      [line('a', 2)],
      [line('a', 3)],
      { a: 10 },
      [line('a', 5)],
    ],
    [
      'sum is capped by stock',
      [line('a', 4)],
      [line('a', 3)],
      { a: 5 },
      [line('a', 5)],
    ],
    [
      'single line is capped by stock',
      [line('a', 9)],
      [],
      { a: 2 },
      [line('a', 2)],
    ],
    ['out of stock is dropped', [line('a', 1)], [], { a: 0 }, []],
    ['unknown variant is dropped', [line('gone', 1)], [], {}, []],
  ];

  it.each(cases)('%s', (_name, guest, user, stock, expected) => {
    const result = mergeCarts(guest, user, stock);
    const byId = (a: CartLine, b: CartLine) =>
      a.variantId.localeCompare(b.variantId);
    expect([...result].sort(byId)).toEqual(expected);
  });

  it('does not mutate its arguments', () => {
    const guest = [line('a', 2)];
    const user = [line('a', 3)];
    mergeCarts(guest, user, { a: 10 });
    expect(guest).toEqual([line('a', 2)]);
    expect(user).toEqual([line('a', 3)]);
  });
});
