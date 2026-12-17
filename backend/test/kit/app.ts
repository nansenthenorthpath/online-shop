import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/configure-app';
import { JOBS, Jobs } from '../../src/infra/jobs/jobs';
import { MAILER } from '../../src/infra/mail/mailer';
import { PAYMENT_GATEWAY } from '../../src/infra/payments/payment-gateway';
import { createApi } from './api';
import { db } from './db';
import { FakeGateway, FakeMailer } from './fakes';

export type Ctx = Awaited<ReturnType<typeof startApp>>;

export async function startApp() {
  await db.reset();

  const gateway = new FakeGateway();
  const mailer = new FakeMailer();

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PAYMENT_GATEWAY)
    .useValue(gateway)
    .overrideProvider(MAILER)
    .useValue(mailer)
    .compile();

  const app: INestApplication = moduleRef.createNestApplication({
    rawBody: true,
  });
  configureApp(app);
  await app.listen(0);

  return {
    app,
    gateway,
    mailer,
    db,
    api: createApi(await app.getUrl()),
    jobs: app.get<Jobs>(JOBS, { strict: false }),
  };
}
