import { testDb as db } from './test-setup';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  clearMemory,
  deleteMemoryEntry,
  editMemoryEntry,
  memoryPrompt,
  memoryResource,
  removeMemoryEntryById,
  upsertMemoryEntry,
  workingMemoryView,
} from '../src/lib/agent-memory';
import { MEMORY_MAX, MEMORY_MAX_ENTRIES } from '../src/lib/agent-memory-entries';

const legacyMarkdown = '# Memória da Justisia\n## Atuação\n- Atua em direito societário.\n- Prefere respostas curtas.\n';

async function owner(legacyMemory: string | null = legacyMarkdown) {
  const context = { officeId: randomUUID(), userId: randomUUID() };
  await db.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(context.officeId, 'Memória');
  await db.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(context.userId, `${context.userId}@example.test`, 'Teste');
  if (legacyMemory !== null) {
    await db.prepare('INSERT INTO mastra_resources(id,"workingMemory","createdAt","updatedAt") VALUES(?,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)')
      .run(memoryResource(context), legacyMemory);
  }
  return context;
}

test('memory page: migrates legacy Mastra notes once and isolates strictly per person and office', async () => {
  const mine = await owner();
  const other = await owner('# Memória da Justisia\n## Atuação\n- Segredo de outra pessoa.\n');
  const view = await workingMemoryView(mine);
  assert.equal(view.entryCount, 2);
  assert.deepEqual(
    (await workingMemoryView(other)).sections[0].entries.map(entry => entry.text),
    ['Segredo de outra pessoa.'],
  );

  // The same person in another office has another memory.
  const elsewhere = { officeId: randomUUID(), userId: mine.userId };
  await db.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(elsewhere.officeId, 'Outro');
  assert.equal((await workingMemoryView(elsewhere)).entryCount, 0);
  const firstId = view.sections[0].entries[0].id;
  await assert.rejects(
    editMemoryEntry(elsewhere, { version: view.version, id: firstId, text: 'Invadida' }),
    { code: 'NOT_FOUND' },
  );

  // Manual edit and delete work by stable entry id and never resurrect migrated legacy notes.
  const edited = await editMemoryEntry(mine, { version: view.version, id: firstId, text: 'Atua em direito empresarial.' });
  assert.equal(edited.lastChangeBy, 'person');
  assert.match(await memoryPrompt(mine), /direito empresarial/);

  const secondId = edited.sections[0].entries[1].id;
  const afterDelete1 = await deleteMemoryEntry(mine, { version: edited.version, id: firstId });
  const afterDelete2 = await deleteMemoryEntry(mine, { version: afterDelete1.version, id: secondId });
  assert.equal(afterDelete2.entryCount, 0);
  // Reading again must stay empty (legacy row was marked migrated).
  assert.equal((await workingMemoryView(mine)).entryCount, 0);
});

test('local memory enforces incremental upsert, deduplication, delete, and strict entry/char limits', async () => {
  const ctx = await owner(null);

  const first = await upsertMemoryEntry(ctx, { category: 'working_style', content: '  Prefere   respostas   objetivas. ' });
  assert.equal(first.entry.content, 'Prefere respostas objetivas.');
  assert.equal(first.totalEntries, 1);

  // Exact normalized duplicate updates instead of creating a second row.
  const dup = await upsertMemoryEntry(ctx, { category: 'writing_conventions', content: 'prefere respostas objetivas.' });
  assert.equal(dup.entry.id, first.entry.id);
  assert.equal(dup.totalEntries, 1);

  // Update by explicit id.
  const updated = await upsertMemoryEntry(ctx, { id: first.entry.id, category: 'writing_conventions', content: 'Usa parágrafos curtos.' });
  assert.equal(updated.entry.id, first.entry.id);
  assert.equal(updated.entry.content, 'Usa parágrafos curtos.');

  // Prompt includes id for surgical edits.
  const prompt = await memoryPrompt(ctx);
  assert.match(prompt, new RegExp(`\\[${first.entry.id}\\] Usa parágrafos curtos\\.`));

  // Enforce MEMORY_MAX total character budget.
  const filler = 'A'.repeat(390);
  for (let i = 0; i < 10; i++) {
    await upsertMemoryEntry(ctx, { category: 'explicit_note', content: `${i} ${filler}` });
  }
  await assert.rejects(
    upsertMemoryEntry(ctx, { category: 'explicit_note', content: 'B'.repeat(200) }),
    (error: unknown) => (error as { code?: string; message?: string }).code === 'INVALID'
      && String((error as { message?: string }).message).includes(MEMORY_MAX.toLocaleString('pt-BR')),
  );

  // Clear wipes all entries.
  assert.deepEqual(await clearMemory(ctx), { cleared: true });
  assert.equal((await workingMemoryView(ctx)).entryCount, 0);

  // Enforce MEMORY_MAX_ENTRIES count cap.
  for (let i = 0; i < MEMORY_MAX_ENTRIES; i++) {
    await upsertMemoryEntry(ctx, { category: 'practice', content: `Nota ${i}` });
  }
  await assert.rejects(
    upsertMemoryEntry(ctx, { category: 'practice', content: 'Excedente' }),
    { code: 'INVALID' },
  );

  const view = await workingMemoryView(ctx);
  const removed = await removeMemoryEntryById(ctx, view.sections[0].entries[0].id);
  assert.equal(removed.deleted, true);
  assert.equal(removed.totalEntries, MEMORY_MAX_ENTRIES - 1);
});
