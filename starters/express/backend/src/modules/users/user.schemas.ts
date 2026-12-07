import constants from 'common-libs/constants';
import { UserRole } from 'common-libs/user-roles';
import { z } from 'zod';

const { password, pagination } = constants();

// .strict(): a key the schema does not list is a 400 ("role should not exist"), never silently
// dropped and never passed on. That is how a body can never set createdBy, updatedBy or a hash.

export const createUserBody = z
  .object({
    email: z.string().email(),
    password: z.string().min(password.minLength).max(password.maxLength),
    name: z.string().min(1).max(80),
    role: z.nativeEnum(UserRole).optional(),
  })
  .strict();

export const updateUserBody = z
  .object({
    name: z.string().min(1).max(80).optional(),
    role: z.nativeEnum(UserRole).optional(),
    /** Admin only. false signs the user out on every device at once. A real boolean: the text "false" is a 400. */
    isActive: z.boolean().optional(),
  })
  .strict();

export const listUsersQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(pagination.maxLimit).optional(), // "20" in a query string becomes 20
    cursor: z.string().optional(),
    role: z.nativeEnum(UserRole).optional(),
  })
  .strict();

export const userIdParams = z.object({ id: z.string().uuid() });

export type CreateUserBody = z.infer<typeof createUserBody>;
export type UpdateUserBody = z.infer<typeof updateUserBody>;
export type ListUsersQuery = z.infer<typeof listUsersQuery>;
