import { Global, Module } from '@nestjs/common';
import { JOBS } from '../../infra/jobs/jobs';
import { PrismaModule } from '../../infra/prisma/prisma.module';
import { PaymentsModule } from '../payments/payments.module';
import { RefundsModule } from '../refunds/refunds.module';
import { JobsScheduler } from './jobs.scheduler';
import { JobsService } from './jobs.service';

@Global()
@Module({
  imports: [PrismaModule, PaymentsModule, RefundsModule],
  providers: [
    JobsService,
    JobsScheduler,
    { provide: JOBS, useExisting: JobsService },
  ],
  exports: [JOBS],
})
export class JobsModule {}
