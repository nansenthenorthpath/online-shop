import { plainToInstance } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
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

  @IsOptional()
  @IsIn(['true', 'false'])
  SWAGGER_ENABLED?: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  RATE_LIMIT_SCALE?: number;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  RATE_LIMIT_PREFIX?: string;
}

export function validateEnvVariables(config: Record<string, unknown>) {
  const env = plainToInstance(EnvVariables, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(env);
  if (config.NODE_ENV === 'production') {
    for (const key of ['JWT_SECRET', 'PAYMENT_WEBHOOK_SECRET'] as const) {
      const value = config[key];
      if (
        typeof value === 'string' &&
        value.startsWith('local-development-only')
      ) {
        throw new Error(`${key} still has the local development value`);
      }
    }
  }

  if (errors.length > 0) {
    throw new Error(errors.toString());
  }

  return env;
}
