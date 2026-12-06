import { UseInterceptors, applyDecorators } from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
import constants from '../constants';
import { IdempotencyInterceptor } from './idempotency.interceptor';

/**
 * Put on a route that creates or changes something and must not happen twice when a client
 * repeats the request (double click, retry after a timeout, flaky network).
 *
 * The client sends a header `Idempotency-Key: <a fresh uuid per action>`. The first request with
 * that key runs normally; a repeat with the same key gets the first answer back instead of
 * running again. Without the header the route behaves as usual.
 */
export function Idempotent() {
  return applyDecorators(
    UseInterceptors(IdempotencyInterceptor),
    ApiHeader({ name: constants().idempotency.header, required: false, description: 'A fresh uuid per action. A repeat with the same key returns the first answer.' }),
  );
}
