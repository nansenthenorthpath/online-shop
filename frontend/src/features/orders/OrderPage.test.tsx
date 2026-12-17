import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Order, OrderStatus } from '../../shared/types';
import { OrderPage } from './OrderPage';

function order(status: OrderStatus, payment: Order['payments'][number]['status']): Order {
  const now = new Date().toISOString();
  return {
    id: 'o1',
    number: 42,
    status,
    email: 'buyer@test.local',
    deliveryMethod: 'POST',
    address: { city: 'Kyiv', street: 'Khreshchatyk 1' },
    discount: 0,
    deliveryCost: 5000,
    total: 15000,
    refundedAmount: 0,
    expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    paidAt: status === 'PAID' ? now : null,
    createdAt: now,
    items: [],
    events: [],
    payments: [{ status: payment, amount: 15000, createdAt: now }],
    refunds: [],
  };
}

function serve(...responses: Order[]) {
  const fetchMock = vi.fn(async () => {
    const body = responses.length > 1 ? responses.shift() : responses[0];
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/orders/o1?token=t']}>
        <Routes>
          <Route path="/orders/:id" element={<OrderPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const soon = { timeout: 6000 };
const waiting = /Waiting for the payment result/;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('payment waiting page', () => {
  it('turns into "paid" without a reload once the webhook arrives', async () => {
    serve(order('PENDING_PAYMENT', 'PENDING'), order('PAID', 'SUCCEEDED'));
    open();

    expect(await screen.findByText(waiting)).toBeTruthy();
    expect(await screen.findByText('The order is paid.', {}, soon)).toBeTruthy();
    expect(screen.queryByText(waiting)).toBeNull();
  });

  it('turns into "failed" without a reload and offers another try', async () => {
    serve(order('PENDING_PAYMENT', 'PENDING'), order('PENDING_PAYMENT', 'FAILED'));
    open();

    expect(await screen.findByText(waiting)).toBeTruthy();
    expect(await screen.findByText(/The payment failed/, {}, soon)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try to pay again' })).toBeTruthy();
  });

  it('shows the final state at once to a buyer who comes back later', async () => {
    serve(order('PAID', 'SUCCEEDED'));
    open();

    expect(await screen.findByText('The order is paid.')).toBeTruthy();
    expect(screen.queryByText(waiting)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pay' })).toBeNull();
  });
});
