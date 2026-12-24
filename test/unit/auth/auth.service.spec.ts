import { UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { AuthService } from '../../../src/auth/auth.service';
import { AuditAction } from '@prisma/client';

const PASSWORD = 'CorrectHorse1!';

function dbUser(overrides: Record<string, unknown> = {}) {
  return {
    id: 'user-1',
    email: 'admin@cobel.tech',
    name: 'Admin',
    status: 'ACTIVE',
    passwordHash: null as string | null,
    roles: [
      {
        role: {
          name: 'ADMIN',
          permissions: [{ permission: { name: 'content:write' } }],
        },
      },
    ],
    ...overrides,
  };
}

function makeDeps() {
  const prisma = {
    user: { update: jest.fn().mockResolvedValue({}), findUnique: jest.fn() },
    refreshToken: {
      findUnique: jest.fn(),
      create: jest.fn().mockResolvedValue({ id: 'rec-new' }),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    passwordResetToken: {
      findUnique: jest.fn(),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
  };
  const users = {
    findByEmailWithRoles: jest.fn(),
    findById: jest.fn(),
    toAuthenticatedUser: jest.fn((u: { id: string; email: string }) => ({
      id: u.id,
      email: u.email,
      roles: ['ADMIN'],
      permissions: ['content:write'],
    })),
  };
  const jwt = { signAsync: jest.fn().mockResolvedValue('signed.access.token') };
  const config = {
    get: jest.fn((key: string) => {
      const map: Record<string, string> = {
        'app.jwt.accessSecret': 'a'.repeat(48),
        'app.jwt.accessTtl': '15m',
        'app.jwt.refreshTtl': '7d',
      };
      return map[key];
    }),
  };
  const mail = { sendPasswordReset: jest.fn().mockResolvedValue({ sent: false }) };
  const audit = { log: jest.fn().mockResolvedValue(undefined) };
  return { prisma, users, jwt, config, mail, audit };
}

type Deps = ReturnType<typeof makeDeps>;

function makeService(deps: Deps) {
  return new AuthService(
    deps.prisma as never,
    deps.users as never,
    deps.jwt as never,
    deps.config as never,
    deps.mail as never,
    deps.audit as never,
  );
}

describe('AuthService', () => {
  let deps: Deps;
  let service: AuthService;
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await argon2.hash(PASSWORD);
  });

  beforeEach(() => {
    deps = makeDeps();
    service = makeService(deps);
  });

  describe('login', () => {
    const meta = { ip: '1.2.3.4', userAgent: 'jest' };

    it('issues tokens and audits a successful login', async () => {
      deps.users.findByEmailWithRoles.mockResolvedValue(dbUser({ passwordHash }));
      const result = await service.login(
        { email: 'admin@cobel.tech', password: PASSWORD },
        meta,
      );
      expect(result.accessToken).toBe('signed.access.token');
      expect(result.refreshToken).toBeTruthy();
      expect(deps.prisma.refreshToken.create).toHaveBeenCalled();
      expect(deps.prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { lastLoginAt: expect.any(Date) } }),
      );
      expect(deps.audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: AuditAction.LOGIN,
          actorId: 'user-1',
          metadata: expect.objectContaining({ success: true }),
        }),
      );
      expect(result.user).not.toHaveProperty('passwordHash');
    });

    it('rejects a wrong password and audits the failure', async () => {
      deps.users.findByEmailWithRoles.mockResolvedValue(dbUser({ passwordHash }));
      await expect(
        service.login({ email: 'admin@cobel.tech', password: 'wrong-pass' }, meta),
      ).rejects.toThrow(UnauthorizedException);
      expect(deps.audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: AuditAction.LOGIN,
          metadata: expect.objectContaining({ success: false }),
        }),
      );
      expect(deps.prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('rejects unknown email with the same error (no enumeration)', async () => {
      deps.users.findByEmailWithRoles.mockResolvedValue(null);
      await expect(
        service.login({ email: 'nobody@cobel.tech', password: PASSWORD }, meta),
      ).rejects.toThrow('Invalid credentials');
    });

    it('rejects suspended accounts', async () => {
      deps.users.findByEmailWithRoles.mockResolvedValue(
        dbUser({ passwordHash, status: 'SUSPENDED' }),
      );
      await expect(
        service.login({ email: 'admin@cobel.tech', password: PASSWORD }, meta),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('refresh', () => {
    const meta = { ip: '1.2.3.4', userAgent: 'jest' };
    const session = (overrides: Record<string, unknown> = {}) => ({
      id: 'sess-1',
      userId: 'user-1',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      replacedById: null,
      user: dbUser(),
      ...overrides,
    });

    it('rotates the token and links the replacement', async () => {
      deps.prisma.refreshToken.findUnique.mockResolvedValue(session());
      const result = await service.refresh('raw-token', meta);
      expect(result.accessToken).toBe('signed.access.token');
      expect(deps.prisma.refreshToken.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'sess-1' },
          data: expect.objectContaining({
            revokedAt: expect.any(Date),
            replacedById: 'rec-new',
          }),
        }),
      );
    });

    it('reuse of a rotated token revokes the whole session family', async () => {
      deps.prisma.refreshToken.findUnique.mockResolvedValue(
        session({ replacedById: 'sess-2' }),
      );
      await expect(service.refresh('stolen-token', meta)).rejects.toThrow(
        'Refresh token reuse detected',
      );
      expect(deps.prisma.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'user-1', revokedAt: null },
          data: { revokedAt: expect.any(Date) },
        }),
      );
    });

    it('rejects revoked and expired tokens', async () => {
      deps.prisma.refreshToken.findUnique.mockResolvedValue(
        session({ revokedAt: new Date() }),
      );
      await expect(service.refresh('t', meta)).rejects.toThrow(
        'Invalid refresh token',
      );

      deps.prisma.refreshToken.findUnique.mockResolvedValue(
        session({ expiresAt: new Date(Date.now() - 1000) }),
      );
      await expect(service.refresh('t', meta)).rejects.toThrow(
        'Invalid refresh token',
      );
    });

    it('requires a token', async () => {
      await expect(service.refresh(undefined, meta)).rejects.toThrow(
        'Missing refresh token',
      );
    });
  });

  describe('logout', () => {
    it('revokes the session and audits LOGOUT', async () => {
      deps.prisma.refreshToken.findUnique.mockResolvedValue({
        id: 'sess-1',
        userId: 'user-1',
      });
      await service.logout('raw-token', { ip: '1.2.3.4' });
      expect(deps.prisma.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { revokedAt: expect.any(Date) } }),
      );
      expect(deps.audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: AuditAction.LOGOUT, actorId: 'user-1' }),
      );
    });

    it('is a no-op without a token', async () => {
      await expect(service.logout(undefined)).resolves.toEqual({ success: true });
      expect(deps.prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('password reset', () => {
    it('forgot-password returns the same response for unknown emails', async () => {
      deps.prisma.user.findUnique.mockResolvedValue(null);
      const res = await service.forgotPassword('ghost@cobel.tech');
      expect(res.message).toContain('If an account exists');
      expect(deps.mail.sendPasswordReset).not.toHaveBeenCalled();
    });

    it('forgot-password issues a hashed, expiring token for real users', async () => {
      deps.prisma.user.findUnique.mockResolvedValue(dbUser({ passwordHash }));
      await service.forgotPassword('admin@cobel.tech');
      const created = deps.prisma.passwordResetToken.create.mock.calls[0][0].data;
      expect(created.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(created.expiresAt.getTime()).toBeGreaterThan(Date.now());
      expect(deps.mail.sendPasswordReset).toHaveBeenCalled();
    });

    it('reset-password rejects invalid/expired/used tokens', async () => {
      deps.prisma.passwordResetToken.findUnique.mockResolvedValue(null);
      await expect(service.resetPassword('bad', 'NewPass123')).rejects.toThrow(
        'Invalid or expired reset token',
      );

      deps.prisma.passwordResetToken.findUnique.mockResolvedValue({
        id: 'prt-1',
        userId: 'user-1',
        usedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
      });
      await expect(service.resetPassword('bad', 'NewPass123')).rejects.toThrow(
        'Invalid or expired reset token',
      );
    });

    it('reset-password updates hash, burns token and revokes sessions', async () => {
      deps.prisma.passwordResetToken.findUnique.mockResolvedValue({
        id: 'prt-1',
        userId: 'user-1',
        usedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
      });
      await service.resetPassword('good-token', 'NewPass123');
      expect(deps.prisma.$transaction).toHaveBeenCalled();
      expect(deps.prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'user-1' },
          data: { passwordHash: expect.any(String) },
        }),
      );
      expect(deps.prisma.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'user-1', revokedAt: null },
        }),
      );
      expect(deps.audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: AuditAction.UPDATE,
          entityType: 'user',
          entityId: 'user-1',
        }),
      );
    });
  });
});
