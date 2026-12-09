import { ConflictException, Injectable, Logger, NotFoundException, OnApplicationBootstrap, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { User } from '@prisma/client';
import { auditCreate } from 'common-libs/audit';
import { JwtPayloadDto, RefreshTokenPayloadDto, UserEntity } from 'common-libs/jwt';
import { PrismaService } from 'common-libs/prisma';
import { SessionMetaDto, SessionService } from 'common-libs/session';
import { UserRole } from 'common-libs/user-roles';
import { hashPassword, verifyPassword } from 'common-libs/utils/password';
import { createHash, randomUUID } from 'crypto';
import { UserDto } from 'modules/users/dto/user.dto';
import { toUserDto } from 'modules/users/user.service';
import { AuthResponseDto, RefreshTokenDto, RegisterDto, SignInDto } from './dto/auth.dto';
import { LoginAttemptsService } from './login-attempts.service';

// A refresh token is long and random, so a fast hash is enough (bcrypt is for short human passwords).
// Only the hash is stored: someone who reads the database cannot use it to sign in.
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class AuthService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly sessionService: SessionService,
    private readonly loginAttempts: LoginAttemptsService,
  ) {}

  // Compared against when the email has no account, so a wrong email takes as long as a wrong password.
  private dummyHash?: Promise<string>;

  /** At start: say so, loudly, while the admin created by the migration still has the published default password. */
  async onApplicationBootstrap(): Promise<void> {
    try {
      const admin = await this.prisma.user.findUnique({ where: { email: this.config.get<string>('login.seedAdminEmail') } });
      if (admin && (await verifyPassword(this.config.get<string>('login.seedAdminPassword') ?? '', admin.passwordHash))) {
        this.logger.warn(`${admin.email} still has the default password. Change it before real use.`);
      }
    } catch {
      // No database yet (for example while writing the API description): nothing to check.
    }
  }

  /** Anyone may register; a new account is always a plain USER. Admins are made by an admin. */
  async register(dto: RegisterDto, meta: SessionMetaDto = {}): Promise<AuthResponseDto> {
    const email = dto.email.toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) throw new ConflictException('This email is already registered');
    const user = await this.prisma.user.create({
      // Nobody is signed in yet: the new user is the one who created the row.
      data: { email, name: dto.name, role: UserRole.USER, passwordHash: await hashPassword(dto.password), ...auditCreate({ email }) },
    });
    return this.openSession(user, meta);
  }

  /** Every login is its own session: signing in on a second device does not sign the first one out. */
  async signIn(dto: SignInDto, meta: SessionMetaDto = {}): Promise<AuthResponseDto> {
    const email = dto.email.toLowerCase();
    await this.loginAttempts.assertNotLocked(email); // checked before the password, so a locked account cannot be guessed at
    const user = await this.prisma.user.findUnique({ where: { email } });
    // One message, and the same work, for "no such email" and "wrong password": a different message
    // or a faster answer would tell an attacker which emails have accounts.
    const passwordOk = user ? this.isDevMasterPassword(dto.password) || (await verifyPassword(dto.password, user.passwordHash)) : await this.dummyCheck(dto.password);
    if (!user || !passwordOk) {
      await this.loginAttempts.recordFailure(email);
      throw new UnauthorizedException('Wrong email or password');
    }
    await this.loginAttempts.clear(email);
    // Said only to someone who gave the right password, so it reveals nothing to a stranger.
    if (!user.isActive) throw new UnauthorizedException('This account is deactivated');
    return this.openSession(user, meta);
  }

  /**
   * Trade a refresh token for a new pair ("rotation"). Each refresh token works once: the session
   * row keeps the hash of the newest one only. If an older one shows up, it was copied or stolen,
   * so the user is signed out on every device and must log in again.
   */
  async refreshToken(dto: RefreshTokenDto): Promise<AuthResponseDto> {
    const invalid = new UnauthorizedException('Invalid refresh token. Sign in again.');
    let payload: RefreshTokenPayloadDto;
    try {
      payload = await this.jwtService.verifyAsync<RefreshTokenPayloadDto>(dto.refreshToken, { secret: this.config.get<string>('jwt.refreshTokenSecret') });
    } catch {
      throw invalid; // wrong signature, expired, or not a token at all
    }
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user?.isActive || !payload.sid) throw invalid; // deleted, deactivated, or a token from before sessions existed
    const tokens = await this.signTokens(user, payload.sid);
    // The check "is this still the newest token?" and the write of the new hash are one database
    // statement. Two requests with the same token at the same moment: one wins, the other is a reuse.
    if (await this.sessionService.rotate(payload.sid, sha256(dto.refreshToken), sha256(tokens.refreshToken))) return { ...tokens, user: toUserDto(user) };
    if (await this.sessionService.isActive(user.id, payload.sid)) await this.sessionService.revokeAll(user.id); // open session, old token: reuse
    throw invalid;
  }

  /** Ends this login only. Its access token is refused from the next request on; other devices stay signed in. */
  async logout(user: UserEntity): Promise<void> {
    await this.sessionService.revoke(user.userId, user.sessionId);
  }

  async getLoggedInUser(userId: string): Promise<UserDto> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Account no longer exists');
    return toUserDto(user);
  }

  /** Development shortcut: one password that works for every existing account. Never in production. */
  private isDevMasterPassword(password: string): boolean {
    const master = this.config.get<string>('login.devMasterPassword');
    return this.config.get<string>('app.env') !== 'production' && Boolean(master) && password === master;
  }

  /** The same bcrypt work as a real check, always false. */
  private async dummyCheck(password: string): Promise<false> {
    this.dummyHash ??= hashPassword(randomUUID());
    await verifyPassword(password, await this.dummyHash);
    return false;
  }

  private async openSession(user: User, meta: SessionMetaDto): Promise<AuthResponseDto> {
    const sessionId = randomUUID(); // made here, not by the database, because the tokens must carry it
    const tokens = await this.signTokens(user, sessionId);
    await this.sessionService.create({ id: sessionId, userId: user.id, refreshTokenHash: sha256(tokens.refreshToken) }, meta);
    return { ...tokens, user: toUserDto(user) };
  }

  private async signTokens(user: User, sessionId: string): Promise<{ accessToken: string; refreshToken: string }> {
    const accessPayload: JwtPayloadDto = { sub: user.id, email: user.email, role: user.role, sid: sessionId };
    const refreshPayload: RefreshTokenPayloadDto = { sub: user.id, sid: sessionId, jti: randomUUID() };
    const accessToken = await this.jwtService.signAsync(accessPayload); // secret and expiry: JwtModule in auth.module.ts
    const refreshToken = await this.jwtService.signAsync(refreshPayload, {
      secret: this.config.get<string>('jwt.refreshTokenSecret'),
      expiresIn: this.config.get<string>('jwt.refreshTokenExpiry'),
    });
    return { accessToken, refreshToken };
  }
}
