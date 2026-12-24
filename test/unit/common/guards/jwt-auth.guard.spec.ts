import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from '../../../../src/common/guards/jwt-auth.guard';

function ctx(authorization?: string, isPublic = false) {
  const request: Record<string, unknown> = {};
  if (authorization) request.headers = { authorization };
  else request.headers = {};
  return {
    request,
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => ({}),
    getClass: () => ({}),
    isPublic,
  } as unknown as ExecutionContext & { request: Record<string, unknown> };
}

function guardWith(verify: jest.Mock, isPublic = false) {
  const reflector = {
    getAllAndOverride: jest.fn().mockReturnValue(isPublic),
  } as unknown as Reflector;
  const jwt = { verifyAsync: verify };
  const config = { get: jest.fn().mockReturnValue('a'.repeat(48)) };
  return new JwtAuthGuard(jwt as never, reflector, config as never);
}

describe('JwtAuthGuard', () => {
  it('allows public routes without a token', async () => {
    const guard = guardWith(jest.fn(), true);
    await expect(guard.canActivate(ctx(undefined, true))).resolves.toBe(true);
  });

  it('rejects requests with no Authorization header', async () => {
    const guard = guardWith(jest.fn());
    await expect(guard.canActivate(ctx())).rejects.toThrow(
      'Missing access token',
    );
  });

  it('rejects malformed Authorization headers', async () => {
    const guard = guardWith(jest.fn());
    await expect(guard.canActivate(ctx('Basic abc'))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects invalid/expired tokens', async () => {
    const verify = jest.fn().mockRejectedValue(new Error('jwt expired'));
    const guard = guardWith(verify);
    await expect(guard.canActivate(ctx('Bearer bad.token.here'))).rejects.toThrow(
      'Invalid or expired access token',
    );
  });

  it('attaches the authenticated user on valid tokens', async () => {
    const verify = jest.fn().mockResolvedValue({
      sub: 'u1',
      email: 'a@b.c',
      roles: ['ADMIN'],
      permissions: ['content:write'],
    });
    const guard = guardWith(verify);
    const c = ctx('Bearer good.token');
    await expect(guard.canActivate(c)).resolves.toBe(true);
    expect(verify).toHaveBeenCalledWith('good.token', {
      secret: 'a'.repeat(48),
    });
    expect((c as unknown as { request: { user: unknown } }).request.user).toEqual({
      id: 'u1',
      email: 'a@b.c',
      roles: ['ADMIN'],
      permissions: ['content:write'],
    });
  });
});
