import { IsEmail, IsString, Length, MaxLength, MinLength } from 'class-validator';
import constants from 'common-libs/constants';

const { minLength, maxLength } = constants().password;

export class ForgotPasswordDto {
  /** @example user@example.com */
  @IsEmail()
  email!: string;
}

export class ResetPasswordDto {
  /** The token from the link in the mail. */
  @IsString()
  @Length(20, 200)
  token!: string;

  /** @example NewPassword123! */
  @IsString()
  @MinLength(minLength)
  @MaxLength(maxLength)
  newPassword!: string;
}

export class MessageDto {
  message!: string;
}
