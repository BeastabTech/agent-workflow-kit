/** The caller, as put on the request (req.user) by HeaderAuthGuard. Read it in a handler with @User(). */
export class UserEntity {
  userId!: string;
}
