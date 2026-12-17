export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

export type ProviderPaymentStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED';

export interface PaymentGateway {
  createPayment(input: {
    orderId: string;
    amount: number;
    idempotencyKey: string;
  }): Promise<{ providerId: string; paymentUrl: string }>;

  getPaymentStatus(providerId: string): Promise<ProviderPaymentStatus>;

  createRefund(input: {
    providerId: string;
    amount: number;
    idempotencyKey: string;
  }): Promise<{ providerRefundId: string }>;
}
