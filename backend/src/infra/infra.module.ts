import { Global, Module } from '@nestjs/common';
import { MAILER } from './mail/mailer';
import { SmtpMailer } from './mail/smtp-mailer';
import { HttpPaymentGateway } from './payments/http-payment-gateway';
import { PAYMENT_GATEWAY } from './payments/payment-gateway';
import { PrismaModule } from './prisma/prisma.module';

@Global()
@Module({
  imports: [PrismaModule],
  providers: [
    { provide: MAILER, useClass: SmtpMailer },
    { provide: PAYMENT_GATEWAY, useClass: HttpPaymentGateway },
  ],
  exports: [MAILER, PAYMENT_GATEWAY],
})
export class InfraModule {}
