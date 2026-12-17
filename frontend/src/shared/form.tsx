import type { FieldError as RhfError } from 'react-hook-form';
import { z } from 'zod';
import { parseMoney } from './format';

function toKopecks(value: string, ctx: z.RefinementCtx) {
  try {
    return parseMoney(value);
  } catch (error) {
    ctx.addIssue({ code: 'custom', message: (error as Error).message });
    return z.NEVER;
  }
}

export const money = z.string().transform(toKopecks);

export const optionalMoney = z
  .string()
  .transform((value, ctx) => (value.trim() ? toKopecks(value, ctx) : null));

export const required = (label: string) => z.string().trim().min(1, `${label} is required`);

export const integer = (label: string, min: number) =>
  z
    .string()
    .regex(/^\d+$/, `${label} must be a whole number`)
    .transform(Number)
    .pipe(z.number().min(min, `${label} must be at least ${min}`));

export function parseAttributes(value: string) {
  const attributes: Record<string, string> = {};
  for (const pair of value.split(',')) {
    const [key, part] = pair.split('=').map((s) => s.trim());
    if (key && part) attributes[key] = part;
  }
  return attributes;
}

export function FieldError({ error }: { error?: RhfError }) {
  return error?.message ? <span role="alert">{error.message}</span> : null;
}
