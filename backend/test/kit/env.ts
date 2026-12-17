process.env.NODE_ENV = 'test';
process.env.PORT = '3999';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://owner:owner@localhost:5432/shop_test';
process.env.PAYMENT_WEBHOOK_SECRET = 'test-webhook-secret';
process.env.JWT_SECRET = 'test-jwt-secret-that-is-at-least-32-chars';
process.env.REDIS_URL =
  process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/15';
