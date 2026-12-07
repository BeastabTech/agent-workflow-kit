/**
 * Every cache key about "who may call" is built here, and only here. The code that writes a key
 * and the code that deletes it use the same function, so they can never disagree on the name.
 * Each key belongs to one user or one session: deleting it never touches anyone else.
 */
export const cacheKeys = {
  /** `{ email, role, isActive }` of a user. Deleted when the role or isActive changes, or the user is deleted. */
  authUser: (userId: string) => `auth:user:${userId}`,
  /** "1" while the session is known to be valid, "0" once it is revoked. */
  authSession: (sessionId: string) => `auth:session:${sessionId}`,
};
