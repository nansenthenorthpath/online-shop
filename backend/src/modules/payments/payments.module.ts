import { Module } from '@nestjs/common';
import { PrismaModule } from '../../infra/prisma/prisma.module';
import { RefundsModule } from '../refunds/refunds.module';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { WebhooksService } from './webhooks.service';

@Module({
  imports: [PrismaModule, RefundsModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, WebhooksService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
