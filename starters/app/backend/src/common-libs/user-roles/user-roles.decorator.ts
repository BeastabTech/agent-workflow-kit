import { SetMetadata } from '@nestjs/common';
import { UserRole } from './user-role.enum';

export const ROLES_KEY = 'roles';

/** Roles that may call a route. Normally set through @Auth(...), which also documents the route. */
export const UserRoles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
