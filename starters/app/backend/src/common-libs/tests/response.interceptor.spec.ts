import { CallHandler, ExecutionContext, HttpStatus } from '@nestjs/common';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { lastValueFrom, of } from 'rxjs';
import { ResponseInterceptor } from '../api-response';

function contextFor(method: string, handler: () => void = () => undefined): ExecutionContext {
  return { getHandler: () => handler, switchToHttp: () => ({ getRequest: () => ({ method }) }) } as unknown as ExecutionContext;
}
const next = (data: unknown): CallHandler => ({ handle: () => of(data) });
const run = (ctx: ExecutionContext, data: unknown) => lastValueFrom(new ResponseInterceptor(new Reflector()).intercept(ctx, next(data)));

describe('ResponseInterceptor', () => {
  it('wraps the data in the standard shape', async () => {
    expect(await run(contextFor('GET'), { a: 1 })).toEqual({ statusCode: 200, status: 'success', message: 'Success', data: { a: 1 } });
  });
  it('reports 201 for a POST', async () => {
    expect((await run(contextFor('POST'), {})).statusCode).toBe(201);
  });
  it('follows @HttpCode when the handler sets one', async () => {
    const handler = () => undefined;
    Reflect.defineMetadata(HTTP_CODE_METADATA, HttpStatus.OK, handler);
    expect((await run(contextFor('POST', handler), {})).statusCode).toBe(200);
  });
  it('uses the handler\'s own message when it returns { message, data }', async () => {
    expect(await run(contextFor('GET'), { message: 'Saved', data: { id: 1 } })).toMatchObject({ message: 'Saved', data: { id: 1 } });
  });
  it('does not mistake a record that merely has a message field for that convention', async () => {
    expect(await run(contextFor('GET'), { message: 'hello', id: 7 })).toMatchObject({ message: 'Success', data: { message: 'hello', id: 7 } });
  });
  it('sends null, not undefined, when the handler returns nothing', async () => {
    expect((await run(contextFor('DELETE'), undefined)).data).toBeNull();
  });
});
