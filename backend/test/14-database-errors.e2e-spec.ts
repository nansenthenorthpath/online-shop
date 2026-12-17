import { ArgumentsHost, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../src/infra/prisma/prisma.service';
import { HttpExceptionFilter } from '../src/shared/filters/http-exception.filter';
import { Ctx, startApp } from './kit/app';

describe('14 database errors', () => {
  let t: Ctx;
  let prisma: PrismaService;
  let variantId: string;

  beforeAll(async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    t = await startApp();
    await t.api.loginAsAdmin();
    variantId = await t.api.createVariant(5);
    prisma = t.app.get(PrismaService, { strict: false });
  });
  afterAll(async () => {
    jest.restoreAllMocks();
    await t?.app.close();
    await t?.db.close();
  });

  function respond(error: unknown) {
    const sent = { status: 0, body: {}, headers: {} as Record<string, string> };
    const response: Record<string, unknown> = {
      setHeader(name: string, value: string) {
        sent.headers[name] = value;
      },
      status(this: void, code: number) {
        sent.status = code;
        return response;
      },
      json(body: object) {
        sent.body = body;
      },
    };
    new HttpExceptionFilter().catch(error, {
      switchToHttp: () => ({ getResponse: () => response }),
    } as unknown as ArgumentsHost);
    return sent;
  }

  const thrownBy = (run: () => Promise<unknown>) =>
    run().then(
      () => {
        throw new Error('expected a database error');
      },
      (error: unknown) => error,
    );

  it('answers 409 when a CHECK constraint rejects an ORM write', async () => {
    const error = await thrownBy(() =>
      prisma.variant.update({ where: { id: variantId }, data: { stock: -1 } }),
    );
    expect(respond(error)).toMatchObject({
      status: 409,
      body: { code: 'CONFLICT' },
    });
  });

  it('answers 409 when a CHECK constraint rejects raw SQL', async () => {
    const error = await thrownBy(
      () =>
        prisma.$executeRaw`UPDATE variants SET stock = -1 WHERE id = ${variantId}::uuid`,
    );
    expect(respond(error).status).toBe(409);
  });

  it('answers 409 on a unique violation', async () => {
    await prisma.category.create({ data: { name: 'twice' } });
    const error = await thrownBy(() =>
      prisma.category.create({ data: { name: 'twice' } }),
    );
    expect(respond(error).status).toBe(409);
  });

  it('answers 503 with Retry-After when a transaction times out', async () => {
    const error = await thrownBy(() =>
      prisma.$transaction(
        async (tx) => {
          await new Promise((resolve) => setTimeout(resolve, 400));
          await tx.category.count();
        },
        { timeout: 100 },
      ),
    );
    expect(respond(error)).toMatchObject({
      status: 503,
      headers: { 'Retry-After': '1' },
      body: { code: 'TEMPORARILY_UNAVAILABLE' },
    });
  });

  it('answers 503 on a write conflict', () => {
    const error = new Prisma.PrismaClientKnownRequestError('conflict', {
      code: 'P2034',
      clientVersion: 'test',
    });
    expect(respond(error).status).toBe(503);
  });

  it('still answers 500 for anything it does not recognise', () => {
    expect(respond(new Error('boom'))).toMatchObject({
      status: 500,
      body: { code: 'INTERNAL_SERVER_ERROR' },
    });
  });
});
