import 'reflect-metadata';
import { validateEnvVariables } from './env.validation';

const valid = {
  PORT: '3000',
  DATABASE_URL: 'postgresql://owner:owner@localhost:5432/shop',
  JWT_SECRET: 'x'.repeat(32),
  PAYMENT_API_URL: 'http://localhost:4000',
  PAYMENT_WEBHOOK_SECRET: 'y'.repeat(16),
  REDIS_URL: 'redis://localhost:6379',
  SMTP_URL: 'smtp://localhost:1025',
  MAIL_FROM: 'shop@test.local',
  PUBLIC_URL: 'http://localhost:8080',
  JOBS_ENABLED: 'true',
};

describe('validateEnvVariables', () => {
  it('accepts a complete configuration', () => {
    expect(() => validateEnvVariables(valid)).not.toThrow();
  });

  it.each([undefined, '', 'yes', '1', 'TRUE'])(
    'refuses to start when JOBS_ENABLED is %p, so emails and refunds are never silently switched off',
    (value) => {
      const env: Record<string, unknown> = { ...valid, JOBS_ENABLED: value };
      expect(() => validateEnvVariables(env)).toThrow(/JOBS_ENABLED/);
    },
  );

  it('accepts false for processes that must not run jobs', () => {
    expect(() =>
      validateEnvVariables({ ...valid, JOBS_ENABLED: 'false' }),
    ).not.toThrow();
  });
});
