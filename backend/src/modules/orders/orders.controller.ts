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
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
} from '@nestjs/swagger';
import type { Assert, Returns } from '../../shared/http/matches';
import {
  CheckoutResponse,
  DeliveryOptionResponse,
  ManagerOrderResponse,
  OrderPageResponse,
  OrderResponse,
} from './dto/orders.response';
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
import { CheckoutDto, DELIVERY_COSTS } from './dto/checkout.dto';
import {
  ChangeStatusDto,
  ManagerOrdersQueryDto,
  PageQueryDto,
} from './dto/orders-query.dto';
import { OrdersService } from './orders.service';
import { LIMITS } from '../../infra/rate-limit/limits';
import {
  RateLimit,
  RateLimitGuard,
} from '../../infra/rate-limit/rate-limit.guard';

@Controller('orders')
@UseGuards(OptionalJwtAuthGuard)
@ApiBearerAuth()
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  @Post()
  @UseGuards(RateLimitGuard)
  @RateLimit('checkout', LIMITS.ordersPerClient)
  @ApiCreatedResponse({ type: CheckoutResponse })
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
  @ApiOkResponse({ type: OrderResponse })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('token') token?: string,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.orders.findForBuyer(id, token, user);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOkResponse({ type: ManagerOrderResponse })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('token') token?: string,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.orders.cancelForBuyer(id, token, user);
  }
}

@Controller('delivery-options')
export class DeliveryController {
  @Get()
  @ApiOkResponse({ type: [DeliveryOptionResponse] })
  list() {
    return Object.entries(DELIVERY_COSTS).map(([method, cost]) => ({
      method,
      cost,
    }));
  }
}

@Controller('me/orders')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class MyOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @ApiOkResponse({ type: OrderPageResponse })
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
  @ApiOkResponse({ type: OrderPageResponse })
  list(@Query() query: ManagerOrdersQueryDto) {
    return this.orders.listAll(query);
  }

  @Get(':id')
  @ApiOkResponse({ type: ManagerOrderResponse })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.orders.findOne(id);
  }

  @Post(':id/status')
  @HttpCode(200)
  @ApiOkResponse({ type: ManagerOrderResponse })
  changeStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeStatusDto,
  ) {
    return this.orders.changeStatus(id, dto.status);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOkResponse({ type: ManagerOrderResponse })
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.orders.cancel(id);
  }
}

export type OrdersContract = [
  Assert<Returns<OrdersService['findForBuyer'], OrderResponse>>,
  Assert<Returns<OrdersService['findOne'], ManagerOrderResponse>>,
  Assert<Returns<OrdersService['listAll'], OrderPageResponse>>,
  Assert<Returns<CheckoutService['checkout'], CheckoutResponse>>,
];
