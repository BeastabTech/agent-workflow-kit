// Extra demo data for local work. The first admin is NOT made here: a migration creates it
// (migrations/*_init), so it exists in every environment without running a seed.
// Safe to run again: it updates the same row (fixed id).
// Relative imports only: this file is run by ts-node, which does not know the path aliases.
import { PrismaClient, UserRole } from '@prisma/client';
import { auditCreate, auditUpdate, SYSTEM_ACTOR } from '../audit';
import { hashPassword } from '../utils/password';

const prisma = new PrismaClient();
const DEMO_PASSWORD = 'Password123!';
const users = [{ id: '00000000-0000-4000-8000-000000000002', email: 'user@example.com', name: 'Demo User', role: UserRole.USER }];

async function main() {
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  for (const u of users) {
    await prisma.user.upsert({
      where: { id: u.id },
      update: { ...u, passwordHash, ...auditUpdate(SYSTEM_ACTOR) },
      create: { ...u, passwordHash, ...auditCreate(SYSTEM_ACTOR) }, // no signed-in user here, so the actor is "system"
    });
  }
  console.log(`Seeded ${users.map((u) => u.email).join(', ')} (password: ${DEMO_PASSWORD})`);
}

main().finally(() => prisma.$disconnect());
