import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { AuthenticatedUser } from '../interfaces/auth-user.interface';

const OWNER = 'OWNER';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles?.length && !requiredPermissions?.length) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const user = request.user as AuthenticatedUser | undefined;
    if (!user) {
      throw new ForbiddenException('No authenticated user');
    }

    if (user.roles.includes(OWNER)) return true;

    if (requiredRoles?.length && !requiredRoles.some((r) => user.roles.includes(r))) {
      throw new ForbiddenException('Insufficient role');
    }

    if (
      requiredPermissions?.length &&
      !requiredPermissions.every((p) => user.permissions.includes(p))
    ) {
      throw new ForbiddenException('Insufficient permissions');
    }

    return true;
  }
}
