import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IResponseDto } from './response-dto';

/**
 * The only place an error becomes an HTTP answer. Same shape as a success, with status "fail".
 * Services throw Nest exceptions (NotFoundException, ConflictException, ...); anything else is
 * treated as a bug. With a database, map its known error codes here too (duplicate -> 409, ...).
 */
@Catch()
@Injectable()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Error');

  constructor(private readonly config: ConfigService) {}

  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const body = this.toBody(error);
    if (body.statusCode >= 500) {
      const req = http.getRequest<{ method: string; url: string }>();
      this.logger.error(`${req.method} ${req.url}`, error instanceof Error ? error.stack : String(error));
    }
    http.getResponse<{ status(code: number): { json(body: unknown): void } }>().status(body.statusCode).json(body);
  }

  private toBody(error: unknown): IResponseDto {
    const fail = (statusCode: number, message: string, data: unknown = null) => ({ statusCode, status: 'fail' as const, message, data });

    if (error instanceof HttpException) {
      const res = error.getResponse();
      const message = typeof res === 'string' ? res : (res as { message?: string | string[] }).message;
      // class-validator reports a list of messages: give one stable message and the list as data.
      if (Array.isArray(message)) return fail(error.getStatus(), 'Validation failed', { errors: message });
      return fail(error.getStatus(), message ?? error.message);
    }
    // Anything else is a bug. Never show its text to callers in production: it can leak internals.
    const isProduction = this.config.get<string>('app.env') === 'production';
    return fail(500, !isProduction && error instanceof Error ? error.message : 'Internal server error');
  }
}
