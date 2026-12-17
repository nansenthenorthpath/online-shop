import { IsInt, IsUUID, Max, Min } from 'class-validator';

export class SetQuantityDto {
  @IsInt()
  @Min(1)
  @Max(100_000)
  quantity: number;
}

export class AddItemDto extends SetQuantityDto {
  @IsUUID()
  variantId: string;
}
