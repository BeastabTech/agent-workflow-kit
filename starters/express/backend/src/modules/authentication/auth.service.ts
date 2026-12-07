import type { PrismaClient, User } from '@prisma/client';
import { conflict, notFound, unauthorized } from 'common-libs/api-response';
import { auditCreate } from 'common-libs/audit';
import type { AppConfig } from 'common-libs/constants';
import type { TokenService, UserEntity } from 'common-libs/jwt';
import type { Logger } from 'common-libs/logger';
import type { SessionMetaDto, SessionService } from 'common-libs/session';
import { UserRole } from 'common-libs/user-roles';
import { hashPassword, verifyPassword } from 'common-libs/utils/password';
import { createHash, randomUUID } from 'crypto';
import type { UserDto } from 'modules/users/user.dto';
import { toUserDto } from 'modules/users/user.service';
import type { AuthResponseDto } from './auth.dto';
import type { RefreshTokenBody, RegisterBody, SignInBody } from './auth.schemas';

// A refresh token is long and random, so a fast hash is enough (bcrypt is for short human passwords).
// Only the hash is stored: someone who reads the database cannot use it to sign in.
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export class AuthService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly tokens: TokenService,
    private readonly sessions: SessionService,
    private readonly settings: { env: string; login: AppConfig['login'] },
  ) {}

  /** At start: say so, loudly, while the admin created by the migration still has the published default password. */
  async warnIfDefaultAdminPassword(log: Logger): Promise<void> {
    try {
      const admin = await this.prisma.user.findUnique({ where: { email: this.settings.login.seedAdminEmail } });
      if (admin && (await verifyPassword(this.settings.login.seedAdminPassword, admin.passwordHash))) {
        log.warn(`${admin.email} still has the default password. Change it before real use.`);
      }
    } catch {
      // No database yet: nothing to check. The first request that needs it will say so.
    }
  }

  /** Anyone may register; a new account is always a plain USER. Admins are made by an admin. */
  async register(dto: RegisterBody, meta: SessionMetaDto = {}): Promise<AuthResponseDto> {
    const email = dto.email.toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) throw conflict('This email is already registered');
    const user = await this.prisma.user.create({
      // Nobody is signed in yet: the new user is the one who created the row.
      data: { email, name: dto.name, role: UserRole.USER, passwordHash: await hashPassword(dto.password), ...auditCreate({ email }) },
    });
    return this.openSession(user, meta);
  }

  /** Every login is its own session: signing in on a second device does not sign the first one out. */
  async signIn(dto: SignInBody, meta: SessionMetaDto = {}): Promise<AuthResponseDto> {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    // One message for "no such email" and "wrong password": a different message would tell an
    // attacker which emails have accounts.
    if (!user || !(this.isDevMasterPassword(dto.password) || (await verifyPassword(dto.password, user.passwordHash)))) throw unauthorized('Wrong email or password');
    // Said only to someone who gave the right password, so it reveals nothing to a stranger.
    if (!user.isActive) throw unauthorized('This account is deactivated');
    return this.openSession(user, meta);
  }

  /**
   * Trade a refresh token for a new pair ("rotation"). Each refresh token works once: the session
   * row keeps the hash of the newest one only. If an older one shows up, it was copied or stolen,
   * so the user is signed out on every device and must log in again.
   */
  async refreshToken(dto: RefreshTokenBody): Promise<AuthResponseDto> {
    const invalid = unauthorized('Invalid refresh token. Sign in again.');
    let payload;
    try {
      payload = this.tokens.verifyRefresh(dto.refreshToken);
    } catch {
      throw invalid; // wrong signature, expired, or not a token at all
    }
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user?.isActive || !payload.sid) throw invalid; // deleted, deactivated, or a token from before sessions existed
    const tokens = this.signTokens(user, payload.sid);
    // The check "is this still the newest token?" and the write of the new hash are one database
    // statement. Two requests with the same token at the same moment: one wins, the other is a reuse.
    if (await this.sessions.rotate(payload.sid, sha256(dto.refreshToken), sha256(tokens.refreshToken))) return { ...tokens, user: toUserDto(user) };
    if (await this.sessions.isActive(user.id, payload.sid)) await this.sessions.revokeAll(user.id); // open session, old token: reuse
    throw invalid;
  }

  /** Ends this login only. Its access token is refused from the next request on; other devices stay signed in. */
  async logout(user: UserEntity): Promise<void> {
    await this.sessions.revoke(user.userId, user.sessionId);
  }

  async getLoggedInUser(userId: string): Promise<UserDto> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw notFound('Account no longer exists');
    return toUserDto(user);
  }

  /** Development shortcut: one password that works for every existing account. Never in production. */
  private isDevMasterPassword(password: string): boolean {
    const master = this.settings.login.devMasterPassword;
    return this.settings.env !== 'production' && Boolean(master) && password === master;
  }

  private async openSession(user: User, meta: SessionMetaDto): Promise<AuthResponseDto> {
    const sessionId = randomUUID(); // made here, not by the database, because the tokens must carry it
    const tokens = this.signTokens(user, sessionId);
    await this.sessions.create({ id: sessionId, userId: user.id, refreshTokenHash: sha256(tokens.refreshToken) }, meta);
    return { ...tokens, user: toUserDto(user) };
  }

  private signTokens(user: User, sessionId: string): { accessToken: string; refreshToken: string } {
    return {
      accessToken: this.tokens.signAccess({ sub: user.id, email: user.email, role: user.role, sid: sessionId }),
      refreshToken: this.tokens.signRefresh({ sub: user.id, sid: sessionId, jti: randomUUID() }),
    };
  }
}
