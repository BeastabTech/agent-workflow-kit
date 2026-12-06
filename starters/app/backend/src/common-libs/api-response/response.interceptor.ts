import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { IResponseDto } from './response-dto';

/**
 * Wraps every successful answer as { statusCode, status, message, data }.
 * A handler normally returns just the data. To set the message too, return { message, data }.
 */
@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<IResponseDto> {
    // Nest writes the real status after interceptors run, so it cannot be read from the response
    // here. Work it out the way Nest does: @HttpCode if the handler has one, else 201 for POST, else 200.
    const fromDecorator = this.reflector.get<number | undefined>(HTTP_CODE_METADATA, context.getHandler());
    const method = context.switchToHttp().getRequest<{ method: string }>().method;
    const statusCode = fromDecorator ?? (method === 'POST' ? 201 : 200);

    return next.handle().pipe(
      map((result) => {
        const hasMessage = result && typeof result === 'object' && typeof result.message === 'string' && 'data' in result;
        return {
          statusCode,
          status: 'success' as const,
          message: hasMessage ? result.message : 'Success',
          data: (hasMessage ? result.data : result) ?? null,
        };
      }),
    );
  }
}
