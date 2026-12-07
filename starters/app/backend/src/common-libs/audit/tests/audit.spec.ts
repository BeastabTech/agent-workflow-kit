import { auditCreate, auditUpdate, SYSTEM_ACTOR } from '..';

describe('audit fields', () => {
  const user = { email: 'admin@example.org' };

  it('create: the signed-in user is both creator and last editor', () => {
    expect(auditCreate(user)).toEqual({ createdBy: 'admin@example.org', updatedBy: 'admin@example.org' });
  });
  it('update: only updatedBy, so an update can never change who created the row', () => {
    expect(auditUpdate(user)).toEqual({ updatedBy: 'admin@example.org' });
    expect(auditUpdate(user)).not.toHaveProperty('createdBy');
  });
  it('work without a user (seed, job) is recorded as "system"', () => {
    expect(auditCreate(SYSTEM_ACTOR)).toEqual({ createdBy: 'system', updatedBy: 'system' });
    expect(auditUpdate(SYSTEM_ACTOR)).toEqual({ updatedBy: 'system' });
  });
});
