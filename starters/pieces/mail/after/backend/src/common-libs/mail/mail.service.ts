import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma';

export interface NewMail {
  to: string;
  subject: string;
  body: string;
}

/**
 * The only way the app sends mail: put it in the outbox. MailWorker sends it soon after, with
 * retries, so a slow or broken provider never slows a request or loses a mail.
 */
@Injectable()
export class MailService {
  constructor(private readonly prisma: PrismaService) {}

  /** Pass the transaction client (`tx`) to send the mail only if the rest of the change is saved. */
  async enqueue(mail: NewMail, client: Prisma.TransactionClient | PrismaService = this.prisma): Promise<void> {
    await client.mailOutbox.create({ data: mail });
  }
}
