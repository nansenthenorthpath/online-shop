import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { compare, hash } from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { LIMITS } from '../../infra/rate-limit/limits';
import { RateLimiter } from '../../infra/rate-limit/rate-limiter';
import { TooManyRequestsException } from '../../infra/rate-limit/too-many-requests.exception';
import { CartService } from '../cart/cart.service';
import { LoginDto } from './dto/login.dto';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly carts: CartService,
    private readonly limiter: RateLimiter,
  ) {}

  private readonly dummyHash = hash(randomUUID(), 12);

  async login(dto: LoginDto, ip: string) {
    const email = dto.email.toLowerCase();
    const failures = {
      client: `login-failed:${email}:${ip}`,
      account: `login-failed:${email}`,
    };
    const blocked = Math.max(
      await this.limiter.isBlocked(
        failures.client,
        LIMITS.loginFailuresPerClient,
      ),
      await this.limiter.isBlocked(
        failures.account,
        LIMITS.loginFailuresPerAccount,
      ),
    );
    if (blocked) throw new TooManyRequestsException(blocked);

    const user = await this.prisma.user.findUnique({ where: { email } });
    const matches = await compare(
      dto.password,
      user?.passwordHash ?? (await this.dummyHash),
    );
    if (!user || !matches) {
      await this.limiter.hit(failures.client, LIMITS.loginFailuresPerClient);
      await this.limiter.hit(failures.account, LIMITS.loginFailuresPerAccount);
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Wrong email or password',
      });
    }
    await this.limiter.reset(failures.client);

    if (dto.cartId) await this.carts.mergeGuestCart(dto.cartId, user.id);

    return { accessToken: await this.jwt.signAsync({ sub: user.id }) };
  }

  async register(dto: RegisterDto) {
    const passwordHash = await hash(dto.password, 12);

    try {
      return await this.prisma.user.create({
        data: { email: dto.email.toLowerCase(), passwordHash },
        select: { id: true, email: true, role: true },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException({
          code: 'EMAIL_TAKEN',
          message: 'This email is already registered',
        });
      }
      throw error;
    }
  }
}
