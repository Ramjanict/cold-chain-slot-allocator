import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request, Response } from 'express';
import { Observable, map } from 'rxjs';
import { RESPONSE_MESSAGE_KEY } from '../decorators/response-message.decorator';

export interface ApiResponseEnvelope<T> {
  success: boolean;
  statusCode: number;
  message: string;
  data: T;
}

@Injectable()
export class ResponseTransformInterceptor<T>
  implements NestInterceptor<T, ApiResponseEnvelope<T>>
{
  constructor(private readonly reflector: Reflector) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ApiResponseEnvelope<T>> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    const decoratorMessage = this.reflector.getAllAndOverride<string>(
      RESPONSE_MESSAGE_KEY,
      [context.getHandler(), context.getClass()],
    );

    return next.handle().pipe(
      map((payload: any) => {
        const statusCode = response.statusCode || 200;

        // If a handler already returned an explicit envelope with { message, data }, preserve its dynamic message
        if (
          payload &&
          typeof payload === 'object' &&
          '__envelopeMessage' in payload &&
          '__envelopeData' in payload
        ) {
          return {
            success: statusCode >= 200 && statusCode < 400,
            statusCode,
            message: String(payload.__envelopeMessage),
            data: payload.__envelopeData as T,
          };
        }

        const message =
          decoratorMessage || this.buildFallbackMessage(request.method, request.path);

        return {
          success: statusCode >= 200 && statusCode < 400,
          statusCode,
          message,
          data: (payload ?? null) as T,
        };
      }),
    );
  }

  private buildFallbackMessage(method: string, path: string): string {
    const cleaned = path
      .replace(/^\/api\/v1\/?/, '')
      .split('/')
      .filter((seg) => seg && !/^[0-9a-f-]{36}$/i.test(seg))
      .join(' ')
      .replace(/-/g, ' ');

    const resource = cleaned
      ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
      : 'Resource';

    switch (method.toUpperCase()) {
      case 'GET':
        return `${resource} retrieved successfully`;
      case 'POST':
        return `${resource} processed successfully`;
      case 'PATCH':
      case 'PUT':
        return `${resource} updated successfully`;
      case 'DELETE':
        return `${resource} deleted successfully`;
      default:
        return `${resource} request completed successfully`;
    }
  }
}
