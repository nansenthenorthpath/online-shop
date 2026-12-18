process.env.NODE_ENV = 'test';
process.env.PORT = '3999';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://owner:owner@localhost:5432/shop_test';
process.env.PAYMENT_WEBHOOK_SECRET = 'test-webhook-secret';
process.env.JWT_SECRET = 'test-jwt-secret-that-is-at-least-32-chars';
process.env.REDIS_URL =
  process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/15';
process.env.PAYMENT_API_URL = 'http://localhost:4999';
process.env.SMTP_URL = 'smtp://localhost:1999';
process.env.MAIL_FROM = 'shop@test.local';
process.env.PUBLIC_URL = 'http://localhost:3999';
process.env.JOBS_ENABLED = 'false';
process.env.MAIL_TIMEOUT_MS = '1500';
process.env.RATE_LIMIT_SCALE = '1000';
process.env.RATE_LIMIT_PREFIX = `test-${process.pid}-${Date.now()}`;
