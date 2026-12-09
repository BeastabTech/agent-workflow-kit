import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';

export interface MailMessage {
  id: string;
  to: string;
  subject: string;
  body: string;
}

/** Where mails actually go. Swap the provider here (SES, SendGrid, SMTP) and nothing else changes. */
export interface MailTransport {
  send(mail: MailMessage): Promise<void>;
}

/** Injection token for the transport: `{ provide: MAIL_TRANSPORT, useClass: MyProviderTransport }` in mail.module.ts. */
export const MAIL_TRANSPORT = Symbol('MAIL_TRANSPORT');

/**
 * Development and tests: each mail is a text file in `dir` (MAIL_DIR), so a reset link can be opened
 * from it. Never in production: a real transport must replace it there (mail.module.ts warns).
 */
export class FileMailTransport implements MailTransport {
  constructor(private readonly dir: string, private readonly from: string) {}

  async send(mail: MailMessage): Promise<void> {
    mkdirSync(this.dir, { recursive: true });
    writeFileSync(join(this.dir, `${Date.now()}-${mail.id}.txt`), `From: ${this.from}\nTo: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.body}\n`);
  }
}
