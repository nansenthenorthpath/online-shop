import { createHmac, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const num = (name, fallback) => Number(process.env[name] ?? fallback);
const config = {
  port: num('PORT', 4000),
  publicUrl: process.env.PUBLIC_URL ?? 'http://localhost:4000',
  webhookUrl:
    process.env.WEBHOOK_URL ?? 'http://localhost:3000/webhooks/payments',
  secret: process.env.WEBHOOK_SECRET,
  minDelayMs: num('WEBHOOK_MIN_DELAY_MS', 1000),
  maxDelayMs: num('WEBHOOK_MAX_DELAY_MS', 30000),
  duplicateRate: num('WEBHOOK_DUPLICATE_RATE', 0.2),
  lostRate: num('WEBHOOK_LOST_RATE', 0.1),
  errorRate: num('API_ERROR_RATE', 0.1),
  slowRate: num('API_SLOW_RATE', 0.05),
  slowMs: num('API_SLOW_MS', 8000),
  refundFailRate: num('REFUND_FAIL_RATE', 0),
};
if (!config.secret) {
  console.error('WEBHOOK_SECRET is required');
  process.exit(1);
}

const payments = new Map();
const refunds = new Map();
const byKey = new Map();

const chance = (rate) => Math.random() < rate;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function deliver(event) {
  const body = JSON.stringify(event);
  const signature = createHmac('sha256', config.secret)
    .update(body)
    .digest('hex');
  const deadline = Date.now() + 24 * 60 * 60 * 1000;

  for (let pause = 1000; Date.now() < deadline; pause = Math.min(pause * 2, 3600_000)) {
    try {
      const res = await fetch(config.webhookUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-signature': signature },
        body,
        signal: AbortSignal.timeout(10_000),
      });
      console.log(`webhook ${event.type} ${event.id} -> ${res.status}`);
      if (res.ok) return;
    } catch (error) {
      console.log(`webhook ${event.type} ${event.id} -> ${error}`);
    }
    await sleep(pause);
  }
}

function emit(type, fields) {
  const event = {
    id: randomUUID(),
    type,
    occurredAt: new Date().toISOString(),
    ...fields,
  };
  if (chance(config.lostRate)) {
    console.log(`webhook ${type} ${event.id} -> lost on purpose`);
    return;
  }
  let copies = 1;
  while (copies < 4 && chance(config.duplicateRate)) copies += 1;
  for (let i = 0; i < copies; i++) {
    const delay =
      config.minDelayMs + Math.random() * (config.maxDelayMs - config.minDelayMs);
    setTimeout(() => void deliver(event), delay);
  }
}

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

function once(req, scope, create) {
  const key = `${scope}:${req.headers['idempotency-key'] ?? randomUUID()}`;
  if (!byKey.has(key)) byKey.set(key, create());
  return byKey.get(key);
}

function page(res, payment) {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html>
<title>Mock payment</title>
<body style="font-family:sans-serif;max-width:24rem;margin:4rem auto">
<h1>Pay ${(payment.amount / 100).toFixed(2)} UAH</h1>
<p>Status: <b>${payment.status}</b></p>
<form method="post" action="/pay/${payment.id}/succeed"><button>Оплатити успішно</button></form><br>
<form method="post" action="/pay/${payment.id}/fail"><button>Відмова банку</button></form><br>
<button onclick="window.close()">Закрити сторінку без дії</button>
</body>`);
}

async function handle(req, res) {
  const { pathname } = new URL(req.url, 'http://mock');
  const route = `${req.method} ${pathname}`;
  let match;

  if (route === 'GET /health') return json(res, 200, { status: 'ok' });

  if ((match = pathname.match(/^\/pay\/([\w-]+)(?:\/(succeed|fail))?$/))) {
    const payment = payments.get(match[1]);
    if (!payment) return json(res, 404, { error: 'unknown payment' });
    if (req.method === 'POST' && match[2]) {
      if (payment.status === 'PENDING') {
        payment.status = match[2] === 'succeed' ? 'SUCCEEDED' : 'FAILED';
        emit(`payment.${payment.status.toLowerCase()}`, { paymentId: payment.id });
      }
      res.writeHead(303, { location: `/pay/${payment.id}` });
      return res.end();
    }
    return page(res, payment);
  }

  if (chance(config.slowRate)) await sleep(config.slowMs);

  if (route === 'POST /payments') {
    const body = await readJson(req);
    const payment = once(req, 'payment', () => {
      const created = { id: `pay_${randomUUID()}`, amount: body.amount, status: 'PENDING' };
      payments.set(created.id, created);
      return created;
    });
    if (chance(config.errorRate)) return json(res, 500, { error: 'random failure' });
    return json(res, 201, {
      providerId: payment.id,
      paymentUrl: `${config.publicUrl}/pay/${payment.id}`,
    });
  }

  if (req.method === 'GET' && (match = pathname.match(/^\/payments\/([\w-]+)$/))) {
    if (chance(config.errorRate)) return json(res, 500, { error: 'random failure' });
    const payment = payments.get(match[1]);
    if (!payment) return json(res, 404, { error: 'unknown payment' });
    return json(res, 200, { status: payment.status });
  }

  if (route === 'POST /refunds') {
    const body = await readJson(req);
    const refund = once(req, 'refund', () => {
      const created = { id: `ref_${randomUUID()}`, ...body };
      refunds.set(created.id, created);
      const type = chance(config.refundFailRate) ? 'refund.failed' : 'refund.succeeded';
      emit(type, {
        paymentId: body.paymentId,
        refundId: req.headers['idempotency-key'],
      });
      return created;
    });
    if (chance(config.errorRate)) return json(res, 500, { error: 'random failure' });
    return json(res, 201, { providerRefundId: refund.id });
  }

  return json(res, 404, { error: 'not found' });
}

createServer((req, res) => {
  handle(req, res).catch((error) => json(res, 400, { error: String(error) }));
}).listen(config.port, () => console.log(`payment mock on ${config.port}`));
