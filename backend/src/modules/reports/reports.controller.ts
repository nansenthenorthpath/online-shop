import { ApiOkResponse } from '@nestjs/swagger';
import {
  ConversionResponse,
  PaymentLogResponse,
  PromocodeStatsResponse,
  SalesDayResponse,
  TopProductResponse,
  WebhookLogResponse,
} from './dto/reports.response';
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

  @ApiOkResponse({ type: [SalesDayResponse] })
  @Get('reports/sales')
  sales(@Query() period: PeriodDto) {
    return this.reports.sales(period);
  }

  @ApiOkResponse({ type: ConversionResponse })
  @Get('reports/conversion')
  conversion(@Query() period: PeriodDto) {
    return this.reports.conversion(period);
  }

  @ApiOkResponse({ type: [TopProductResponse] })
  @Get('reports/top-products')
  topProducts(@Query() period: PeriodDto) {
    return this.reports.topProducts(period);
  }

  @ApiOkResponse({ type: [PromocodeStatsResponse] })
  @Get('reports/promocodes')
  promocodes(@Query() period: PeriodDto) {
    return this.reports.promocodes(period);
  }

  @ApiOkResponse({ type: [PaymentLogResponse] })
  @Get('payment-log')
  paymentLog(@Query() query: PaymentLogQueryDto) {
    return this.reports.paymentRequests(query);
  }

  @ApiOkResponse({ type: [WebhookLogResponse] })
  @Get('webhook-log')
  webhookLog(@Query() query: WebhookLogQueryDto) {
    return this.reports.webhooks(query);
  }
}
