import { ApiCreatedResponse } from '@nestjs/swagger';
import type { Assert, Returns } from '../../shared/http/matches';
import { PaymentResponse } from './dto/payment.response';
import {
  BadRequestException,
  Controller,
  Headers,
  Ip,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  type RawBodyRequest,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthUser } from '../../shared/auth/auth.types';
import { CurrentUser } from '../../shared/auth/current-user.decorator';
import { OptionalJwtAuthGuard } from '../../shared/auth/jwt-auth.guard';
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
  @UseGuards(OptionalJwtAuthGuard)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  start(
    @Param('id', ParseUUIDPipe) orderId: string,
    @IdempotencyKey() key: string,
    @Query('token') token?: string,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.payments.start(orderId, key, { token, user });
  }

  @Post('webhooks/payments')
  @HttpCode(200)
  webhook(
    @Req() request: RawBodyRequest<Request>,
    @Ip() ip: string,
    @Headers('x-signature') signature?: string,
  ) {
    if (!request.rawBody) throw new BadRequestException('Empty body');
    return this.webhooks.handle(request.rawBody, signature, ip);
  }
}

export type PaymentsContract = Assert<
  Returns<PaymentsService['start'], PaymentResponse>
>;
