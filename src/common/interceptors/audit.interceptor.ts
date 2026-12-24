import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { Request } from 'express';
import { AuditAction } from '@prisma/client';
import { AuditService } from '../../audit-logs/audit.service';
import { AuthenticatedUser } from '../interfaces/auth-user.interface';

const METHOD_ACTION: Record<string, AuditAction> = {
  POST: AuditAction.CREATE,
  PUT: AuditAction.UPDATE,
  PATCH: AuditAction.UPDATE,
  DELETE: AuditAction.DELETE,
};

const STATUS_ACTION: Record<string, AuditAction> = {
  PUBLISHED: AuditAction.PUBLISH,
  DRAFT: AuditAction.UNPUBLISH,
  ARCHIVED: AuditAction.UNPUBLISH,
};

/**
 * Writes an AuditLog row for every mutating request under /api/v1/admin/*.
 * Runs after the handler succeeds; failures are swallowed (never break requests).
 * Requests whose body carries a content `status` are logged as PUBLISH /
 * UNPUBLISH instead of the generic CREATE/UPDATE/DELETE.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly audit: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const method = request.method;
    const path: string = request.originalUrl ?? request.url;

    const isAdminMutation =
      path.includes('/admin/') && METHOD_ACTION[method] !== undefined;

    return next.handle().pipe(
      tap(async () => {
        if (!isAdminMutation) return;
        try {
          const user = request.user as AuthenticatedUser | undefined;
          const segments = path.split('/').filter(Boolean);
          // /api/v1/admin/<entity>/... → entity is segment after 'admin'
          const adminIdx = segments.indexOf('admin');
          const entityType = adminIdx >= 0 ? segments[adminIdx + 1] : undefined;
          const rawId = request.params?.id;
          const paramId = Array.isArray(rawId) ? rawId[0] : rawId;
          const candidate = paramId ?? segments[segments.length - 1];
          const entityId =
            typeof candidate === 'string' && /^[0-9a-f-]{36}$/i.test(candidate)
              ? candidate
              : null;

          const bodyStatus =
            typeof request.body?.status === 'string'
              ? request.body.status.toUpperCase()
              : undefined;
          const action =
            (bodyStatus && STATUS_ACTION[bodyStatus]) ?? METHOD_ACTION[method];

          await this.audit.log({
            actorId: user?.id ?? null,
            action,
            entityType,
            entityId,
            metadata: bodyStatus ? { status: bodyStatus } : undefined,
            ip: request.ip,
            userAgent: request.headers['user-agent'],
          });
        } catch {
          // audit must never break the request
        }
      }),
    );
  }
}
