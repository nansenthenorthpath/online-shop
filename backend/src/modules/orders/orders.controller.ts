import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import type { AuthUser } from '../../shared/auth/auth.types';
import { CurrentUser } from '../../shared/auth/current-user.decorator';
import {
  JwtAuthGuard,
  OptionalJwtAuthGuard,
} from '../../shared/auth/jwt-auth.guard';
import { Roles } from '../../shared/auth/roles.decorator';
import { RolesGuard } from '../../shared/auth/roles.guard';
import { IdempotencyKey } from '../../shared/http/idempotency-key.decorator';
import { CheckoutService } from './checkout.service';
import { CheckoutDto } from './dto/checkout.dto';
import {
  ChangeStatusDto,
  ManagerOrdersQueryDto,
  PageQueryDto,
} from './dto/orders-query.dto';
import { OrdersService } from './orders.service';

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

@Controller('orders')
@UseGuards(OptionalJwtAuthGuard)
@ApiBearerAuth()
export class BuyerOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('token') token?: string,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.orders.findForBuyer(id, token, user);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('token') token?: string,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.orders.cancelForBuyer(id, token, user);
  }
}

@Controller('me/orders')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class MyOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: PageQueryDto) {
    return this.orders.listOwn(user.id, query);
  }
}

@Controller('manager/orders')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.MANAGER)
@ApiBearerAuth()
export class ManagerOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  list(@Query() query: ManagerOrdersQueryDto) {
    return this.orders.listAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.orders.findOne(id);
  }

  @Post(':id/status')
  @HttpCode(200)
  changeStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeStatusDto,
  ) {
    return this.orders.changeStatus(id, dto.status);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.orders.cancel(id);
  }
}
