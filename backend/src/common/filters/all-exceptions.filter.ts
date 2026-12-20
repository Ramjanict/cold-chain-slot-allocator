import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Response, Request } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: Record<string, unknown> = {
      statusCode: status,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred',
    };

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'object' && res !== null) {
        body = { statusCode: status, ...(res as Record<string, unknown>) };
      } else {
        body = { statusCode: status, message: res };
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        body = {
          statusCode: status,
          code: 'UNIQUE_CONSTRAINT_VIOLATION',
          message: 'A record with the same unique key already exists.',
          meta: exception.meta,
        };
      } else if (exception.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        body = {
          statusCode: status,
          code: 'RECORD_NOT_FOUND',
          message: 'Requested record was not found.',
        };
      } else {
        status = HttpStatus.BAD_REQUEST;
        body = {
          statusCode: status,
          code: `PRISMA_${exception.code}`,
          message: exception.message,
        };
      }
    } else if (exception instanceof Error) {
      this.logger.error(
        `Unhandled error on ${request.method} ${request.url}: ${exception.message}`,
        exception.stack,
      );
      body = {
        statusCode: status,
        code: 'INTERNAL_SERVER_ERROR',
        message: exception.message,
      };
    }

    response.status(status).json({
      success: false,
      ...body,
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }
}
