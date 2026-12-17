import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { PageQueryDto } from '../../orders/dto/orders-query.dto';

export class PeriodDto {
  @IsOptional()
  @IsDateString({ strict: true, strictSeparator: true })
  from?: string;

  @IsOptional()
  @IsDateString({ strict: true, strictSeparator: true })
  to?: string;
}

export const PAYMENT_LOG_TYPES = [
  'payment.create',
  'payment.status',
  'refund.create',
] as const;

export class PaymentLogQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(PAYMENT_LOG_TYPES)
  type?: string;
}

export class WebhookLogQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  type?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  result?: string;
}
