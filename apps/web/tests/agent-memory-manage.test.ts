import { testDb as db } from './test-setup';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { clearMemory, deleteMemoryEntry, editMemoryEntry, memoryResource, readMemory, workingMemoryView } from '../src/lib/agent-memory';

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

test('memory page: lists the notes, edits one and deletes another, marking the change as the person\'s', async () => {
  const context = await owner();
  let view = await workingMemoryView(context);
  assert.equal(view.entryCount, 2);
  assert.equal(view.lastChangeBy, 'lume', 'a memory nobody edited by hand is the Lume\'s');
  const [first, second] = view.sections[0].entries;

  view = await editMemoryEntry(context, { version: view.version, id: first.id, text: 'Atua em direito tributário.' });
  assert.deepEqual(view.sections[0].entries.map(entry => entry.text), ['Atua em direito tributário.', 'Prefere respostas curtas.']);
  assert.equal(view.lastChangeBy, 'person');
  assert.equal((await stored(context))!.memory, '# Memória do Lume\n## Atuação\n- Atua em direito tributário.\n- Prefere respostas curtas.\n');

  view = await deleteMemoryEntry(context, { version: view.version, id: second.id });
  assert.deepEqual(view.sections[0].entries.map(entry => entry.text), ['Atua em direito tributário.']);
  assert.equal((await readMemory(context)).memory.includes('respostas curtas'), false);

  // The Lume writing afterwards moves only updatedAt, and takes the authorship back.
  await db.prepare('UPDATE mastra_resources SET "workingMemory"=?, "updatedAt"=CURRENT_TIMESTAMP + interval \'1 second\' WHERE id=?').run(text, memoryResource(context));
  assert.equal((await workingMemoryView(context)).lastChangeBy, 'lume');
});

test('memory page: a change made on a stale view or a stale line conflicts and writes nothing', async () => {
  const context = await owner();
  const seen = await workingMemoryView(context);
  const next = await editMemoryEntry(context, { version: seen.version, id: seen.sections[0].entries[0].id, text: 'Primeira edição.' });
  await assert.rejects(editMemoryEntry(context, { version: seen.version, id: seen.sections[0].entries[1].id, text: 'Segunda edição.' }), { code: 'CONFLICT' });
  await assert.rejects(deleteMemoryEntry(context, { version: seen.version, id: seen.sections[0].entries[1].id }), { code: 'CONFLICT' });
  assert.equal((await workingMemoryView(context)).version, next.version);
  assert.match((await stored(context))!.memory, /Prefere respostas curtas/);
});

test('memory page: only real notes change, within the size limits', async () => {
  const context = await owner();
  const { version, sections } = await workingMemoryView(context);
  const note = sections[0].entries[0].id;
  await assert.rejects(editMemoryEntry(context, { version, id: 0, text: 'Título novo' }), { code: 'NOT_FOUND' }, 'a heading is not a note');
  await assert.rejects(deleteMemoryEntry(context, { version, id: 99 }), { code: 'NOT_FOUND' });
  await assert.rejects(editMemoryEntry(context, { version, id: note, text: '   ' }), { code: 'INVALID' });
  await assert.rejects(editMemoryEntry(context, { version, id: note, text: 'x'.repeat(601) }), { code: 'INVALID' });
  await assert.rejects(editMemoryEntry(context, { version, id: note, text: '# Título' }), { code: 'INVALID' });
  assert.equal((await stored(context))!.memory, text);

  const empty = await owner(null);
  assert.equal((await workingMemoryView(empty)).entryCount, 0);
  await assert.rejects(deleteMemoryEntry(empty, { version: (await workingMemoryView(empty)).version, id: 2 }), { code: 'NOT_FOUND' });
});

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

test('memory page: erasing everything leaves an empty page', async () => {
  const context = await owner();
  assert.deepEqual(await clearMemory(context), { cleared: true });
  const view = await workingMemoryView(context);
  assert.deepEqual([view.entryCount, view.updatedAt, view.lastChangeBy], [0, null, null]);
});
