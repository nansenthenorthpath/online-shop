import {
  CanActivate,
  ExecutionContext,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { Limit, RateLimiter } from './rate-limiter';

const RATE_LIMIT = 'rateLimit';

export const RateLimit = (name: string, limit: Limit) =>
  SetMetadata(RATE_LIMIT, { name, ...limit });

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: RateLimiter,
  ) {}

  async canActivate(context: ExecutionContext) {
    const rule = this.reflector.get<({ name: string } & Limit) | undefined>(
      RATE_LIMIT,
      context.getHandler(),
    );
    if (!rule) return true;
    const request = context.switchToHttp().getRequest<Request>();
    await this.limiter.enforce(`${rule.name}:${request.ip}`, rule);
    return true;
  }
}
