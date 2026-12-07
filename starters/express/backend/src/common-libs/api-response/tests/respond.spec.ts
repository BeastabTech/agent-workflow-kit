import type { Response } from 'express';
import { ok } from '../respond';

const fakeRes = () => {
  const res = { statusCode: 0, body: undefined as unknown, status: jest.fn(), json: jest.fn() };
  res.status.mockImplementation((code: number) => ((res.statusCode = code), res));
  res.json.mockImplementation((body: unknown) => ((res.body = body), res));
  return res;
};

describe('ok', () => {
  it('wraps data in the standard shape with 200', () => {
    const res = fakeRes();
    ok(res as unknown as Response, { id: 1 });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ statusCode: 200, status: 'success', message: 'Success', data: { id: 1 } });
  });

  it('takes a status and a message, and sends null for no data', () => {
    const res = fakeRes();
    ok(res as unknown as Response, undefined, { statusCode: 201, message: 'Created' });
    expect(res.body).toEqual({ statusCode: 201, status: 'success', message: 'Created', data: null });
  });
});
