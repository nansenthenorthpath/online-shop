import { plainToInstance } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsString,
  MinLength,
  Max,
  Min,
  validateSync,
} from 'class-validator';

class EnvVariables {
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number;
  @IsString()
  @IsNotEmpty()
  DATABASE_URL: string;

  @IsString()
  @MinLength(32)
  JWT_SECRET: string;
}

export function validateEnvVariables(config: Record<string, unknown>) {
  const env = plainToInstance(EnvVariables, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(env);

  if (errors.length > 0) {
    throw new Error(errors.toString());
  }

  return env;
}
