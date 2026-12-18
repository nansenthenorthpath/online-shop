import { ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import type { Assert, Returns } from '../../shared/http/matches';
import { AccessTokenResponse, UserResponse } from './dto/auth.response';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Ip,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import type { AuthUser } from '../../shared/auth/auth.types';
import { CurrentUser } from '../../shared/auth/current-user.decorator';
import { JwtAuthGuard } from '../../shared/auth/jwt-auth.guard';
import { LIMITS } from '../../infra/rate-limit/limits';
import {
  RateLimit,
  RateLimitGuard,
} from '../../infra/rate-limit/rate-limit.guard';
import { LoginDto } from './dto/login.dto';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @ApiCreatedResponse({ type: UserResponse })
  @Post('register')
  @UseGuards(RateLimitGuard)
  @RateLimit('register', LIMITS.registerPerClient)
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @ApiOkResponse({ type: AccessTokenResponse })
  @Post('login')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  @RateLimit('login', LIMITS.loginPerClient)
  login(@Body() dto: LoginDto, @Ip() ip: string) {
    return this.authService.login(dto, ip);
  }

  @ApiOkResponse({ type: UserResponse })
  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  me(@CurrentUser() user: AuthUser) {
    return user;
  }
}

export type AuthContract = [
  Assert<Returns<AuthService['register'], UserResponse>>,
  Assert<Returns<AuthService['login'], AccessTokenResponse>>,
];
