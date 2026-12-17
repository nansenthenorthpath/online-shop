import { Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export const DELIVERY_COSTS = {
  COURIER: 7000,
  POST: 5000,
  PICKUP: 0,
} as const;

export type DeliveryMethod = keyof typeof DELIVERY_COSTS;

export class AddressDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  city: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  street: string;
}

export class CheckoutDto {
  @IsUUID()
  cartId: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsIn(Object.keys(DELIVERY_COSTS))
  deliveryMethod: DeliveryMethod;

  @ValidateNested()
  @Type(() => AddressDto)
  @IsNotEmpty()
  address: AddressDto;
}
