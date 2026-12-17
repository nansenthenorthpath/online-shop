import { Module } from '@nestjs/common';
import { PrismaModule } from '../../infra/prisma/prisma.module';
import { PromocodesModule } from '../promocodes/promocodes.module';
import { CheckoutService } from './checkout.service';
import { CheckoutController } from './orders.controller';

@Module({
  imports: [PrismaModule, PromocodesModule],
  controllers: [CheckoutController],
  providers: [CheckoutService],
})
export class OrdersModule {}
