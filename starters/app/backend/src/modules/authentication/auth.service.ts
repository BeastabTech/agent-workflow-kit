import { ConflictException, Injectable, Logger, NotFoundException, OnApplicationBootstrap, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { User } from '@prisma/client';
import { JwtPayloadDto, RefreshTokenPayloadDto } from 'common-libs/jwt';
import { PrismaService } from 'common-libs/prisma';
import { UserRole } from 'common-libs/user-roles';
import { hashPassword, verifyPassword } from 'common-libs/utils/password';
import { createHash, randomUUID } from 'crypto';
import { UserDto } from 'modules/users/dto/user.dto';
import { toUserDto } from 'modules/users/user.service';
import { AuthResponseDto, RefreshTokenDto, RegisterDto, SignInDto } from './dto/auth.dto';

// A refresh token is long and random, so a fast hash is enough (bcrypt is for short human passwords).
// Only the hash is stored: someone who reads the database cannot use it to sign in.
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class AuthService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AuthService.name);

  constructor(private readonly prisma: PrismaService, private readonly jwtService: JwtService, private readonly config: ConfigService) {}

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
  async register(dto: RegisterDto): Promise<AuthResponseDto> {
    const email = dto.email.toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) throw new ConflictException('This email is already registered');
    const user = await this.prisma.user.create({
      data: { email, name: dto.name, role: UserRole.USER, passwordHash: await hashPassword(dto.password) },
    });
    return this.issueTokens(user);
  }

  async signIn(dto: SignInDto): Promise<AuthResponseDto> {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    // One message for "no such email" and "wrong password": a different message would tell an
    // attacker which emails have accounts.
    if (!user || !(this.isDevMasterPassword(dto.password) || (await verifyPassword(dto.password, user.passwordHash)))) throw new UnauthorizedException('Wrong email or password');
    return this.issueTokens(user);
  }

  /**
   * Trade a refresh token for a new pair ("rotation"). Each refresh token works once: the user row
   * keeps the hash of the newest one only. If an older one shows up, it was copied or stolen, so
   * the user is signed out everywhere and must log in again.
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
    if (!user?.refreshTokenHash) throw invalid; // deleted, or signed out
    if (user.refreshTokenHash !== sha256(dto.refreshToken)) {
      await this.prisma.user.update({ where: { id: user.id }, data: { refreshTokenHash: null } });
      throw invalid;
    }
    return this.issueTokens(user);
  }

  /** The access token stays valid until it expires (minutes); the refresh token stops working now. */
  async logout(userId: string): Promise<void> {
    await this.prisma.user.updateMany({ where: { id: userId }, data: { refreshTokenHash: null } });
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

  private async issueTokens(user: User): Promise<AuthResponseDto> {
    const accessPayload: JwtPayloadDto = { sub: user.id, email: user.email, role: user.role };
    const refreshPayload: RefreshTokenPayloadDto = { sub: user.id, jti: randomUUID() };
    const accessToken = await this.jwtService.signAsync(accessPayload); // secret and expiry: JwtModule in auth.module.ts
    const refreshToken = await this.jwtService.signAsync(refreshPayload, {
      secret: this.config.get<string>('jwt.refreshTokenSecret'),
      expiresIn: this.config.get<string>('jwt.refreshTokenExpiry'),
    });
    await this.prisma.user.update({ where: { id: user.id }, data: { refreshTokenHash: sha256(refreshToken) } });
    return { accessToken, refreshToken, user: toUserDto(user) };
  }
}
