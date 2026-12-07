import { Prisma } from '@prisma/client';
import { HttpError } from '../http-error';
import { fromPrisma } from '../prisma-error';

const known = (code: string) => new Prisma.PrismaClientKnownRequestError('db said no', { code, clientVersion: 'test' });

describe('fromPrisma', () => {
  it('maps the known codes to 409, 404 and 400', () => {
    expect(['P2002', 'P2025', 'P2003'].map((code) => (fromPrisma(known(code)) as HttpError).statusCode)).toEqual([409, 404, 400]);
    expect((fromPrisma(known('P2002')) as HttpError).message).toBe('Already exists');
  });
  it('leaves every other error as it is (it becomes a 500)', () => {
    const other = known('P1001');
    expect(fromPrisma(other)).toBe(other);
    const plain = new Error('x');
    expect(fromPrisma(plain)).toBe(plain);
  });
});
