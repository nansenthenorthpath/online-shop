import { describe, expect, it } from 'vitest';
import { loginSchema, passwordScore, registerSchema } from './auth.schema';

const ok = { email: '  Buyer@Example.COM ', password: 'Sturdy-pass9', confirmPassword: 'Sturdy-pass9' };

describe('auth schemas', () => {
  it('normalises the email and accepts a good registration', () => {
    const parsed = registerSchema.parse(ok);
    expect(parsed.email).toBe('buyer@example.com');
  });

  it('rejects weak, common and mismatched passwords', () => {
    const messages = (input: object) => registerSchema.safeParse({ ...ok, ...input }).error?.issues.map((i) => i.message) ?? [];
    expect(messages({ password: 'short1A', confirmPassword: 'short1A' })).toContain('Use at least 8 characters');
    expect(messages({ password: 'alllowercase1', confirmPassword: 'alllowercase1' })).toContain('Mix uppercase and lowercase letters');
    expect(messages({ password: 'Password123', confirmPassword: 'Password123' })).toContain('This password is too common');
    expect(messages({ confirmPassword: 'Other-pass9' })).toContain('Passwords do not match');
    expect(messages({ password: 'Buyer-pass9', confirmPassword: 'Buyer-pass9' })).toContain('Do not use your email name in the password');
  });

  it('limits the password to 72 bytes', () => {
    const long = 'Aa1'.padEnd(80, 'é');
    expect(registerSchema.safeParse({ ...ok, password: long, confirmPassword: long }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'a@b.co', password: long }).success).toBe(false);
  });

  it('keeps login permissive about password strength', () => {
    expect(loginSchema.safeParse({ email: 'a@b.co', password: 'x' }).success).toBe(true);
  });

  it('scores passwords', () => {
    expect(passwordScore('password').score).toBe(0);
    expect(passwordScore('Sturdy-pass9!long').score).toBeGreaterThanOrEqual(3);
  });
});
