/** A signed-in device, as shown to its owner. The refresh token hash never leaves the database. */
export class SessionDto {
  id!: string;
  userAgent!: string | null;
  ip!: string | null;
  createdAt!: Date;
  lastActiveAt!: Date;
  /** true for the session that made this request. */
  current!: boolean;
}

export class RevokedSessionsDto {
  /** How many other sessions were signed out. */
  revoked!: number;
}

/** Where a login came from. Read from the request by the controller. */
export class SessionMetaDto {
  userAgent?: string;
  ip?: string;
}
