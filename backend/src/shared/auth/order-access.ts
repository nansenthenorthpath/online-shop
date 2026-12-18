import type { Prisma } from '@prisma/client';
import type { AuthUser } from './auth.types';

export function buyerAccess(
  token?: string,
  user?: AuthUser,
): Prisma.OrderWhereInput[] {
  const ways: Prisma.OrderWhereInput[] = [];
  if (typeof token === 'string' && token) ways.push({ accessToken: token });
  if (user) ways.push({ userId: user.id });
  return ways;
}
