// The roles are defined once, in schema.prisma (enum UserRole), so the database and the code can
// never disagree. This file only gives them their home in the code: import UserRole from
// 'common-libs/user-roles', never from Prisma directly.
// To add a role: add it to the enum in schema.prisma and create a migration.
import { UserRole } from '@prisma/client';

export { UserRole };
