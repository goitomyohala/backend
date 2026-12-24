import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, map } from 'rxjs';
import { Request } from 'express';

export interface ApiResponse<T> {
  success: true;
  data: T;
  meta?: Record<string, unknown>;
}

@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<T, ApiResponse<T>> {
  intercept(context: ExecutionContext, next: CallHandler): Observable<ApiResponse<T>> {
    const request = context.switchToHttp().getRequest<Request>();
    const path = request.route?.path ?? '';

    return next.handle().pipe(
      map((data) => {
        // Allow handlers to return a pre-shaped envelope (e.g. paginated lists)
        // by passing { data, meta } — detected via a symbol-free convention:
        // services return raw data; controllers needing meta return
        // { __paginated: true, data, meta }.
        if (
          data &&
          typeof data === 'object' &&
          '__paginated' in (data as Record<string, unknown>)
        ) {
          const paginated = data as { data: T; meta: Record<string, unknown> };
          return { success: true, data: paginated.data, meta: paginated.meta };
        }
        if (path.includes('/health') || request.method === 'HEAD') {
          return { success: true, data };
        }
        return { success: true, data };
      }),
    );
  }
}
