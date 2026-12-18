import { plainToInstance } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsString,
  IsUrl,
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

  @IsUrl({ require_tld: false, protocols: ['http', 'https'] })
  PAYMENT_API_URL: string;

  @IsString()
  @MinLength(16)
  PAYMENT_WEBHOOK_SECRET: string;

  @IsUrl({ require_tld: false, protocols: ['redis', 'rediss'] })
  REDIS_URL: string;

  @IsUrl({ require_tld: false, protocols: ['smtp', 'smtps'] })
  SMTP_URL: string;

  @IsString()
  @IsNotEmpty()
  MAIL_FROM: string;

  @IsUrl({ require_tld: false, protocols: ['http', 'https'] })
  PUBLIC_URL: string;

  @IsIn(['true', 'false'])
  JOBS_ENABLED: string;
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
