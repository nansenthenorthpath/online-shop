import { ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import { AddressResponse } from './address.response.dto';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { PrismaService } from '../../infra/prisma/prisma.service';
import type { AuthUser } from '../../shared/auth/auth.types';
import { CurrentUser } from '../../shared/auth/current-user.decorator';
import { JwtAuthGuard } from '../../shared/auth/jwt-auth.guard';
import { AddressDto } from '../orders/dto/checkout.dto';

@Controller('me/addresses')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class AddressesController {
  constructor(private readonly prisma: PrismaService) {}

  @ApiOkResponse({ type: [AddressResponse] })
  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.prisma.address.findMany({ where: { userId: user.id } });
  }

  @ApiCreatedResponse({ type: AddressResponse })
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: AddressDto) {
    return this.prisma.address.create({
      data: { city: dto.city, street: dto.street, userId: user.id },
    });
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const { count } = await this.prisma.address.deleteMany({
      where: { id, userId: user.id },
    });
    if (count === 0) throw new NotFoundException('Address not found');
  }
}
