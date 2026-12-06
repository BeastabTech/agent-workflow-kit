import { applyDecorators } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { UserRole, UserRoles } from '../user-roles';

/**
 * Put on a route that needs a signed-in user.
 *   @Auth()                 any signed-in user
 *   @Auth(UserRole.ADMIN)   only these roles
 * It records the roles for RolesGuard and documents the route in Swagger (lock icon, 401, 403).
 * The guards themselves are global (app.module.ts), so a route without @Auth still needs a token;
 * only @Public() removes that.
 */
export function Auth(...roles: UserRole[]) {
  return applyDecorators(
    UserRoles(...roles),
    ApiBearerAuth(),
    ApiUnauthorizedResponse({ description: 'Unauthorized' }),
    ApiForbiddenResponse({ description: 'Forbidden' }),
  );
}
