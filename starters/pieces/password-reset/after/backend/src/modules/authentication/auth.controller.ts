import { Body, Controller, Delete, Get, Headers, HttpCode, Ip, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Auth, Public, User, UserEntity } from 'common-libs/jwt';
import { RateLimit } from 'common-libs/redis';
import { RevokedSessionsDto, SessionDto, SessionService } from 'common-libs/session';
import { UserDto } from 'modules/users/dto/user.dto';
import { AuthService } from './auth.service';
import { AuthResponseDto, RefreshTokenDto, RegisterDto, SignInDto } from './dto/auth.dto';
import { ForgotPasswordDto, MessageDto, ResetPasswordDto } from './dto/password-reset.dto';
import { PasswordResetService } from './password-reset.service';

// Controllers stay thin: read the request, call one service method, return its result.
@ApiTags('Auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly sessionService: SessionService,
    private readonly passwordReset: PasswordResetService,
  ) {}

  @Post('register')
  @Public()
  @RateLimit('register')
  register(@Body() dto: RegisterDto, @Headers('user-agent') userAgent?: string, @Ip() ip?: string): Promise<AuthResponseDto> {
    return this.authService.register(dto, { userAgent, ip });
  }

  @Post('login')
  @Public()
  @RateLimit('login')
  @HttpCode(200) // a login creates nothing, so 200, not the POST default of 201
  signIn(@Body() dto: SignInDto, @Headers('user-agent') userAgent?: string, @Ip() ip?: string): Promise<AuthResponseDto> {
    return this.authService.signIn(dto, { userAgent, ip });
  }

  // Public on purpose: it is called exactly when the access token has expired.
  @Post('refresh-token')
  @Public()
  @RateLimit('refreshToken')
  @HttpCode(200)
  refreshToken(@Body() dto: RefreshTokenDto): Promise<AuthResponseDto> {
    return this.authService.refreshToken(dto);
  }

  /** Mails a reset link if the email has an account. The answer is the same either way. */
  @Post('password/forgot')
  @Public()
  @RateLimit('passwordReset')
  @HttpCode(200)
  async forgotPassword(@Body() dto: ForgotPasswordDto): Promise<MessageDto> {
    await this.passwordReset.forgot(dto.email);
    return { message: 'If an account exists for this email, a reset link is on its way.' };
  }

  /** Sets a new password with the token from the mail, once. Every device is signed out. */
  @Post('password/reset')
  @Public()
  @RateLimit('passwordReset')
  @HttpCode(200)
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<MessageDto> {
    await this.passwordReset.reset(dto.token, dto.newPassword);
    return { message: 'Password changed. Sign in with the new password.' };
  }

  @Post('logout')
  @Auth()
  @HttpCode(200)
  logout(@User() user: UserEntity): Promise<void> {
    return this.authService.logout(user);
  }

  @Get('me')
  @Auth()
  getLoggedInUser(@User('userId') userId: string): Promise<UserDto> {
    return this.authService.getLoggedInUser(userId);
  }

  /** The caller's signed-in devices, most recently used first. */
  @Get('sessions')
  @Auth()
  getSessions(@User() user: UserEntity): Promise<SessionDto[]> {
    return this.sessionService.list(user.userId, user.sessionId);
  }

  /** Sign out every device except the one making this request. */
  @Delete('sessions')
  @Auth()
  @HttpCode(200)
  async revokeOtherSessions(@User() user: UserEntity): Promise<RevokedSessionsDto> {
    return { revoked: await this.sessionService.revokeAll(user.userId, user.sessionId) };
  }

  /** Sign out one device. Only the caller's own sessions can be named. */
  @Delete('sessions/:id')
  @Auth()
  @HttpCode(200)
  revokeSession(@User('userId') userId: string, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.sessionService.revoke(userId, id);
  }
}
