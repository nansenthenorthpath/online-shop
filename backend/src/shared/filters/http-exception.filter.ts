import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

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
      response.status(status).json(this.toBody(exception, status));
      return;
    }

    this.logger.error(exception);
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
