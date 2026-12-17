import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../shared/auth/jwt-auth.guard';
import { Roles } from '../../shared/auth/roles.decorator';
import { RolesGuard } from '../../shared/auth/roles.guard';
import { CreatePromocodeDto, UpdatePromocodeDto } from './dto/promocode.dto';
import { PromocodesService } from './promocodes.service';

@Controller('admin/promocodes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@ApiBearerAuth()
export class PromocodesAdminController {
  constructor(private readonly promocodes: PromocodesService) {}

  @Get()
  list() {
    return this.promocodes.list();
  }

  @Post()
  create(@Body() dto: CreatePromocodeDto) {
    return this.promocodes.create(dto);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePromocodeDto,
  ) {
    return this.promocodes.update(id, dto);
  }
}
