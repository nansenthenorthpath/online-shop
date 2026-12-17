export const MAILER = Symbol('MAILER');

export type MailType =
  | 'ORDER_CREATED'
  | 'PAYMENT_RECEIVED'
  | 'ORDER_SHIPPED'
  | 'ORDER_CANCELLED'
  | 'ORDER_EXPIRED'
  | 'REFUNDED';

export interface Mailer {
  send(mail: { type: MailType; to: string; orderId: string }): Promise<void>;
}
