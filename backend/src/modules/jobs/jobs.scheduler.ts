import {
  Injectable,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import { JobsService } from './jobs.service';

const QUEUE = 'shop-jobs';

const schedules = {
  outbox: 5_000,
  expire: 30_000,
  reconcile: 60_000,
  cleanup: 6 * 60 * 60_000,
};

@Injectable()
export class JobsScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private queue?: Queue;
  private worker?: Worker;

  constructor(
    private readonly config: ConfigService,
    private readonly jobs: JobsService,
  ) {}

  async onApplicationBootstrap() {
    if (String(this.config.get('JOBS_ENABLED')) !== 'true') return;

    const url = this.config.getOrThrow<string>('REDIS_URL');
    this.queue = new Queue(QUEUE, { connection: { url } });
    for (const [name, every] of Object.entries(schedules)) {
      await this.queue.upsertJobScheduler(
        name,
        { every },
        { name, opts: { removeOnComplete: 100, removeOnFail: 100 } },
      );
    }

    const handlers: Record<string, () => Promise<void>> = {
      outbox: () => this.jobs.relay(),
      expire: () => this.jobs.expireOrders(),
      reconcile: () => this.jobs.reconcilePayments(),
      cleanup: () => this.jobs.cleanup(),
    };
    this.worker = new Worker(QUEUE, (job) => handlers[job.name](), {
      connection: { url, maxRetriesPerRequest: null },
      concurrency: 3,
    });
  }

  async onModuleDestroy() {
    await this.worker?.close();
    await this.queue?.close();
  }
}
