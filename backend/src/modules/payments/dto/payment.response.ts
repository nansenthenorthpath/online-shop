export class PaymentResponse {
  id: string;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  amount: number;
  providerId: string | null;
  paymentUrl: string | null;
}
