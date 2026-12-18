import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { TooManyRequestsException } from '../../infra/rate-limit/too-many-requests.exception';
import { mapDatabaseError } from './database-error';

type ErrorBody = {
  code: string;
  message: string;
  details?: unknown;
};

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      if (exception instanceof TooManyRequestsException) {
        response.setHeader('Retry-After', String(exception.retryAfter));
      }
      response.status(status).json(this.toBody(exception, status));
      return;
    }

    this.logger.error(exception);

    const mapped = mapDatabaseError(exception);
    if (mapped) {
      const { status, code, message } = mapped;
      if (status === 503) response.setHeader('Retry-After', '1');
      response.status(status).json({ code, message } satisfies ErrorBody);
      return;
    }

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
    } satisfies ErrorBody);
  }

  private toBody(exception: HttpException, status: number): ErrorBody {
    const raw = exception.getResponse();
    const data: Partial<ErrorBody> = typeof raw === 'object' ? raw : {};

    return {
      code: data.code ?? HttpStatus[status] ?? 'ERROR',
      message:
        typeof data.message === 'string' ? data.message : exception.message,
      ...(data.details !== undefined && { details: data.details }),
    };
  }
}
