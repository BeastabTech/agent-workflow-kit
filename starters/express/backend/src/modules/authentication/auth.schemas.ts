import constants from 'common-libs/constants';
import { z } from 'zod';

const { minLength, maxLength } = constants().password;

// .strict(): an unknown key is a 400 ("isAdmin should not exist"), so nobody can register as an admin.

export const signInBody = z
  .object({
    email: z.string().email(),
    password: z.string().min(1).max(maxLength),
  })
  .strict();

export const registerBody = z
  .object({
    email: z.string().email(),
    password: z.string().min(minLength).max(maxLength),
    name: z.string().min(1).max(80),
  })
  .strict();

export const refreshTokenBody = z.object({ refreshToken: z.string().min(1) }).strict();

export const sessionIdParams = z.object({ id: z.string().uuid() });

export type SignInBody = z.infer<typeof signInBody>;
export type RegisterBody = z.infer<typeof registerBody>;
export type RefreshTokenBody = z.infer<typeof refreshTokenBody>;
