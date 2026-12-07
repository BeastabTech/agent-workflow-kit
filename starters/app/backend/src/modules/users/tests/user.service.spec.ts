import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { UserEntity } from 'common-libs/jwt';
import { PrismaService } from 'common-libs/prisma';
import { SessionService } from 'common-libs/session';
import { UserRole } from 'common-libs/user-roles';
import { UserService } from '../user.service';

const row = (n: number, extra = {}) => ({ id: `id${n}`, email: `u${n}@example.org`, name: `U${n}`, role: UserRole.USER, passwordHash: 'h', isActive: true, createdBy: 'system', updatedBy: 'system', createdAt: new Date(2026, 0, n), updatedAt: new Date(2026, 0, n), ...extra });
const admin: UserEntity = { userId: 'admin1', email: 'admin@example.org', roles: [UserRole.ADMIN], sessionId: 's-admin' };
const plain: UserEntity = { userId: 'id1', email: 'u1@example.org', roles: [UserRole.USER], sessionId: 's-plain' };

function setup() {
  const user = { findMany: jest.fn(), findUnique: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn() };
  const sessions = { invalidateUser: jest.fn(async () => undefined), revokeAll: jest.fn(async () => 0) };
  return { service: new UserService({ user } as unknown as PrismaService, sessions as unknown as SessionService), user, sessions };
}

describe('UserService', () => {
  it('getUsers: asks for one row more than the limit, returns a cursor, never a hash', async () => {
    const { service, user } = setup();
    user.findMany.mockResolvedValue([row(3), row(2), row(1)]);
    const page = await service.getUsers({ limit: 2 });
    expect(user.findMany.mock.calls[0][0].take).toBe(3);
    expect(page.items).toHaveLength(2);
    expect(page.nextCursor).toEqual(expect.any(String));
    expect(JSON.stringify(page)).not.toMatch(/Hash/);
  });
  it('getUsers: passes the role filter to the query', async () => {
    const { service, user } = setup();
    user.findMany.mockResolvedValue([]);
    await service.getUsers({ role: UserRole.ADMIN });
    expect(user.findMany.mock.calls[0][0].where).toMatchObject({ role: 'ADMIN' });
  });
  it('getUser: a user may read their own row, an admin any row, nobody else', async () => {
    const { service, user } = setup();
    user.findUnique.mockResolvedValue(row(1));
    expect((await service.getUser(plain, 'id1')).id).toBe('id1');
    expect((await service.getUser(admin, 'id1')).id).toBe('id1');
    await expect(service.getUser(plain, 'id2')).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('getUser: 404 when the row does not exist', async () => {
    const { service, user } = setup();
    user.findUnique.mockResolvedValue(null);
    await expect(service.getUser(admin, 'nope')).rejects.toBeInstanceOf(NotFoundException);
  });
  it('createUser: hashes the password, lower-cases the email, defaults to USER', async () => {
    const { service, user } = setup();
    user.create.mockImplementation(async ({ data }) => row(9, data));
    await service.createUser(admin, { email: 'New@Example.org', password: 'password1', name: 'New' });
    const saved = user.create.mock.calls[0][0].data;
    expect(saved).toMatchObject({ email: 'new@example.org', role: 'USER' });
    expect(saved.passwordHash).not.toBe('password1');
  });
  it('updateUser: a user may rename themselves but not change a role', async () => {
    const { service, user } = setup();
    user.findUnique.mockResolvedValue(row(1));
    user.update.mockResolvedValue(row(1, { name: 'New' }));
    expect((await service.updateUser(plain, 'id1', { name: 'New' })).name).toBe('New');
    await expect(service.updateUser(plain, 'id1', { role: UserRole.ADMIN })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.updateUser(plain, 'id2', { name: 'X' })).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('updateUser: an admin may change a role, but not remove their own admin role', async () => {
    const { service, user } = setup();
    user.findUnique.mockResolvedValue(row(2));
    user.update.mockResolvedValue(row(2, { role: UserRole.ADMIN }));
    expect((await service.updateUser(admin, 'id2', { role: UserRole.ADMIN })).role).toBe('ADMIN');
    await expect(service.updateUser(admin, 'admin1', { role: UserRole.USER })).rejects.toBeInstanceOf(BadRequestException);
  });
  it('removeUser: an admin cannot delete their own account', async () => {
    const { service, user } = setup();
    await expect(service.removeUser(admin, 'admin1')).rejects.toBeInstanceOf(BadRequestException);
    expect(user.delete).not.toHaveBeenCalled();
  });
  it('removeUser: signs the user out everywhere and drops their cache', async () => {
    const { service, user, sessions } = setup();
    user.delete.mockResolvedValue(row(2));
    await service.removeUser(admin, 'id2');
    expect(sessions.revokeAll).toHaveBeenCalledWith('id2');
    expect(sessions.invalidateUser).toHaveBeenCalledWith('id2');
  });

  describe('audit fields', () => {
    it('create: createdBy and updatedBy are the signed-in admin', async () => {
      const { service, user } = setup();
      user.create.mockImplementation(async ({ data }) => row(9, data));
      await service.createUser(admin, { email: 'new@example.org', password: 'password1', name: 'New' });
      expect(user.create.mock.calls[0][0].data).toMatchObject({ createdBy: 'admin@example.org', updatedBy: 'admin@example.org' });
    });
    it('update: updatedBy is who made the change; createdBy is not written, so it keeps its value', async () => {
      const { service, user } = setup();
      user.findUnique.mockResolvedValue(row(1));
      user.update.mockResolvedValue(row(1));
      await service.updateUser(plain, 'id1', { name: 'New' });
      const data = user.update.mock.calls[0][0].data;
      expect(data.updatedBy).toBe('u1@example.org');
      expect(data).not.toHaveProperty('createdBy');
    });
  });

  describe('role and isActive changes reach signed-in devices at once', () => {
    it('role change: the cached role of that user is dropped; their sessions stay', async () => {
      const { service, user, sessions } = setup();
      user.findUnique.mockResolvedValue(row(2));
      user.update.mockResolvedValue(row(2, { role: UserRole.ADMIN }));
      await service.updateUser(admin, 'id2', { role: UserRole.ADMIN });
      expect(sessions.invalidateUser).toHaveBeenCalledWith('id2');
      expect(sessions.revokeAll).not.toHaveBeenCalled();
    });
    it('deactivate: cache dropped and every session ended', async () => {
      const { service, user, sessions } = setup();
      user.findUnique.mockResolvedValue(row(2));
      user.update.mockResolvedValue(row(2, { isActive: false }));
      expect((await service.updateUser(admin, 'id2', { isActive: false })).isActive).toBe(false);
      expect(sessions.invalidateUser).toHaveBeenCalledWith('id2');
      expect(sessions.revokeAll).toHaveBeenCalledWith('id2');
    });
    it('a rename touches no cache and no session', async () => {
      const { service, user, sessions } = setup();
      user.findUnique.mockResolvedValue(row(1));
      user.update.mockResolvedValue(row(1, { name: 'New' }));
      await service.updateUser(plain, 'id1', { name: 'New' });
      expect(sessions.invalidateUser).not.toHaveBeenCalled();
      expect(sessions.revokeAll).not.toHaveBeenCalled();
    });
    it('only an admin may switch an account off, and not their own', async () => {
      const { service, user } = setup();
      user.findUnique.mockResolvedValue(row(1));
      await expect(service.updateUser(plain, 'id1', { isActive: false })).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.updateUser(admin, 'admin1', { isActive: false })).rejects.toBeInstanceOf(BadRequestException);
      expect(user.update).not.toHaveBeenCalled();
    });
  });
});
