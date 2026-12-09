import { fakeConfig } from '../../constants/tests/fake-config';
import { MailWorker } from '../mail.worker';
import { MailMessage, MailTransport } from '../mail.transport';
import { fakeOutbox } from './fake-outbox';

function setup(transport: MailTransport) {
  const outbox = fakeOutbox();
  const config = fakeConfig({ 'mail.pollMs': 0, 'mail.batchSize': 10, 'mail.maxAttempts': 3, 'mail.retryBaseSec': 30 });
  const worker = new MailWorker(outbox.prisma, transport, config);
  jest.spyOn(worker['logger'], 'warn').mockImplementation(() => undefined);
  const add = (to = 'a@example.org') => outbox.mailOutbox.create({ data: { to, subject: 's', body: 'b' } });
  return { ...outbox, worker, add };
}

describe('MailWorker', () => {
  it('sends due mails once and marks them SENT', async () => {
    const sent: MailMessage[] = [];
    const { worker, add, rows } = setup({ send: async (m) => void sent.push(m) });
    await add();
    await add('b@example.org');
    expect(await worker.runOnce()).toBe(2);
    expect(await worker.runOnce()).toBe(0);
    expect(sent.map((m) => m.to)).toEqual(['a@example.org', 'b@example.org']);
    expect(rows.every((r) => r.status === 'SENT' && r.sentAt)).toBe(true);
  });
  it('a failure is retried later with a growing wait, then given up after maxAttempts', async () => {
    const { worker, add, rows } = setup({ send: async () => { throw new Error('provider down'); } });
    await add();
    await worker.runOnce();
    expect(rows[0]).toMatchObject({ status: 'PENDING', attempts: 1, lastError: 'provider down' });
    const wait1 = (rows[0].nextAttemptAt as Date).getTime() - Date.now();
    expect(wait1).toBeGreaterThan(25_000);
    rows[0].nextAttemptAt = new Date(0);
    await worker.runOnce();
    const wait2 = (rows[0].nextAttemptAt as Date).getTime() - Date.now();
    expect(wait2).toBeGreaterThan(wait1);
    rows[0].nextAttemptAt = new Date(0);
    await worker.runOnce();
    expect(rows[0]).toMatchObject({ status: 'FAILED', attempts: 3 });
  });
  it('a mail another API copy already claimed is skipped', async () => {
    const send = jest.fn(async () => undefined);
    const { worker, add, rows, mailOutbox } = setup({ send });
    await add();
    mailOutbox.findMany.mockImplementationOnce(async () => {
      rows[0].status = 'SENDING'; // the other copy claimed it between our read and our claim
      return [rows[0]];
    });
    expect(await worker.runOnce()).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });
  it('a mail stuck in SENDING (a copy crashed) goes back to the queue', async () => {
    const send = jest.fn(async () => undefined);
    const { worker, add, rows } = setup({ send });
    await add();
    Object.assign(rows[0], { status: 'SENDING', lockedAt: new Date(Date.now() - 10 * 60 * 1000) });
    expect(await worker.runOnce()).toBe(1);
  });
});
