import { handle } from './api';
import { getDb, resetDb } from './db';

export const isDemo = import.meta.env.VITE_DEMO !== 'false';

export const DEMO_PASSWORD = 'Demo-pass1';
export const DEMO_ACCOUNTS = [
  { role: 'Customer', email: 'customer@demo.shop' },
  { role: 'Manager', email: 'manager@demo.shop' },
  { role: 'Admin', email: 'admin@demo.shop' },
] as const;

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function demoFetch(input: RequestInfo | URL, init: RequestInit = {}, latency = 120): Promise<Response> {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, 'http://demo.local');
  if (!url.pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
  if (latency) await delay(latency + Math.random() * 120);
  const text = typeof init.body === 'string' ? init.body : undefined;
  const result = handle({
    method: (init.method ?? 'GET').toUpperCase(),
    path: url.pathname.slice(4),
    query: url.searchParams,
    body: text ? JSON.parse(text) : undefined,
    headers: new Headers(init.headers),
  });
  const body = result.body === null || result.body === undefined ? '' : JSON.stringify(result.body);
  return new Response(body, { status: result.status, headers: { 'content-type': 'application/json' } });
}

export function installDemo() {
  getDb();
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => demoFetch(input, init)) as typeof fetch;
}

export function restartDemo() {
  resetDb();
  localStorage.removeItem('token');
  localStorage.removeItem('cartId');
  sessionStorage.clear();
  location.assign('/');
}
