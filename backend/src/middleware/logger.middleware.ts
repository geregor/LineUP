import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';

@Injectable()
export class LoggerMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: Request, res: Response, next: NextFunction): void {
    const { method, originalUrl } = req;
    const start = Date.now();

    res.on('finish', () => {
      const duration = Date.now() - start;
      const { statusCode } = res;
      const authedReq = req as Request & { user?: { sub?: string; userId?: string } };
      const userId = authedReq.user?.sub ?? authedReq.user?.userId ?? null;
      const isProd = process.env.NODE_ENV === 'production';

      if (isProd) {
        this.logger.log(
          JSON.stringify({
            method,
            url: originalUrl,
            status: statusCode,
            durationMs: duration,
            userId,
          }),
        );
        return;
      }

      const color = statusCode >= 500 ? '\x1b[31m' : statusCode >= 400 ? '\x1b[33m' : '\x1b[32m';
      this.logger.log(
        `${color}${method} ${originalUrl} ${statusCode}\x1b[0m +${duration}ms${userId ? ` uid:${userId}` : ''}`,
      );
    });

    next();
  }
}
