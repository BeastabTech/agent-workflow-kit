import { UserRole } from '../user-roles';

/**
 * The caller, as put on the request (req.user) by JwtStrategy. Read it in a handler with @User().
 * SessionGuard then replaces email and roles with the current values from the database.
 */
export class UserEntity {
  userId!: string;
  email!: string;
  roles!: UserRole[];
  sessionId!: string;
}
