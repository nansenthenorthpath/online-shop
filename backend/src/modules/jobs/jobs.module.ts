import { Global, Module } from '@nestjs/common';
import { JOBS } from '../../infra/jobs/jobs';
import { PrismaModule } from '../../infra/prisma/prisma.module';
import { PaymentsModule } from '../payments/payments.module';
import { RefundsModule } from '../refunds/refunds.module';
import { JobsService } from './jobs.service';

@Global()
@Module({
  imports: [PrismaModule, PaymentsModule, RefundsModule],
  providers: [JobsService, { provide: JOBS, useExisting: JobsService }],
  exports: [JOBS],
})
export class JobsModule {}
