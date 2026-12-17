import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreateVariantDto {
  @IsString()
  @IsNotEmpty()
  sku: string;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  price: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2147483647)
  oldPrice?: number;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  stock: number;

  @IsOptional()
  @IsObject()
  attributes?: Record<string, string>;
}

export class UpdateVariantDto extends PartialType(CreateVariantDto) {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2147483647)
  expectedStock?: number;
}

export class CreateProductDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  description: string;

  @IsString()
  @IsNotEmpty()
  category: string;

  @IsOptional()
  @IsUrl()
  photoUrl?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CreateVariantDto)
  variants: CreateVariantDto[];
}

export class UpdateProductDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  category?: string;

  @IsOptional()
  @IsUrl()
  photoUrl?: string;
}
