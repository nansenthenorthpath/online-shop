import { HttpException, HttpStatus } from '@nestjs/common';

export class TooManyRequestsException extends HttpException {
  constructor(readonly retryAfter: number) {
    super(
      {
        code: 'TOO_MANY_REQUESTS',
        message: 'Too many attempts, try again later',
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
