import { buildSeed } from './seed';
import type { DB } from './types';

const KEY = 'demo-db-v1';
let db: DB | undefined;

function load(): DB {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as DB;
  } catch {
    /* fall through to a fresh seed */
  }
  return buildSeed();
}

export function getDb(): DB {
  db ??= load();
  return db;
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(getDb()));
  } catch {
    /* storage may be unavailable */
  }
}

export function resetDb() {
  db = buildSeed();
  save();
}

export function uid(prefix: string) {
  const state = getDb();
  state.seq += 1;
  return `${prefix}-${Date.now().toString(36)}${state.seq.toString(36)}`;
}
