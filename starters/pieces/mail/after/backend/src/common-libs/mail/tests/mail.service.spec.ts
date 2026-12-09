import { MailService } from '../mail.service';
import { fakeOutbox } from './fake-outbox';

describe('MailService', () => {
  it('enqueue only writes a row: the request never waits for the mail provider', async () => {
    const { prisma, rows } = fakeOutbox();
    await new MailService(prisma).enqueue({ to: 'a@example.org', subject: 'Hi', body: 'Hello' });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ to: 'a@example.org', subject: 'Hi', body: 'Hello', status: 'PENDING' });
  });
  it('enqueue can join the caller\'s transaction, so the mail exists only if the change is saved', async () => {
    const outer = fakeOutbox();
    const tx = fakeOutbox();
    await new MailService(outer.prisma).enqueue({ to: 'a@example.org', subject: 'Hi', body: 'x' }, tx.prisma);
    expect(outer.rows).toHaveLength(0);
    expect(tx.rows).toHaveLength(1);
  });
});
