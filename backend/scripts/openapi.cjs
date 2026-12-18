Object.assign(process.env, {
  PORT: '3000',
  DATABASE_URL: 'postgresql://unused',
  JWT_SECRET: 'unused-while-generating-the-openapi-document',
  PAYMENT_API_URL: 'http://localhost',
  PAYMENT_WEBHOOK_SECRET: 'unused-while-generating',
  REDIS_URL: 'redis://localhost',
  SMTP_URL: 'smtp://localhost',
  MAIL_FROM: 'unused',
  PUBLIC_URL: 'http://localhost',
  JOBS_ENABLED: 'false',
});

const { NestFactory } = require('@nestjs/core');
const { DocumentBuilder, SwaggerModule } = require('@nestjs/swagger');
const { AppModule } = require('../dist/app.module');

(async () => {
  const app = await NestFactory.create(AppModule, {
    preview: true,
    logger: false,
  });
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().build(),
  );
  process.stdout.write(JSON.stringify(document, null, 2));
  await app.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
