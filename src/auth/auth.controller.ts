import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { Public } from '../common/decorators/public.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

const REFRESH_COOKIE = AuthService.refreshCookieName;

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.login(dto, this.meta(req));
    this.setRefreshCookie(res, result.refreshToken);
    return this.publicTokens(result);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Body() dto: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    // CSRF guard: when the refresh token comes from the cookie (browser flow),
    // require the Origin/Referer to match an allowed CORS origin.
    const fromCookie = !dto.refreshToken && !!req.cookies?.[REFRESH_COOKIE];
    if (fromCookie) this.assertSameOrigin(req);

    const refreshToken = dto.refreshToken ?? req.cookies?.[REFRESH_COOKIE];
    if (!refreshToken) throw new UnauthorizedException('Missing refresh token');
    const result = await this.auth.refresh(refreshToken, this.meta(req));
    this.setRefreshCookie(res, result.refreshToken);
    return this.publicTokens(result);
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(
    @Body() dto: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const fromCookie = !dto.refreshToken && !!req.cookies?.[REFRESH_COOKIE];
    if (fromCookie) this.assertSameOrigin(req);

    const refreshToken = dto.refreshToken ?? req.cookies?.[REFRESH_COOKIE];
    res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });
    return this.auth.logout(refreshToken, this.meta(req));
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('forgot-password')
  @HttpCode(200)
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.auth.forgotPassword(dto.email);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('reset-password')
  @HttpCode(200)
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto.token, dto.password);
  }

  @Get('me')
  me(@CurrentUser('id') userId: string) {
    return this.auth.me(userId);
  }

  private meta(req: Request) {
    return {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    };
  }

  private setRefreshCookie(res: Response, token: string) {
    res.cookie(REFRESH_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/v1/auth',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }

  /**
   * Rejects cookie-authenticated requests whose Origin/Referer is not in the
   * configured CORS allowlist. Requests with no Origin header (non-browser
   * clients, curl) are allowed through — they cannot carry ambient cookies
   * cross-site anyway, and SameSite=Lax already blocks cross-site POSTs.
   */
  private assertSameOrigin(req: Request) {
    const origin = req.headers.origin ?? req.headers.referer;
    if (!origin) return;
    const allowed = this.config.get<string[]>('app.corsOrigins') ?? [];
    let host: string;
    try {
      host = new URL(origin).host;
    } catch {
      throw new UnauthorizedException('Invalid Origin header');
    }
    const ok = allowed.some((o) => {
      try {
        return new URL(o).host === host;
      } catch {
        return false;
      }
    });
    if (!ok) throw new UnauthorizedException('Origin not allowed');
  }

  private publicTokens(result: {
    accessToken: string;
    refreshToken: string;
    refreshRecordId?: string;
    tokenType: string;
    expiresIn: string;
    user: unknown;
  }) {
    const { refreshRecordId: _id, ...rest } = result as Record<string, unknown>;
    return rest;
  }
}
