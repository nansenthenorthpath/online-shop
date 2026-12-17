import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { compare, hash } from 'bcryptjs';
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
  ) {}

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });
    if (!user || !(await compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Wrong email or password',
      });
    }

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
