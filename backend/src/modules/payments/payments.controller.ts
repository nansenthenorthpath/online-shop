import { ApiCreatedResponse } from '@nestjs/swagger';
import type { Assert, Returns } from '../../shared/http/matches';
import { PaymentResponse } from './dto/payment.response';
import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  type RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
import type { Request } from 'express';
import { IdempotencyKey } from '../../shared/http/idempotency-key.decorator';
import { PaymentsService } from './payments.service';
import { WebhooksService } from './webhooks.service';

@Controller()
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly webhooks: WebhooksService,
  ) {}

  @ApiCreatedResponse({ type: PaymentResponse })
  @Post('orders/:id/payments')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  start(
    @Param('id', ParseUUIDPipe) orderId: string,
    @IdempotencyKey() key: string,
  ) {
    return this.payments.start(orderId, key);
  }

  @Post('webhooks/payments')
  @HttpCode(200)
  webhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-signature') signature?: string,
  ) {
    if (!request.rawBody) throw new BadRequestException('Empty body');
    return this.webhooks.handle(request.rawBody, signature);
  }
}

export type PaymentsContract = Assert<
  Returns<PaymentsService['start'], PaymentResponse>
>;
