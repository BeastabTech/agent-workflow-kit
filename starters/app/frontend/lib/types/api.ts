// The types the app uses. They are names for what the backend really sends: the shapes come from
// api.generated.ts, which is written by `npm run api:types` from the backend's API description.
// Never edit the generated file, and never describe a backend shape by hand here.
import type { components } from './api.generated';

type Schemas = components['schemas'];

export type UserRole = Schemas['UserRole'];
export type User = Schemas['UserDto'];
export type UsersPage = Schemas['UsersPageDto'];
export type AuthResponse = Schemas['AuthResponseDto'];
export type SignInRequest = Schemas['SignInDto'];
export type RegisterRequest = Schemas['RegisterDto'];
export type CreateUserRequest = Schemas['CreateUserDto'];
export type UpdateUserRequest = Schemas['UpdateUserDto'];
export type Health = Schemas['HealthDto'];
/** One signed-in device of the current user. */
export type Session = Schemas['SessionDto'];
export type RevokedSessions = Schemas['RevokedSessionsDto'];

export interface ListUsersParams {
  limit?: number;
  cursor?: string;
  role?: UserRole;
}

/** Every backend answer is wrapped like this. api-client.ts unwraps it, so pages only see `data`. */
export interface ApiResponse<T> {
  statusCode: number;
  status: 'success' | 'fail';
  message: string;
  data: T | null;
}
