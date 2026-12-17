import { Module } from '@nestjs/common';
import { PrismaModule } from '../../infra/prisma/prisma.module';
import { PromocodesAdminController } from './promocodes-admin.controller';
import { PromocodesService } from './promocodes.service';

@Module({
  imports: [PrismaModule],
  controllers: [PromocodesAdminController],
  providers: [PromocodesService],
  exports: [PromocodesService],
})
export class PromocodesModule {}
