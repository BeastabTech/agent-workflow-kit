import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma';
import { MAIL_TRANSPORT, MailTransport } from './mail.transport';

const STUCK_MS = 5 * 60 * 1000; // a mail SENDING for longer: the copy that took it stopped, give it back

/**
 * Sends due outbox rows every mail.pollMs (MAIL_POLL_MS; 0 = off, tests call runOnce). Each row is
 * claimed with one conditional update (PENDING -> SENDING), so when several API copies run, each mail
 * is sent by one of them. A failure waits retryBaseSec, then twice that, ... and after maxAttempts
 * the row is FAILED and kept with its last error.
 */
@Injectable()
export class MailWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MailWorker.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(MAIL_TRANSPORT) private readonly transport: MailTransport,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    const pollMs = this.config.get<number>('mail.pollMs') ?? 0;
    if (pollMs > 0) this.timer = setInterval(() => void this.tick(), pollMs).unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  /** One pass: send what is due now. Returns how many were sent. */
  async runOnce(): Promise<number> {
    await this.prisma.mailOutbox.updateMany({ where: { status: 'SENDING', lockedAt: { lt: new Date(Date.now() - STUCK_MS) } }, data: { status: 'PENDING', lockedAt: null } });
    const due = await this.prisma.mailOutbox.findMany({
      where: { status: 'PENDING', nextAttemptAt: { lte: new Date() } },
      orderBy: { createdAt: 'asc' },
      take: this.config.get<number>('mail.batchSize'),
      select: { id: true },
    });
    let sent = 0;
    for (const { id } of due) {
      const { count } = await this.prisma.mailOutbox.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'SENDING', lockedAt: new Date() } });
      if (count !== 1) continue; // another copy took it first
      if (await this.deliver(id)) sent++;
    }
    return sent;
  }

  private async deliver(id: string): Promise<boolean> {
    const mail = await this.prisma.mailOutbox.findUniqueOrThrow({ where: { id } });
    try {
      await this.transport.send(mail);
      await this.prisma.mailOutbox.update({ where: { id }, data: { status: 'SENT', sentAt: new Date(), lockedAt: null } });
      return true;
    } catch (error) {
      const attempts = mail.attempts + 1;
      const giveUp = attempts >= (this.config.get<number>('mail.maxAttempts') as number);
      const waitMs = (this.config.get<number>('mail.retryBaseSec') as number) * 1000 * 2 ** (attempts - 1);
      const lastError = (error instanceof Error ? error.message : String(error)).slice(0, 500);
      await this.prisma.mailOutbox.update({
        where: { id },
        data: { attempts, lastError, lockedAt: null, status: giveUp ? 'FAILED' : 'PENDING', nextAttemptAt: new Date(Date.now() + waitMs) },
      });
      this.logger.warn(`mail ${id} to ${mail.to} not sent (attempt ${attempts}${giveUp ? ', giving up' : ''}): ${lastError}`);
      return false;
    }
  }

  private async tick(): Promise<void> {
    if (this.running) return; // the previous pass is still sending
    this.running = true;
    try {
      await this.runOnce();
    } catch (error) {
      this.logger.error('mail pass failed', error instanceof Error ? error.stack : String(error));
    } finally {
      this.running = false;
    }
  }
}
