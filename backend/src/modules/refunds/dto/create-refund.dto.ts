import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class RefundItemDto {
  @IsUUID()
  orderItemId: string;

  @IsInt()
  @Min(1)
  @Max(100_000)
  quantity: number;

  @IsOptional()
  @IsBoolean()
  restock?: boolean;
}

export class CreateRefundDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  amount?: number;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @ArrayUnique((item: RefundItemDto) => item.orderItemId)
  @ValidateNested({ each: true })
  @Type(() => RefundItemDto)
  items?: RefundItemDto[];

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}

export class QuoteRefundDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @ArrayUnique((item: RefundItemDto) => item.orderItemId)
  @ValidateNested({ each: true })
  @Type(() => RefundItemDto)
  items: RefundItemDto[];
}
