export const MAILER = Symbol('MAILER');

export type MailType =
  | 'ORDER_CREATED'
  | 'PAYMENT_RECEIVED'
  | 'ORDER_SHIPPED'
  | 'ORDER_CANCELLED'
  | 'ORDER_EXPIRED'
  | 'REFUNDED';

export type MailJob = {
  type: MailType;
  to: string;
  orderId: string;
  refundId?: string;
};

export interface Mailer {
  send(mail: MailJob): Promise<void>;
}
