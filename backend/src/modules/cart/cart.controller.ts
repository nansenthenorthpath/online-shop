import { ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import type { Assert, Returns } from '../../shared/http/matches';
import { CartResponse } from './dto/cart.response';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import type { AuthUser } from '../../shared/auth/auth.types';
import { CurrentUser } from '../../shared/auth/current-user.decorator';
import { OptionalJwtAuthGuard } from '../../shared/auth/jwt-auth.guard';
import { ApplyPromocodeDto } from '../promocodes/dto/promocode.dto';
import { CartService } from './cart.service';
import { LIMITS } from '../../infra/rate-limit/limits';
import {
  RateLimit,
  RateLimitGuard,
} from '../../infra/rate-limit/rate-limit.guard';
import { AddItemDto, SetQuantityDto } from './dto/cart.dto';

@Controller('carts')
@UseGuards(OptionalJwtAuthGuard)
@ApiBearerAuth()
export class CartController {
  constructor(private readonly carts: CartService) {}

  @ApiCreatedResponse({ type: CartResponse })
  @Post()
  create(@CurrentUser() user?: AuthUser) {
    return this.carts.create(user);
  }

  @ApiOkResponse({ type: CartResponse })
  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: AuthUser) {
    return this.carts.get(id, user);
  }

  @ApiCreatedResponse({ type: CartResponse })
  @Post(':id/items')
  addItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddItemDto,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.carts.addItem(id, dto, user);
  }

  @ApiOkResponse({ type: CartResponse })
  @Patch(':id/items/:variantId')
  setQuantity(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: SetQuantityDto,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.carts.setQuantity(id, variantId, dto.quantity, user);
  }

  @ApiOkResponse({ type: CartResponse })
  @Delete(':id/items/:variantId')
  removeItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.carts.removeItem(id, variantId, user);
  }

  @ApiCreatedResponse({ type: CartResponse })
  @Post(':id/promocode')
  @UseGuards(RateLimitGuard)
  @RateLimit('promocode', LIMITS.promocodesPerClient)
  applyPromocode(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApplyPromocodeDto,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.carts.applyPromocode(id, dto.code, user);
  }

  @ApiOkResponse({ type: CartResponse })
  @Delete(':id/promocode')
  removePromocode(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.carts.removePromocode(id, user);
  }

  @ApiCreatedResponse({ type: CartResponse })
  @Post(':id/accept-prices')
  acceptPrices(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.carts.acceptPrices(id, user);
  }
}

export type CartContract = Assert<Returns<CartService['get'], CartResponse>>;
