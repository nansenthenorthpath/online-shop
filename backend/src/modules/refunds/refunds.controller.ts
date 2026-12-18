import { ApiOkResponse } from '@nestjs/swagger';
import type { Assert, Returns } from '../../shared/http/matches';
import { RefundQuoteResponse } from './dto/refund.response';
import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../shared/auth/jwt-auth.guard';
import { Roles } from '../../shared/auth/roles.decorator';
import { RolesGuard } from '../../shared/auth/roles.guard';
import { IdempotencyKey } from '../../shared/http/idempotency-key.decorator';
import { CreateRefundDto, QuoteRefundDto } from './dto/create-refund.dto';
import { RefundsService } from './refunds.service';

@Controller('manager/orders/:id/refunds')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.MANAGER)
@ApiBearerAuth()
export class RefundsController {
  constructor(private readonly refunds: RefundsService) {}

  @ApiOkResponse({ type: RefundQuoteResponse })
  @Post('quote')
  @HttpCode(200)
  quote(
    @Param('id', ParseUUIDPipe) orderId: string,
    @Body() dto: QuoteRefundDto,
  ) {
    return this.refunds.quote(orderId, dto.items);
  }

  @Post()
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  create(
    @Param('id', ParseUUIDPipe) orderId: string,
    @Body() dto: CreateRefundDto,
    @IdempotencyKey() key: string,
  ) {
    return this.refunds.create(orderId, dto, key);
  }

  @Post(':refundId/retry')
  retry(
    @Param('id', ParseUUIDPipe) orderId: string,
    @Param('refundId', ParseUUIDPipe) refundId: string,
  ) {
    return this.refunds.retry(orderId, refundId);
  }
}

export type RefundsContract = Assert<
  Returns<RefundsService['quote'], RefundQuoteResponse>
>;
