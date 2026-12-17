import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PendingModule } from './infra/pending/pending.module';
import { AccessModule } from './shared/auth/access.module';
import { PrismaModule } from './infra/prisma/prisma.module';
import { AddressesModule } from './modules/addresses/addresses.module';
import { AuthModule } from './modules/auth/auth.module';
import { CartModule } from './modules/cart/cart.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { PromocodesModule } from './modules/promocodes/promocodes.module';
import { OrdersModule } from './modules/orders/orders.module';
import { HealthModule } from './modules/health/health.module';
import { validateEnvVariables } from './config/env.validation';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvVariables }),
    PrismaModule,
    AccessModule,
    PendingModule,
    HealthModule,
    AuthModule,
    CatalogModule,
    CartModule,
    PromocodesModule,
    OrdersModule,
    AddressesModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
