import { Router } from 'express';
import type { AppConfig } from 'common-libs/constants';
import { idempotent } from 'common-libs/idempotency';
import type { Auth } from 'common-libs/jwt';
import type { KvService } from 'common-libs/redis';
import { UserRole } from 'common-libs/user-roles';
import { userController } from './user.controller';
import type { UserService } from './user.service';

/** URLs of the module and the middleware each one runs, in order. Mounted at /v1/users in app.ts. */
export function userRoutes(d: { users: UserService; guard: Auth; kv: KvService; config: AppConfig }): Router {
  const c = userController(d.users);
  const router = Router();
  router.get('/', d.guard(UserRole.ADMIN), c.list);
  router.post('/', d.guard(UserRole.ADMIN), idempotent(d.kv, d.config.idempotency), c.create); // a double click on "Add user" must not create twice
  // guard() without a role on the next two: a user may read and rename themselves. The service decides.
  router.get('/:id', d.guard(), c.get);
  router.patch('/:id', d.guard(), c.update);
  router.delete('/:id', d.guard(UserRole.ADMIN), c.remove);
  return router;
}
