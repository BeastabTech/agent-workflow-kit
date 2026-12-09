import { mkdtempSync, readdirSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { FileMailTransport } from '../mail.transport';

describe('FileMailTransport', () => {
  it('writes each mail as a readable file, for local development and tests', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mail-'));
    await new FileMailTransport(dir, 'App <no-reply@example.com>').send({ id: 'm1', to: 'a@example.org', subject: 'Reset', body: 'Open http://x/?token=abc' });
    const files = readdirSync(dir);
    expect(files).toHaveLength(1);
    expect(readFileSync(join(dir, files[0]), 'utf8')).toBe('From: App <no-reply@example.com>\nTo: a@example.org\nSubject: Reset\n\nOpen http://x/?token=abc\n');
  });
});
