import { z } from 'zod';

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX_BYTES = 72;

const bytes = (value: string) => new TextEncoder().encode(value).length;

export const emailField = z
  .string()
  .trim()
  .min(1, 'Email is required')
  .max(254, 'Email is too long')
  .toLowerCase()
  .pipe(z.email('Enter a valid email, like name@example.com'));

export const passwordRules = [
  { id: 'length', label: `At least ${PASSWORD_MIN} characters`, test: (p: string) => p.length >= PASSWORD_MIN },
  { id: 'lower', label: 'A lowercase letter', test: (p: string) => /\p{Ll}/u.test(p) },
  { id: 'upper', label: 'An uppercase letter', test: (p: string) => /\p{Lu}/u.test(p) },
  { id: 'digit', label: 'A number', test: (p: string) => /\d/.test(p) },
  { id: 'symbol', label: 'A symbol', test: (p: string) => /[^\p{L}\d\s]/u.test(p) },
] as const;

const COMMON = new Set(['password', 'password1', 'password123', '12345678', 'qwertyui', 'qwerty123', 'iloveyou', 'letmein1', 'admin123', 'welcome1']);

export function passwordScore(password: string) {
  const passed = passwordRules.filter((rule) => rule.test(password)).length;
  const long = password.length >= 12 ? 1 : 0;
  const weak = COMMON.has(password.toLowerCase()) || /^(.)\1+$/.test(password) ? 0 : 1;
  const score = Math.min(4, Math.max(0, passed - 1 + long)) * weak;
  return { score, label: ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'][score] as string };
}

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, 'Password is required').refine((p) => bytes(p) <= PASSWORD_MAX_BYTES, 'Password is too long'),
  confirmPassword: z.string().optional(),
});

export const registerSchema = z
  .object({
    email: emailField,
    password: z
      .string()
      .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters`)
      .refine((p) => bytes(p) <= PASSWORD_MAX_BYTES, `Use at most ${PASSWORD_MAX_BYTES} bytes`)
      .refine((p) => p === p.trim(), 'Remove spaces at the start or end')
      .refine((p) => /\p{Ll}/u.test(p) && /\p{Lu}/u.test(p), 'Mix uppercase and lowercase letters')
      .refine((p) => /\d/.test(p), 'Add at least one number')
      .refine((p) => !COMMON.has(p.toLowerCase()), 'This password is too common'),
    confirmPassword: z.string().min(1, 'Repeat the password'),
  })
  .superRefine((value, ctx) => {
    if (value.confirmPassword && value.confirmPassword !== value.password) {
      ctx.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'Passwords do not match' });
    }
    const local = value.email.split('@')[0];
    if (local.length >= 4 && value.password.toLowerCase().includes(local)) {
      ctx.addIssue({ code: 'custom', path: ['password'], message: 'Do not use your email name in the password' });
    }
  });

export type AuthValues = { email: string; password: string; confirmPassword: string };
