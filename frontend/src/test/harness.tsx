import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, vi } from 'vitest';
import { App } from '../app/App';
import { demoConfig } from '../demo/api';
import { resetDb } from '../demo/db';
import { DEMO_PASSWORD, demoFetch } from '../demo';
import { CompareProvider } from '../features/catalog/compare';
import { ToastProvider } from '../ui';

export function setupDemo() {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetDb();
    demoConfig.payDelayMs = 0;
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => demoFetch(input, init, 0));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
}

export function renderApp(path = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <ToastProvider>
          <CompareProvider>
            <App />
          </CompareProvider>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

export async function signIn(email: string, password = DEMO_PASSWORD) {
  const res = await demoFetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) }, 0);
  const { accessToken } = await res.json();
  localStorage.setItem('token', accessToken);
}

export function type(label: string | RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

export const click = (name: string | RegExp, role = 'button') => fireEvent.click(screen.getByRole(role as 'button', { name }));
export const slow = { timeout: 8000 };
export { fireEvent, screen, waitFor, within };

export async function openFirstProduct() {
  const list = await screen.findByRole('list', { name: 'Products' }, slow);
  const link = [...list.querySelectorAll('a')].find((a) => a.getAttribute('href')?.startsWith('/products/'))!;
  fireEvent.click(link);
  await screen.findByRole('button', { name: 'Add to cart' }, slow);
}
