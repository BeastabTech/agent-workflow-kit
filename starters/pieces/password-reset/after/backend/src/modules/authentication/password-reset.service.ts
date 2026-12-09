import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { auditUpdate } from 'common-libs/audit';
import { MailService } from 'common-libs/mail';
import { PrismaService } from 'common-libs/prisma';
import { SessionService } from 'common-libs/session';
import { hashPassword } from 'common-libs/utils/password';
import { createHash, randomBytes } from 'crypto';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const HOUR = 60 * 60 * 1000;

/**
 * Forgot / reset password.
 * forgot: always the same answer, whether the email has an account or not, so it reveals nothing.
 * reset: the token is used up and the password changed in one transaction, so a link works once
 * even when it is clicked twice at the same moment; then every device is signed out.
 */
@Injectable()
export class PasswordResetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly sessionService: SessionService,
    private readonly config: ConfigService,
  ) {}

  async forgot(rawEmail: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email: rawEmail.trim().toLowerCase() } });
    if (!user?.isActive) return; // nothing to send; the caller answers exactly as for a real account
    const recent = await this.prisma.passwordResetToken.count({ where: { userId: user.id, createdAt: { gt: new Date(Date.now() - HOUR) } } });
    if (recent >= this.setting('maxPerHour')) return; // stops mail flooding of one inbox, silently
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + this.setting('ttlMinutes') * 60 * 1000);
    await this.prisma.$transaction(async (tx) => {
      // Only the newest link works: an older one in an old mail or a forwarded message is dead.
      await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
      await tx.passwordResetToken.create({ data: { tokenHash: sha256(token), userId: user.id, expiresAt } });
      await this.mail.enqueue(
        {
          to: user.email,
          subject: 'Reset your password',
          body: `Open this link within ${this.setting('ttlMinutes')} minutes to choose a new password:\n${this.config.get<string>('passwordReset.linkUrl')}?token=${token}\n\nIf you did not ask for this, ignore this mail: your password stays the same.`,
        },
        tx,
      );
    });
  }

  async reset(token: string, newPassword: string): Promise<void> {
    const invalid = new BadRequestException('This reset link is invalid or has expired. Ask for a new one.');
    const tokenHash = sha256(token);
    const passwordHash = await hashPassword(newPassword); // before the transaction: bcrypt is slow
    const userId = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.passwordResetToken.updateMany({ where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
      if (count !== 1) throw invalid; // unknown, used, expired, or a twin request won
      const row = await tx.passwordResetToken.findUnique({ where: { tokenHash } });
      const owner = await tx.user.findUnique({ where: { id: row!.userId } });
      // The account's owner made this change (they hold the link), so they are the one recorded.
      const user = await tx.user.update({ where: { id: owner!.id }, data: { passwordHash, ...auditUpdate({ email: owner!.email }) } });
      await this.mail.enqueue({ to: user.email, subject: 'Your password was changed', body: 'Your password was just changed and every device was signed out. If this was not you, reset it again now and contact support.' }, tx);
      return user.id;
    });
    await this.sessionService.revokeAll(userId); // a stolen session must not survive a password reset
  }

  private setting(name: 'ttlMinutes' | 'maxPerHour'): number {
    return this.config.get<number>(`passwordReset.${name}`) as number;
  }
}
