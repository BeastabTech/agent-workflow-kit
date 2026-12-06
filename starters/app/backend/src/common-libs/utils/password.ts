import { compare, hash } from 'bcryptjs';
import constants from '../constants';

// bcrypt is slow on purpose and salts every hash, so a stolen table cannot be reversed quickly
// and two users with the same password do not get the same hash.
export const hashPassword = (password: string): Promise<string> => hash(password, constants().password.hashRounds);

export const verifyPassword = (password: string, passwordHash: string): Promise<boolean> => compare(password, passwordHash);
