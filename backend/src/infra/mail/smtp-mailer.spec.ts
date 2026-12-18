import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../prisma/prisma.service';
import { SmtpMailer } from './smtp-mailer';

const sendMail = jest.fn<
  Promise<void>,
  [{ html: string; messageId: string }]
>();
jest.mock('nodemailer', () => ({
  createTransport: () => ({ sendMail }),
}));

describe('SmtpMailer', () => {
  const refunds = [
    { id: 'r-old', reason: 'Damaged box', createdAt: new Date(1) },
    { id: 'r-new', reason: 'Wrong colour', createdAt: new Date(2) },
  ];
  const prisma = {
    order: {
      findUniqueOrThrow: jest.fn(() =>
        Promise.resolve({ id: 'o1', number: 7, accessToken: 'tok' }),
      ),
    },
    refund: {
      findUnique: jest.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(refunds.find((r) => r.id === where.id) ?? null),
      ),
      findFirst: jest.fn(() => Promise.resolve(refunds[1])),
    },
  } as unknown as PrismaService;
  const config = {
    getOrThrow: (key: string) =>
      ({
        SMTP_URL: 'smtp://localhost',
        MAIL_FROM: 'shop@test.local',
        PUBLIC_URL: 'http://shop.test',
      })[key],
  } as unknown as ConfigService;
  const mailer = new SmtpMailer(config, prisma);
  const sent = () => sendMail.mock.calls[sendMail.mock.calls.length - 1][0];

  beforeEach(() => sendMail.mockReset());

  it('quotes the reason of the refund the email is about, not the latest one', async () => {
    await mailer.send({
      type: 'REFUNDED',
      to: 'a@test.local',
      orderId: 'o1',
      refundId: 'r-old',
    });

    expect(sent().html).toContain('Damaged box');
    expect(sent().html).not.toContain('Wrong colour');
  });

  it('falls back to the latest refund for messages queued before refund ids were stored', async () => {
    await mailer.send({ type: 'REFUNDED', to: 'a@test.local', orderId: 'o1' });

    expect(sent().html).toContain('Wrong colour');
  });

  it('uses the same Message-ID every time the same email is sent', async () => {
    const mail = {
      type: 'REFUNDED' as const,
      to: 'a@test.local',
      orderId: 'o1',
      refundId: 'r-old',
    };
    await mailer.send(mail);
    const first = sent().messageId;
    await mailer.send(mail);

    expect(sent().messageId).toBe(first);
    expect(first).toBe('<refunded.o1.r-old@shop.test>');
  });

  it('links to the web page of the order', async () => {
    await mailer.send({
      type: 'ORDER_CREATED',
      to: 'a@test.local',
      orderId: 'o1',
    });

    expect(sent().html).toContain('http://shop.test/orders/o1?token=tok');
  });
});
