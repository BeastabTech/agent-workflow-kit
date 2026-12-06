import { UserRole } from '../user-roles';

/** What the access token carries. `sub` is the standard JWT name for "who this token is about". */
export class JwtPayloadDto {
  sub!: string;
  email!: string;
  role!: UserRole;
}

/** What the refresh token carries: only who it is for. `jti` makes every token different, even two issued in the same second. */
export class RefreshTokenPayloadDto {
  sub!: string;
  jti!: string;
}
