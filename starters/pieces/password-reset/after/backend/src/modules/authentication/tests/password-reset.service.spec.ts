import { BadRequestException } from '@nestjs/common';
import { fakeConfig } from 'common-libs/constants/tests/fake-config';
import { MailService } from 'common-libs/mail';
import { PrismaService } from 'common-libs/prisma';
import { SessionService } from 'common-libs/session';
import { hashPassword, verifyPassword } from 'common-libs/utils/password';
import { createHash } from 'crypto';
import { PasswordResetService } from '../password-reset.service';

type Row = Record<string, any>;
const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

async function setup() {
  const users: Row[] = [{ id: 'u1', email: 'a@example.org', isActive: true, passwordHash: await hashPassword('old-password') }];
  const tokens: Row[] = [];
  const mails: Row[] = [];
  const match = (r: Row, w: Row) =>
    Object.entries(w).every(([k, v]) => (v && typeof v === 'object' && 'gt' in v ? r[k] > v.gt : r[k] === v));
  const prisma = {
    user: {
      findUnique: async ({ where }: Row) => users.find((u) => u.email === where.email || u.id === where.id) ?? null,
      update: async ({ where, data }: Row) => Object.assign(users.find((u) => u.id === where.id)!, data),
    },
    passwordResetToken: {
      count: async ({ where }: Row) => tokens.filter((t) => match(t, where)).length,
      create: async ({ data }: Row) => tokens.push({ createdAt: new Date(), usedAt: null, ...data }),
      findUnique: async ({ where }: Row) => tokens.find((t) => t.tokenHash === where.tokenHash) ?? null,
      updateMany: async ({ where, data }: Row) => {
        const hit = tokens.filter((t) => match(t, where));
        hit.forEach((t) => Object.assign(t, data));
        return { count: hit.length };
      },
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
  } as Row;
  const mail = { enqueue: jest.fn(async (m: Row) => void mails.push(m)) } as unknown as MailService;
  const sessions = { revokeAll: jest.fn(async () => 2), invalidateUser: jest.fn(async () => undefined) } as unknown as SessionService;
  const config = fakeConfig({ 'passwordReset.ttlMinutes': 30, 'passwordReset.maxPerHour': 3, 'passwordReset.linkUrl': 'http://app.test/reset-password' });
  const service = new PasswordResetService(prisma as unknown as PrismaService, mail, sessions, config);
  const tokenFromMail = () => /token=([A-Za-z0-9_-]+)/.exec(mails[mails.length - 1].body)![1];
  return { service, users, tokens, mails, sessions, tokenFromMail };
}

describe('PasswordResetService', () => {
  it('forgot: mails a link; only the token hash is stored, with an expiry', async () => {
    const { service, tokens, mails, tokenFromMail } = await setup();
    await service.forgot('A@Example.org');
    expect(mails).toHaveLength(1);
    expect(mails[0].body).toContain('http://app.test/reset-password?token=');
    const token = tokenFromMail();
    expect(tokens[0].tokenHash).toBe(sha256(token));
    expect(JSON.stringify(tokens)).not.toContain(token);
    expect(tokens[0].expiresAt.getTime()).toBeGreaterThan(Date.now() + 29 * 60 * 1000);
  });
  it('forgot: an unknown email gets the same answer and no mail', async () => {
    const { service, mails } = await setup();
    await expect(service.forgot('nobody@example.org')).resolves.toBeUndefined();
    expect(mails).toHaveLength(0);
  });
  it('forgot: at most maxPerHour links an hour per account, silently', async () => {
    const { service, mails } = await setup();
    for (let i = 0; i < 5; i++) await service.forgot('a@example.org');
    expect(mails).toHaveLength(3);
  });
  it('forgot: a new link makes the older ones stop working', async () => {
    const { service, tokenFromMail } = await setup();
    await service.forgot('a@example.org');
    const first = tokenFromMail();
    await service.forgot('a@example.org');
    await expect(service.reset(first, 'new-password-1')).rejects.toThrow(BadRequestException);
  });
  it('reset: sets the new password, works once, signs out every device, mails a notice', async () => {
    const { service, users, sessions, mails, tokenFromMail } = await setup();
    await service.forgot('a@example.org');
    const token = tokenFromMail();
    await service.reset(token, 'new-password-1');
    expect(await verifyPassword('new-password-1', users[0].passwordHash)).toBe(true);
    expect(sessions.revokeAll).toHaveBeenCalledWith('u1');
    expect(mails[mails.length - 1].subject).toMatch(/password was changed/i);
    await expect(service.reset(token, 'another-password')).rejects.toThrow(BadRequestException);
  });
  it('reset: an expired or unknown token is refused', async () => {
    const { service, tokens, tokenFromMail } = await setup();
    await service.forgot('a@example.org');
    const token = tokenFromMail();
    tokens[0].expiresAt = new Date(Date.now() - 1000);
    await expect(service.reset(token, 'new-password-1')).rejects.toThrow(BadRequestException);
    await expect(service.reset('not-a-token', 'new-password-1')).rejects.toThrow(BadRequestException);
  });
});
