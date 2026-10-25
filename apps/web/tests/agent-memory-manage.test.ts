import { testDb as db } from './test-setup';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { editMemoryEntry, memoryResource, workingMemoryView } from '../src/lib/agent-memory';

const text = '# Memória do Lume\n## Atuação\n- Atua em direito societário.\n- Prefere respostas curtas.\n';

async function owner(memory: string | null = text) {
  const context = { officeId: randomUUID(), userId: randomUUID() };
  await db.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(context.officeId, 'Memória');
  await db.prepare('INSERT INTO user(id,email,name) VALUES(?,?,?)').run(context.userId, `${context.userId}@example.test`, 'Teste');
  if (memory !== null) {
    await db.prepare('INSERT INTO mastra_resources(id,"workingMemory","createdAt","updatedAt") VALUES(?,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)').run(memoryResource(context), memory);
  }
  return context;
}
const stored = (context: { officeId: string; userId: string }) => db.prepare('SELECT "workingMemory" AS memory FROM mastra_resources WHERE id=?').get<{ memory: string }>(memoryResource(context));

test('memory page: a person and office only reach their own memory, whatever the note index', async () => {
  const mine = await owner();
  const other = await owner('# Memória do Lume\n## Atuação\n- Segredo de outra pessoa.\n');
  const view = await workingMemoryView(mine);
  assert.deepEqual((await workingMemoryView(other)).sections[0].entries.map(entry => entry.text), ['Segredo de outra pessoa.']);

  // The same person in another office has another memory: the resource carries both ids.
  const elsewhere = { officeId: randomUUID(), userId: mine.userId };
  await db.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(elsewhere.officeId, 'Outro');
  assert.equal((await workingMemoryView(elsewhere)).entryCount, 0);
  await assert.rejects(editMemoryEntry(elsewhere, { version: view.version, id: 2, text: 'Invadida' }), { code: 'NOT_FOUND' });
  assert.match((await stored(mine))!.memory, /direito societário/);
  assert.match((await stored(other))!.memory, /Segredo/);
});
