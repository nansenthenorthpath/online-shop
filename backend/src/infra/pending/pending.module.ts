import { Global, Module, NotImplementedException } from '@nestjs/common';
import { JOBS, Jobs } from '../jobs/jobs';
import { MAILER, Mailer } from '../mail/mailer';
import { PAYMENT_GATEWAY, PaymentGateway } from '../payments/payment-gateway';

const pending = () => Promise.reject(new NotImplementedException());

@Global()
@Module({
  providers: [
    {
      provide: JOBS,
      useValue: {
        expireOrders: pending,
        reconcilePayments: pending,
        drain: pending,
      } satisfies Jobs,
    },
    { provide: MAILER, useValue: { send: pending } satisfies Mailer },
    {
      provide: PAYMENT_GATEWAY,
      useValue: {
        createPayment: pending,
        getPaymentStatus: pending,
        createRefund: pending,
      } satisfies PaymentGateway,
    },
  ],
  exports: [JOBS, MAILER, PAYMENT_GATEWAY],
})
export class PendingModule {}
