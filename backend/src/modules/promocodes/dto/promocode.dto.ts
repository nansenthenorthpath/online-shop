import { PartialType } from '@nestjs/swagger';
import { PromocodeType } from '@prisma/client';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreatePromocodeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  code: string;

  @IsEnum(PromocodeType)
  type: PromocodeType;

  @IsInt()
  @Min(1)
  @Max(2147483647)
  value: number;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  minOrderAmount: number;

  @IsDateString({ strict: true, strictSeparator: true })
  startsAt: string;

  @IsDateString({ strict: true, strictSeparator: true })
  endsAt: string;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  totalLimit: number;

  @IsInt()
  @Min(1)
  @Max(2147483647)
  perCustomerLimit: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  categories?: string[];
}

export class UpdatePromocodeDto extends PartialType(CreatePromocodeDto) {}

export class ApplyPromocodeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  code: string;
}
