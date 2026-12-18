import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ORDER_TRANSITIONS } from './order-transitions';

const migrations = join(__dirname, '../../../prisma/migrations');

function transitionsInDatabase() {
  const folder = readdirSync(migrations).find((name) =>
    name.endsWith('_order_transitions'),
  );
  if (!folder) throw new Error('order transition migration is missing');
  const sql = readFileSync(join(migrations, folder, 'migration.sql'), 'utf8');
  return [...sql.matchAll(/\('([A-Z_]+)', '([A-Z_]+)'\)/g)]
    .map(([, from, to]) => `${from}->${to}`)
    .sort();
}

describe('order transitions', () => {
  it('match the transitions the database trigger allows', () => {
    const inCode = Object.entries(ORDER_TRANSITIONS)
      .flatMap(([from, targets]) => targets.map((to) => `${from}->${to}`))
      .sort();

    expect(transitionsInDatabase()).toEqual(inCode);
  });

  it('never leave a cancelled order', () => {
    expect(ORDER_TRANSITIONS.CANCELLED).toEqual([]);
  });
});
