import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { TooManyRequestsException } from './too-many-requests.exception';

export type Limit = { limit: number; windowSeconds: number };

@Injectable()
export class RateLimiter implements OnModuleDestroy {
  private readonly logger = new Logger(RateLimiter.name);
  private readonly redis: Redis;
  private readonly prefix: string;
  private readonly scale: number;

  constructor(config: ConfigService) {
    this.redis = new Redis(config.getOrThrow<string>('REDIS_URL'), {
      maxRetriesPerRequest: 1,
    });
    this.redis.on('error', (error) =>
      this.logger.warn(`Rate limit store: ${String(error)}`),
    );
    this.prefix = config.get<string>('RATE_LIMIT_PREFIX') ?? 'rl';
    this.scale = Number(process.env.RATE_LIMIT_SCALE ?? 1);
  }

  async onModuleDestroy() {
    await this.redis.quit().catch(() => undefined);
  }

  async hit(key: string, { limit, windowSeconds }: Limit) {
    const name = `${this.prefix}:${key}`;
    try {
      const results = await this.redis
        .multi()
        .set(name, 0, 'EX', windowSeconds, 'NX')
        .incr(name)
        .ttl(name)
        .exec();
      const count = Number(results?.[1]?.[1] ?? 0);
      const ttl = Number(results?.[2]?.[1] ?? windowSeconds);
      return {
        allowed: count <= limit * this.scale,
        retryAfter: ttl > 0 ? ttl : windowSeconds,
      };
    } catch (error) {
      this.logger.warn(`Rate limit skipped for ${key}: ${String(error)}`);
      return { allowed: true, retryAfter: 0 };
    }
  }

  async enforce(key: string, limit: Limit) {
    const { allowed, retryAfter } = await this.hit(key, limit);
    if (!allowed) {
      this.logger.warn(`Rate limit reached: ${key.split(':')[0]}`);
      throw new TooManyRequestsException(retryAfter);
    }
  }

  async isBlocked(key: string, { limit }: Limit) {
    try {
      const value = await this.redis.get(`${this.prefix}:${key}`);
      if (Number(value ?? 0) < limit * this.scale) return 0;
      return Math.max(await this.redis.ttl(`${this.prefix}:${key}`), 1);
    } catch {
      return 0;
    }
  }

  async reset(key: string) {
    await this.redis.del(`${this.prefix}:${key}`).catch(() => undefined);
  }
}
