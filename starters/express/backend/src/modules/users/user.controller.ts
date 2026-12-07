import type { Request, Response } from 'express';
import { ok } from 'common-libs/api-response';
import { parse } from 'common-libs/validation';
import { createUserBody, listUsersQuery, updateUserBody, userIdParams } from './user.schemas';
import type { UserService } from './user.service';

/**
 * Thin: check the input, call one service method, answer. Every route here runs after auth(), so
 * req.user is set (the `!` says so to TypeScript).
 */
export const userController = (users: UserService) => ({
  list: async (req: Request, res: Response) => ok(res, await users.getUsers(parse(listUsersQuery, req.query))),
  create: async (req: Request, res: Response) => ok(res, await users.createUser(req.user!, parse(createUserBody, req.body)), { statusCode: 201 }),
  get: async (req: Request, res: Response) => ok(res, await users.getUser(req.user!, parse(userIdParams, req.params).id)),
  update: async (req: Request, res: Response) => ok(res, await users.updateUser(req.user!, parse(userIdParams, req.params).id, parse(updateUserBody, req.body))),
  remove: async (req: Request, res: Response) => ok(res, await users.removeUser(req.user!, parse(userIdParams, req.params).id)),
});
