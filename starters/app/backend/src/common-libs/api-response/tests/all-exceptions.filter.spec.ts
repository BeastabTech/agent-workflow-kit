import { ArgumentsHost, BadRequestException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AllExceptionsFilter } from '..';
import { fakeConfig } from '../../constants/tests/fake-config';

function run(error: unknown, env = 'development') {
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  const host = { switchToHttp: () => ({ getResponse: () => res, getRequest: () => ({ method: 'GET', url: '/x' }) }) };
  const filter = new AllExceptionsFilter(fakeConfig({ 'app.env': env }));
  jest.spyOn(filter['logger'], 'error').mockImplementation(() => undefined); // keep the test output clean
  filter.catch(error, host as unknown as ArgumentsHost);
  return res.json.mock.calls[0][0];
}
const prismaError = (code: string) => new Prisma.PrismaClientKnownRequestError('db', { code, clientVersion: 'test' });

describe('AllExceptionsFilter', () => {
  it('turns validator message lists into one 400 with the list in data.errors', () => {
    const body = run(new BadRequestException({ message: ['email must be an email'], error: 'Bad Request' }));
    expect(body).toEqual({ statusCode: 400, status: 'fail', message: 'Validation failed', data: { errors: ['email must be an email'] } });
  });
  it('passes our own messages through', () => {
    expect(run(new ForbiddenException('Admins only'))).toEqual({ statusCode: 403, status: 'fail', message: 'Admins only', data: null });
  });
  it('maps known database errors to the right status', () => {
    expect(run(prismaError('P2002')).statusCode).toBe(409);
    expect(run(prismaError('P2025')).statusCode).toBe(404);
    expect(run(prismaError('P2003')).statusCode).toBe(400);
  });
  it('shows an unknown error message in development and hides it in production', () => {
    expect(run(new Error('secret detail')).message).toBe('secret detail');
    expect(run(new Error('secret detail'), 'production')).toEqual({ statusCode: 500, status: 'fail', message: 'Internal server error', data: null });
  });
});
