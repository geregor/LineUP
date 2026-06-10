import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Response } from 'express';
import { ApiError } from './errors';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();

    if (exception instanceof ApiError) {
      const status = mapApiErrorToStatus(exception.code);
      return res.status(status).json({
        error: {
          code: exception.code,
          message: exception.message,
          details: exception.details ?? [],
        },
      });
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      if (status >= 500) Sentry.captureException(exception);

      const response = exception.getResponse() as any;
      const message =
        typeof response?.message === 'string'
          ? response.message
          : Array.isArray(response?.message)
            ? 'Проверьте введённые данные'
            : exception.message;

      const details = Array.isArray(response?.message)
        ? response.message.map((m: string) => ({ message: m }))
        : [];

      return res.status(status).json({
        error: {
          code:
            status === 401
              ? 'UNAUTHORIZED'
              : status === 404
                ? 'NOT_FOUND'
                : 'VALIDATION_ERROR',
          message,
          details,
        },
      });
    }

    Sentry.captureException(exception);
    return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Внутренняя ошибка сервера',
        details: [],
      },
    });
  }
}

function mapApiErrorToStatus(code: string): number {
  switch (code) {
    case 'UNAUTHORIZED':
      return 401;
    case 'FORBIDDEN':
      return 403;
    case 'NOT_FOUND':
      return 404;
    case 'CONFLICT':
      return 409;
    default:
      return 400;
  }
}
