import { RolesGuard } from '../../../../src/common/guards/roles.guard';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

function ctx(user?: { id: string; email: string; roles: string[]; permissions: string[] }) {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

function guardWith(meta: { roles?: string[]; permissions?: string[] }) {
  const reflector = {
    getAllAndOverride: (key: string) =>
      key === 'roles' ? meta.roles : meta.permissions,
  } as unknown as Reflector;
  return new RolesGuard(reflector);
}

describe('RolesGuard', () => {
  it('allows when no roles/permissions required', () => {
    const guard = guardWith({});
    expect(guard.canActivate(ctx())).toBe(true);
  });

  it('OWNER bypasses role checks', () => {
    const guard = guardWith({ roles: ['ADMIN'], permissions: ['users:delete'] });
    expect(
      guard.canActivate(
        ctx({ id: '1', email: 'o@x.com', roles: ['OWNER'], permissions: [] }),
      ),
    ).toBe(true);
  });

  it('allows matching role', () => {
    const guard = guardWith({ roles: ['ADMIN', 'EDITOR'] });
    expect(
      guard.canActivate(
        ctx({ id: '1', email: 'a@x.com', roles: ['EDITOR'], permissions: [] }),
      ),
    ).toBe(true);
  });

  it('rejects non-matching role', () => {
    const guard = guardWith({ roles: ['ADMIN'] });
    expect(() =>
      guard.canActivate(
        ctx({ id: '1', email: 'e@x.com', roles: ['EDITOR'], permissions: [] }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('rejects missing permissions', () => {
    const guard = guardWith({ permissions: ['users:delete'] });
    expect(() =>
      guard.canActivate(
        ctx({ id: '1', email: 'a@x.com', roles: ['ADMIN'], permissions: [] }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('rejects unauthenticated user', () => {
    const guard = guardWith({ roles: ['ADMIN'] });
    expect(() => guard.canActivate(ctx())).toThrow(ForbiddenException);
  });
});
