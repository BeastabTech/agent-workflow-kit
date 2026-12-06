import { IsEmail, IsString, Length, MaxLength, MinLength } from 'class-validator';
import constants from 'common-libs/constants';
import { UserDto } from 'modules/users/dto/user.dto';

const { minLength, maxLength } = constants().password;

export class SignInDto {
  /** @example admin@example.com */
  @IsEmail()
  email!: string;

  /** @example Password123! */
  @IsString()
  @MinLength(1)
  @MaxLength(maxLength)
  password!: string;
}

export class RegisterDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(minLength)
  @MaxLength(maxLength)
  password!: string;

  @IsString()
  @Length(1, 80)
  name!: string;
}

export class RefreshTokenDto {
  @IsString()
  @MinLength(1)
  refreshToken!: string;
}

/** Answer of register, login and refresh-token. */
export class AuthResponseDto {
  /** Short-lived. Sent on every request as `Authorization: Bearer <accessToken>`. */
  accessToken!: string;
  /** Long-lived. Sent only to auth/refresh-token, to get a new pair when the access token has expired. */
  refreshToken!: string;
  user!: UserDto;
}
