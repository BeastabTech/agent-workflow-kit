import type { PrismaClient, Prisma, User } from '@prisma/client';
import { badRequest, forbidden, notFound } from 'common-libs/api-response';
import { auditCreate, auditUpdate } from 'common-libs/audit';
import type { UserEntity } from 'common-libs/jwt';
import type { SessionService } from 'common-libs/session';
import { UserRole } from 'common-libs/user-roles';
import { clampLimit, decodeCursor, toPage } from 'common-libs/utils/pagination';
import { hashPassword } from 'common-libs/utils/password';
import type { UserDto, UsersPageDto } from './user.dto';
import type { CreateUserBody, ListUsersQuery, UpdateUserBody } from './user.schemas';

/** Database row to API shape. Fields are picked one by one, so a new column is private until added here. */
export function toUserDto(user: User): UserDto {
  return { id: user.id, email: user.email, name: user.name, role: user.role, isActive: user.isActive, createdAt: user.createdAt, updatedAt: user.updatedAt };
}

const isAdmin = (actor: UserEntity) => actor.roles.includes(UserRole.ADMIN);

/**
 * The service owns the rules and the database access. Who may do what:
 * - admin: list, create, read, rename, change role, switch off or on, delete any user (not themselves for the last three)
 * - user: read and rename only themselves
 * The routes also carry auth(UserRole.ADMIN); the checks here protect the data even if a route is wired wrongly.
 *
 * A change to role or isActive, and a delete, tell SessionService at once, so the next request of
 * that user already sees it. Any new write that changes who may do what must do the same.
 */
export class UserService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly sessions: SessionService,
  ) {}

  async getUsers(query: ListUsersQuery): Promise<UsersPageDto> {
    const limit = clampLimit(query.limit);
    const after = decodeCursor(query.cursor);
    const where: Prisma.UserWhereInput = {
      ...(query.role ? { role: query.role } : {}),
      // "Older than the last row of the previous page". The id breaks ties between rows created in the same millisecond.
      ...(after ? { OR: [{ createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, id: { lt: after.id } }] } : {}),
    };
    const rows = await this.prisma.user.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1 });
    const page = toPage(rows, limit);
    return { items: page.items.map(toUserDto), nextCursor: page.nextCursor };
  }

  async getUser(actor: UserEntity, id: string): Promise<UserDto> {
    this.assertSelfOrAdmin(actor, id);
    return toUserDto(await this.findOrThrow(id));
  }

  async createUser(actor: UserEntity, dto: CreateUserBody): Promise<UserDto> {
    // A duplicate email fails on the unique index; prismaErrors (app.ts) turns that into 409.
    const user = await this.prisma.user.create({
      data: { email: dto.email.toLowerCase(), name: dto.name, role: dto.role ?? UserRole.USER, passwordHash: await hashPassword(dto.password), ...auditCreate(actor) },
    });
    return toUserDto(user);
  }

  async updateUser(actor: UserEntity, id: string, dto: UpdateUserBody): Promise<UserDto> {
    this.assertSelfOrAdmin(actor, id);
    if ((dto.role !== undefined || dto.isActive !== undefined) && !isAdmin(actor)) throw forbidden('Only an admin can change a role or switch an account off');
    // Otherwise the last admin could lock everyone out of the admin screens.
    if (dto.role === UserRole.USER && actor.userId === id) throw badRequest('You cannot remove your own admin role');
    if (dto.isActive === false && actor.userId === id) throw badRequest('You cannot deactivate your own account');
    await this.findOrThrow(id);
    const user = await this.prisma.user.update({ where: { id }, data: { name: dto.name, role: dto.role, isActive: dto.isActive, ...auditUpdate(actor) } });
    if (dto.role !== undefined || dto.isActive !== undefined) await this.sessions.invalidateUser(id);
    if (dto.isActive === false) await this.sessions.revokeAll(id); // switching back on needs a new login
    return toUserDto(user);
  }

  async removeUser(actor: UserEntity, id: string): Promise<void> {
    if (actor.userId === id) throw badRequest('You cannot delete your own account');
    await this.sessions.revokeAll(id); // before the delete: afterwards the session rows are gone and their cache keys could not be found
    await this.prisma.user.delete({ where: { id } }); // missing row -> database error P2025 -> 404 from prismaErrors
    await this.sessions.invalidateUser(id);
  }

  private assertSelfOrAdmin(actor: UserEntity, id: string): void {
    if (!isAdmin(actor) && actor.userId !== id) throw forbidden('You do not have access to this user');
  }

  private async findOrThrow(id: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw notFound('User not found');
    return user;
  }
}
