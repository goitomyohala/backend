import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AuditAction } from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../database/prisma.service';
import { UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';
import { createHash, randomBytes } from 'crypto';
import * as argon2 from 'argon2';
import { MailService } from '../mail/mail.service';
import { AuditService } from '../audit-logs/audit.service';

const REFRESH_COOKIE = 'cobel_rt';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
  ) {}

  async login(dto: LoginDto, meta: { ip?: string; userAgent?: string }) {
    const user = await this.users.findByEmailWithRoles(dto.email);
    const auditBase = {
      actorId: user?.id ?? null,
      action: AuditAction.LOGIN,
      entityType: 'user',
      entityId: user?.id ?? null,
      ip: meta.ip,
      userAgent: meta.userAgent,
    } as const;

    if (!user || user.status !== 'ACTIVE' || !user.passwordHash) {
      await this.audit.log({
        ...auditBase,
        metadata: { email: dto.email, success: false, reason: 'invalid_credentials' },
      });
      throw new UnauthorizedException('Invalid credentials');
    }
    const valid = await argon2.verify(user.passwordHash, dto.password);
    if (!valid) {
      await this.audit.log({
        ...auditBase,
        metadata: { email: dto.email, success: false, reason: 'invalid_credentials' },
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    const authUser = this.users.toAuthenticatedUser(user);
    const tokens = await this.issueTokens(authUser, meta);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    await this.audit.log({ ...auditBase, metadata: { email: user.email, success: true } });
    return { user: this.sanitize(user), ...tokens };
  }

  async refresh(refreshToken: string | undefined, meta: { ip?: string; userAgent?: string }) {
    if (!refreshToken) throw new UnauthorizedException('Missing refresh token');

    const tokenHash = this.hashToken(refreshToken);
    const session = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } } } },
    });

    if (!session || session.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Reuse detection must run BEFORE the revoked check: rotation marks the
    // old token revokedAt + replacedById, so checking revokedAt first would
    // make this branch unreachable and a replayed token would never revoke
    // the session family.
    if (session.replacedById) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: session.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Refresh token reuse detected');
    }

    if (session.revokedAt) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const authUser = this.users.toAuthenticatedUser(session.user);
    const tokens = await this.issueTokens(authUser, meta);

    await this.prisma.refreshToken.update({
      where: { id: session.id },
      data: {
        revokedAt: new Date(),
        replacedById: tokens.refreshRecordId,
      },
    });

    return { user: this.sanitize(session.user), ...tokens };
  }

  async logout(refreshToken: string | undefined, meta?: { ip?: string; userAgent?: string }) {
    if (!refreshToken) return { success: true };
    const tokenHash = this.hashToken(refreshToken);
    const session = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true },
    });
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (session) {
      await this.audit.log({
        actorId: session.userId,
        action: AuditAction.LOGOUT,
        entityType: 'session',
        entityId: session.id,
        ip: meta?.ip,
        userAgent: meta?.userAgent,
      });
    }
    return { success: true };
  }

  async forgotPassword(email: string) {
    // Always return the same response — never reveal whether the email exists.
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });

    if (user && user.status === 'ACTIVE') {
      // Invalidate previous unused tokens for this user
      await this.prisma.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });

      const token = randomBytes(32).toString('base64url');
      await this.prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: this.hashToken(token),
          expiresAt: new Date(Date.now() + 60 * 60 * 1000), // 1 hour
        },
      });
      await this.mail.sendPasswordReset(user.email, token, user.name);
    }

    return { message: 'If an account exists, a reset link has been sent.' };
  }

  async resetPassword(token: string, newPassword: string) {
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash: this.hashToken(token) },
    });

    if (
      !record ||
      record.usedAt ||
      record.expiresAt < new Date()
    ) {
      throw new UnauthorizedException('Invalid or expired reset token');
    }

    const passwordHash = await argon2.hash(newPassword);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      // Revoke all sessions — force re-login everywhere
      this.prisma.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.audit.log({
      actorId: record.userId,
      action: AuditAction.UPDATE,
      entityType: 'user',
      entityId: record.userId,
      metadata: { event: 'password_reset' },
    });

    return { message: 'Password updated. Please sign in.' };
  }

  async me(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('User not found');
    return this.sanitize(user);
  }

  private async issueTokens(
    user: { id: string; email: string; roles: string[]; permissions: string[] },
    meta: { ip?: string; userAgent?: string },
  ) {
    const accessToken = await this.jwt.signAsync(
      {
        sub: user.id,
        email: user.email,
        roles: user.roles,
        permissions: user.permissions,
      },
      {
        secret: this.config.get<string>('app.jwt.accessSecret'),
        expiresIn: this.config.get<string>('app.jwt.accessTtl') ?? '15m',
      },
    );

    const refreshToken = randomBytes(48).toString('base64url');
    const expiresAt = new Date(
      Date.now() + this.parseTtl(this.config.get<string>('app.jwt.refreshTtl') ?? '7d'),
    );

    const record = await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hashToken(refreshToken),
        expiresAt,
        userAgent: meta.userAgent,
        ip: meta.ip,
      },
    });

    return {
      accessToken,
      refreshToken,
      refreshRecordId: record.id,
      tokenType: 'Bearer' as const,
      expiresIn: this.config.get<string>('app.jwt.accessTtl') ?? '15m',
    };
  }

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private parseTtl(ttl: string): number {
    const match = /^(\d+)([smhd])$/.exec(ttl);
    if (!match) return 7 * 24 * 60 * 60 * 1000;
    const n = parseInt(match[1], 10);
    const unit = match[2];
    const mult = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[unit]!;
    return n * mult;
  }

  private sanitize(user: { passwordHash?: string | null; [k: string]: unknown }) {
    const { passwordHash: _omit, ...rest } = user as Record<string, unknown>;
    return rest;
  }

  static readonly refreshCookieName = REFRESH_COOKIE;
}
