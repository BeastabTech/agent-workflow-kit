import type { UserRole } from 'common-libs/user-roles';

/** A user as the API shows it. There is no password hash here, so it can never be sent by mistake. */
export interface UserDto {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  /** false = switched off by an admin: cannot sign in, and is signed out everywhere. */
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface UsersPageDto {
  items: UserDto[];
  /** Send this back as `cursor` to get the next page. null on the last page. */
  nextCursor: string | null;
}
