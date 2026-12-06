import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Auth, Public, User } from 'common-libs/jwt';
import { RateLimit } from 'common-libs/redis';
import { UserDto } from 'modules/users/dto/user.dto';
import { AuthService } from './auth.service';
import { AuthResponseDto, RefreshTokenDto, RegisterDto, SignInDto } from './dto/auth.dto';

// Controllers stay thin: read the request, call one service method, return its result.
@ApiTags('Auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @Public()
  @RateLimit('register')
  register(@Body() dto: RegisterDto): Promise<AuthResponseDto> {
    return this.authService.register(dto);
  }

  @Post('login')
  @Public()
  @RateLimit('login')
  @HttpCode(200) // a login creates nothing, so 200, not the POST default of 201
  signIn(@Body() dto: SignInDto): Promise<AuthResponseDto> {
    return this.authService.signIn(dto);
  }

  // Public on purpose: it is called exactly when the access token has expired.
  @Post('refresh-token')
  @Public()
  @RateLimit('refreshToken')
  @HttpCode(200)
  refreshToken(@Body() dto: RefreshTokenDto): Promise<AuthResponseDto> {
    return this.authService.refreshToken(dto);
  }

  @Post('logout')
  @Auth()
  @HttpCode(200)
  logout(@User('userId') userId: string): Promise<void> {
    return this.authService.logout(userId);
  }

  @Get('me')
  @Auth()
  getLoggedInUser(@User('userId') userId: string): Promise<UserDto> {
    return this.authService.getLoggedInUser(userId);
  }
}
