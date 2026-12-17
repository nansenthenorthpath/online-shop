import { Prisma } from '@prisma/client';

type Mapped = {
  status: 409 | 503;
  code: string;
  message: string;
};

const busy: Mapped = {
  status: 503,
  code: 'TEMPORARILY_UNAVAILABLE',
  message: 'The server is busy, try again in a moment',
};
const conflict: Mapped = {
  status: 409,
  code: 'CONFLICT',
  message: 'The request conflicts with the current state of the data',
};

const byPrismaCode: Record<string, Mapped> = {
  P2002: conflict,
  P2003: conflict,
  P2024: busy,
  P2028: busy,
  P2034: busy,
};

const bySqlState: Record<string, Mapped> = {
  '23503': conflict,
  '23505': conflict,
  '23514': conflict,
  '40001': busy,
  '40P01': busy,
  '55P03': busy,
};

export function mapDatabaseError(error: unknown): Mapped | undefined {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2010') return bySqlState[String(error.meta?.code)];
    return byPrismaCode[error.code];
  }
  if (error instanceof Prisma.PrismaClientUnknownRequestError) {
    const state = /code: "([0-9A-Z]{5})"/.exec(error.message)?.[1];
    return state ? bySqlState[state] : undefined;
  }
  return undefined;
}
