import type { UserDto } from 'modules/users/user.dto';

/** Answer of register, login and refresh-token. */
export interface AuthResponseDto {
  /** Short-lived. Sent on every request as `Authorization: Bearer <accessToken>`. */
  accessToken: string;
  /** Long-lived. Sent only to auth/refresh-token, to get a new pair when the access token has expired. */
  refreshToken: string;
  user: UserDto;
}
