import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import type { AuthUser } from '../../shared/auth/auth.types';
import { CurrentUser } from '../../shared/auth/current-user.decorator';
import { OptionalJwtAuthGuard } from '../../shared/auth/jwt-auth.guard';
import { IdempotencyKey } from '../../shared/http/idempotency-key.decorator';
import { CheckoutService } from './checkout.service';
import { CheckoutDto } from './dto/checkout.dto';

@Controller('orders')
@UseGuards(OptionalJwtAuthGuard)
@ApiBearerAuth()
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  @Post()
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  create(
    @Body() dto: CheckoutDto,
    @IdempotencyKey() key: string,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.checkout.checkout(dto, key, user);
  }
}
