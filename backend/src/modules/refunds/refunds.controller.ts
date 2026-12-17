import {
  Body,
  Controller,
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
import { CreateRefundDto } from './dto/create-refund.dto';
import { RefundsService } from './refunds.service';

@Controller('manager/orders/:id/refunds')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.MANAGER)
@ApiBearerAuth()
export class RefundsController {
  constructor(private readonly refunds: RefundsService) {}

  @Post()
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  create(
    @Param('id', ParseUUIDPipe) orderId: string,
    @Body() dto: CreateRefundDto,
    @IdempotencyKey() key: string,
  ) {
    return this.refunds.create(orderId, dto, key);
  }
}
