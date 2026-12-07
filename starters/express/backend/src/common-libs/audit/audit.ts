/**
 * Who created a row and who changed it last. One place fills `createdBy` and `updatedBy`, so
 * every model does it the same way:
 *
 *   prisma.thing.create({ data: { ...dto, ...auditCreate(user) } })
 *   prisma.thing.update({ where, data: { ...dto, ...auditUpdate(user) } })
 *
 * The value is the signed-in user's email, taken from the token (req.user), never from the request
 * body. Work with no user behind it (a seed, a migration, a scheduled job) passes SYSTEM_ACTOR.
 * auditUpdate has no createdBy on purpose: an update can never change who created the row.
 * `createdAt` and `updatedAt` are kept by the database and Prisma, not here.
 */
export const SYSTEM_ACTOR = 'system';

export type Actor = { email: string } | typeof SYSTEM_ACTOR;

const nameOf = (actor: Actor): string => (actor === SYSTEM_ACTOR ? SYSTEM_ACTOR : actor.email);

export const auditCreate = (actor: Actor) => ({ createdBy: nameOf(actor), updatedBy: nameOf(actor) });

export const auditUpdate = (actor: Actor) => ({ updatedBy: nameOf(actor) });
