import { randomUUID } from 'node:crypto';
import { testDb } from '../test-setup';
import { grantModule } from '../../src/lib/billing/modules';
import type { ExtraModule } from '../../src/lib/navigation';

const until = () => new Date(Date.now() + 7 * 86_400_000).toISOString();

/** Opens extra modules for an office the test is about to use. The lock itself is proved in extra-modules.test.ts. */
export async function openModules(officeId: string, modules: readonly ExtraModule[]) {
  const actorId = randomUUID();
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(actorId, `${actorId}@example.test`, 'Plataforma');
  await testDb.prepare('INSERT INTO platform_admin(user_id) VALUES(?)').run(actorId);
  for (const slug of modules) {
    await grantModule(actorId, officeId, { module: slug, until: until(), reason: 'Teste', requestId: randomUUID() });
  }
}
