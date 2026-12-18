import {
  BadRequestException,
  INestApplication,
  ValidationError,
  ValidationPipe,
} from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { NoNullBytesPipe } from './shared/validation/no-null-bytes.pipe';
import { HttpExceptionFilter } from './shared/filters/http-exception.filter';

function flatten(errors: ValidationError[], parent = ''): object[] {
  return errors.flatMap((error) => {
    const field = parent ? `${parent}.${error.property}` : error.property;
    const own = error.constraints
      ? [{ field, errors: Object.values(error.constraints) }]
      : [];
    return [...own, ...flatten(error.children ?? [], field)];
  });
}

function securityHeaders(
  request: Request,
  response: Response,
  next: NextFunction,
) {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader(
    'Content-Security-Policy',
    request.path.startsWith('/docs')
      ? "frame-ancestors 'none'"
      : "default-src 'none'; frame-ancestors 'none'",
  );
  next();
}

export function configureApp(app: INestApplication) {
  const express = app as NestExpressApplication;
  express.set('query parser', 'extended');
  express.set('trust proxy', 'loopback, linklocal, uniquelocal');
  express.disable('x-powered-by');
  express.use(securityHeaders);

  app.useGlobalPipes(
    new NoNullBytesPipe(),
    new ValidationPipe({
      whitelist: true,
      transform: true,
      exceptionFactory: (errors) =>
        new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Validation failed',
          details: flatten(errors),
        }),
    }),
  );

  app.useGlobalFilters(new HttpExceptionFilter());

  if (process.env.SWAGGER_ENABLED !== 'true') return;

  const config = new DocumentBuilder()
    .setTitle('Online shop API')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('docs', app, () =>
    SwaggerModule.createDocument(app, config),
  );
}
