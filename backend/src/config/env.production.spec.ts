import 'reflect-metadata';
import { validateEnvVariables } from './env.validation';

const base = {
  PORT: '3000',
  DATABASE_URL: 'postgresql://owner:owner@localhost:5432/shop',
  JWT_SECRET: 'local-development-only-jwt-secret-change-me',
  PAYMENT_API_URL: 'http://localhost:4000',
  PAYMENT_WEBHOOK_SECRET: 'local-development-only-webhook-secret',
  REDIS_URL: 'redis://localhost:6379',
  SMTP_URL: 'smtp://localhost:1025',
  MAIL_FROM: 'shop@test.local',
  PUBLIC_URL: 'http://localhost:8080',
  JOBS_ENABLED: 'true',
};

describe('validateEnvVariables in production', () => {
  it('accepts the development secrets outside production', () => {
    expect(() => validateEnvVariables(base)).not.toThrow();
  });

  it('refuses to start in production with the development JWT secret', () => {
    expect(() =>
      validateEnvVariables({
        ...base,
        NODE_ENV: 'production',
        PAYMENT_WEBHOOK_SECRET: 'p'.repeat(40),
      }),
    ).toThrow(/JWT_SECRET/);
  });

  it('refuses to start in production with the development webhook secret', () => {
    expect(() =>
      validateEnvVariables({
        ...base,
        NODE_ENV: 'production',
        JWT_SECRET: 'j'.repeat(40),
      }),
    ).toThrow(/PAYMENT_WEBHOOK_SECRET/);
  });

  it('starts in production with real secrets', () => {
    expect(() =>
      validateEnvVariables({
        ...base,
        NODE_ENV: 'production',
        JWT_SECRET: 'j'.repeat(40),
        PAYMENT_WEBHOOK_SECRET: 'p'.repeat(40),
      }),
    ).not.toThrow();
  });
});
