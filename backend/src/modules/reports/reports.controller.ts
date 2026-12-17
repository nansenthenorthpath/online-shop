import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../shared/auth/jwt-auth.guard';
import { Roles } from '../../shared/auth/roles.decorator';
import { RolesGuard } from '../../shared/auth/roles.guard';
import {
  PaymentLogQueryDto,
  PeriodDto,
  WebhookLogQueryDto,
} from './dto/reports.dto';
import { ReportsService } from './reports.service';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@ApiBearerAuth()
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('reports/sales')
  sales(@Query() period: PeriodDto) {
    return this.reports.sales(period);
  }

  @Get('reports/conversion')
  conversion(@Query() period: PeriodDto) {
    return this.reports.conversion(period);
  }

  @Get('reports/top-products')
  topProducts(@Query() period: PeriodDto) {
    return this.reports.topProducts(period);
  }

  @Get('reports/promocodes')
  promocodes(@Query() period: PeriodDto) {
    return this.reports.promocodes(period);
  }

  @Get('payment-log')
  paymentLog(@Query() query: PaymentLogQueryDto) {
    return this.reports.paymentRequests(query);
  }

  @Get('webhook-log')
  webhookLog(@Query() query: WebhookLogQueryDto) {
    return this.reports.webhooks(query);
  }
}
