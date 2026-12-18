import { createHmac, randomUUID } from 'node:crypto';
import { db } from './db';

type Res<T> = {
  status: number;
  body: T;
  headers: Record<string, string>;
};
type ErrorBody = { code?: string; message?: string };

export type Order = { id: string; accessToken?: string };
export type Payment = { providerId: string };

async function send(url: string, init: RequestInit, attempts = 40) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetch(url, init);
    } catch (error) {
      if (attempt === attempts) throw error;
      await new Promise((r) => setTimeout(r, 50 + Math.random() * 400));
    }
  }
}

export function createApi(baseUrl: string) {
  const url = baseUrl.replace('[::1]', 'localhost');
  let token: string | undefined;
  const orderTokens = new Map<string, string>();
  const remember = <R extends Res<ErrorBody>>(res: R): R => {
    const { id, accessToken } = res.body as {
      id?: string;
      accessToken?: string;
    };
    if (res.status === 201 && id && accessToken)
      orderTokens.set(id, accessToken);
    return res;
  };

  async function post<T>(
    path: string,
    body: unknown,
    headers: Record<string, string> = {},
  ): Promise<Res<T & ErrorBody>> {
    const res = await send(url + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await res.text();
    return {
      status: res.status,
      body: (text ? JSON.parse(text) : {}) as T & ErrorBody,
      headers: Object.fromEntries(res.headers),
    };
  }

  function ok<T>(res: Res<T>): T {
    if (res.status < 200 || res.status >= 300) {
      throw new Error(
        `Setup request failed: ${res.status} ${JSON.stringify(res.body)}`,
      );
    }
    return res.body;
  }

  const auth = () => ({ authorization: `Bearer ${token}` });

  const api = {
    async request<T = Record<string, unknown>>(
      method: string,
      path: string,
      opts: {
        body?: unknown;
        headers?: Record<string, string>;
        admin?: boolean;
      } = {},
    ): Promise<Res<T & ErrorBody>> {
      const { body } = opts;
      const res = await fetch(url + path, {
        method,
        headers: {
          'content-type': 'application/json',
          'idempotency-key': randomUUID(),
          ...(opts.admin ? auth() : {}),
          ...opts.headers,
        },
        body:
          body === undefined || typeof body === 'string'
            ? body
            : JSON.stringify(body),
      });
      const text = await res.text();
      let parsed: unknown = {};
      try {
        parsed = text ? JSON.parse(text) : {};
      } catch {
        parsed = { message: text };
      }
      return remember({
        status: res.status,
        body: parsed as T & ErrorBody,
        headers: Object.fromEntries(res.headers),
      });
    },

    async loginAsAdmin() {
      const creds = { email: 'admin@test.local', password: randomUUID() };
      ok(await post('/auth/register', creds));
      await db.setRole(creds.email, 'ADMIN');
      token = ok(
        await post<{ accessToken: string }>('/auth/login', creds),
      ).accessToken;
    },

    async createVariant(stock: number, price = 10000): Promise<string> {
      const product = ok(
        await post<{ variants: { id: string }[] }>(
          '/admin/products',
          {
            name: 'Test product',
            description: 'test',
            category: 'test',
            variants: [{ sku: randomUUID(), price, stock, attributes: {} }],
          },
          auth(),
        ),
      );
      return product.variants[0].id;
    },

    async createPromocode(
      code: string,
      totalLimit: number,
      perCustomerLimit = 1,
    ) {
      return ok(
        await post(
          '/admin/promocodes',
          {
            code,
            type: 'FIXED',
            value: 1000,
            minOrderAmount: 0,
            startsAt: new Date(Date.now() - 86_400_000).toISOString(),
            endsAt: new Date(Date.now() + 86_400_000).toISOString(),
            totalLimit,
            perCustomerLimit,
          },
          auth(),
        ),
      ) as { id: string };
    },

    async cartWith(variantId: string, promoCode?: string): Promise<string> {
      const cart = ok(await post<{ id: string }>('/carts', {}));
      ok(await post(`/carts/${cart.id}/items`, { variantId, quantity: 1 }));
      if (promoCode)
        ok(await post(`/carts/${cart.id}/promocode`, { code: promoCode }));
      return cart.id;
    },

    tokenOf: (orderId: string) => orderTokens.get(orderId),

    async checkout(cartId: string, email = `${randomUUID()}@test.local`) {
      return remember(
        await post<Order>(
          '/orders',
          {
            cartId,
            email,
            deliveryMethod: 'COURIER',
            address: { city: 'Kyiv', street: 'Khreshchatyk 1' },
          },
          { 'idempotency-key': randomUUID() },
        ),
      );
    },

    async placeOrder(variantId: string): Promise<string> {
      return ok(await api.checkout(await api.cartWith(variantId))).id;
    },

    async startPayment(orderId: string): Promise<string> {
      return ok(
        await post<Payment>(
          `/orders/${orderId}/payments?token=${orderTokens.get(orderId)}`,
          {},
          { 'idempotency-key': randomUUID() },
        ),
      ).providerId;
    },

    webhook(
      type: 'payment.succeeded' | 'payment.failed',
      providerId: string,
      opts: { eventId?: string; secret?: string } = {},
    ) {
      const raw = JSON.stringify({
        id: opts.eventId ?? randomUUID(),
        type,
        paymentId: providerId,
        occurredAt: new Date().toISOString(),
      });
      const signature = createHmac(
        'sha256',
        opts.secret ?? process.env.PAYMENT_WEBHOOK_SECRET!,
      )
        .update(raw)
        .digest('hex');
      return post('/webhooks/payments', raw, { 'x-signature': signature });
    },

    refund(orderId: string, amount: number) {
      return post(
        `/manager/orders/${orderId}/refunds`,
        { amount, reason: 'test' },
        { ...auth(), 'idempotency-key': randomUUID() },
      );
    },
  };

  return api;
}
