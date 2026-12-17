import { Module } from '@nestjs/common';
import { PrismaModule } from '../../infra/prisma/prisma.module';
import { PromocodesModule } from '../promocodes/promocodes.module';
import { CheckoutService } from './checkout.service';
import {
  BuyerOrdersController,
  CheckoutController,
  ManagerOrdersController,
  MyOrdersController,
} from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [PrismaModule, PromocodesModule],
  controllers: [
    CheckoutController,
    BuyerOrdersController,
    MyOrdersController,
    ManagerOrdersController,
  ],
  providers: [CheckoutService, OrdersService],
})
export class OrdersModule {}
