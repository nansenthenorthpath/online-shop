import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';
import { PrismaService } from '../prisma/prisma.service';
import { escapeHtml } from './escape-html';
import { Mailer, MailType } from './mailer';

const texts: Record<MailType, { subject: string; text: string }> = {
  ORDER_CREATED: {
    subject: 'Order placed',
    text: 'Your items are reserved for 15 minutes. Please complete the payment.',
  },
  PAYMENT_RECEIVED: {
    subject: 'Payment received',
    text: 'We received your payment.',
  },
  ORDER_SHIPPED: {
    subject: 'Order shipped',
    text: 'Your order is on its way.',
  },
  ORDER_CANCELLED: {
    subject: 'Order cancelled',
    text: 'Your order was cancelled. If it was paid, the money will be refunded.',
  },
  ORDER_EXPIRED: {
    subject: 'Order expired',
    text: 'The payment did not arrive in 15 minutes, so the reservation was released.',
  },
  REFUNDED: { subject: 'Money refunded', text: 'We refunded your money.' },
};

@Injectable()
export class SmtpMailer implements Mailer {
  private readonly transport: Transporter;
  private readonly from: string;
  private readonly publicUrl: string;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    this.transport = createTransport({
      url: config.getOrThrow<string>('SMTP_URL'),
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 10_000,
    });
    this.from = config.getOrThrow<string>('MAIL_FROM');
    this.publicUrl = config.getOrThrow<string>('PUBLIC_URL');
  }

  async send(mail: { type: MailType; to: string; orderId: string }) {
    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: mail.orderId },
      include: {
        refunds: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    const { subject, text } = texts[mail.type];
    const reason = mail.type === 'REFUNDED' ? order.refunds[0]?.reason : '';
    const link = `${this.publicUrl}/orders/${order.id}?token=${order.accessToken}`;

    await this.transport.sendMail({
      from: this.from,
      to: mail.to,
      subject: `${subject}: order #${order.number}`,
      html: [
        `<p>${escapeHtml(text)}</p>`,
        reason ? `<p>Reason: ${escapeHtml(reason)}</p>` : '',
        `<p><a href="${escapeHtml(link)}">View order #${order.number}</a></p>`,
      ].join(''),
    });
  }
}
