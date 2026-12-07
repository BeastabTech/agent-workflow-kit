import { UserRole } from '../user-roles';

/** What the access token carries. `sub` is the standard JWT name for "who this token is about". */
export class JwtPayloadDto {
  sub!: string;
  email!: string;
  role!: UserRole;
  /** Session id: which login this token belongs to. SessionGuard refuses the token once that session is signed out. */
  sid!: string;
}

/** What the refresh token carries: who it is for and which session it renews. `jti` makes every token different, even two issued in the same second. */
export class RefreshTokenPayloadDto {
  sub!: string;
  sid!: string;
  jti!: string;
}
