import { testDb as db } from './test-setup';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { ensureOfficeForUser } from '../src/lib/offices';
import { fixtureSession } from './session-fixture';
import { invite, respond } from '../src/lib/collaboration/service';
import { runCapability } from '../src/lib/agent-tools';
import { createPage } from '../src/lib/case-pages/service';
import { createPrivateDocument } from '../src/lib/documents/service';
import {
  applyMentionSelection,
  findActiveMention,
  mentionKey,
} from '../src/lib/chat-mention-contract';
import {
  authorizeChatMentions,
  resolveMentionedTurnContext,
  searchChatMentions,
} from '../src/lib/chat-mentions';
import { authorizeMessageScope } from '../src/lib/chat-scope-server';
import { UntrustedToolResultGuard } from '../src/lib/agent-guard';

test('findActiveMention and applyMentionSelection parse @ triggers and ignore emails or completed mentions', () => {
  assert.deepEqual(findActiveMention('@', 1), { start: 0, end: 1, query: '' });
  assert.deepEqual(findActiveMention('Analise @silva', 14), { start: 8, end: 14, query: 'silva' });
  assert.equal(findActiveMention('contato@escritorio.com.br', 25), null);
  assert.equal(findActiveMention('@Caso Silva ', 12, ['Caso Silva']), null);
  assert.equal(findActiveMention('Analise @silva', 14, [], 8), null);

  const applied = applyMentionSelection('Compare @sil com o contrato', { start: 8, end: 12 }, 'Caso Silva');
  assert.equal(applied.text, 'Compare @Caso Silva com o contrato');
  assert.equal(findActiveMention(applied.text, applied.caret, ['Caso Silva']), null);
});

test('chat mentions list, authorize and resolve artifacts, clients, cases, associates, files, pages and tasks with access control', async () => {
  const prefix = 'Mention' + randomUUID().slice(0, 8);
  async function person(name: string) {
    const userId = randomUUID();
    const email = `${userId}@mention.test`;
    await db.prepare('INSERT INTO "user"(id,name,email) VALUES(?,?,?)').run(userId, name, email);
    const office = await ensureOfficeForUser(db, { id: userId, officeName: name });
    return { email, context: { officeId: office.officeId, userId, sessionId: await fixtureSession(userId) } };
  }

  const owner = await person(`${prefix} Advogada`);
  const associate = await person(`${prefix} Associado`);
  const outsider = await person('Outsider');

  await respond(associate.context, (await invite(owner.context, { email: associate.email })).id, true);

  const caseId = randomUUID();
  await db
    .prepare('INSERT INTO vault_case(id,office_id,name,description,created_by) VALUES(?,?,?,?,?)')
    .run(caseId, owner.context.officeId, `${prefix} Caso`, 'Descrição relevante do caso', owner.context.userId);

  const clientResult = (await runCapability(owner.context, 'k5_crm_create_client', {
    name: `${prefix} Cliente`,
    email: 'cliente@mention.test',
  })) as { client: { id: string } };
  const taskResult = (await runCapability(owner.context, 'k5_agenda_create_activity', {
    kind: 'task',
    title: `${prefix} Tarefa`,
  })) as { activity: { id: string } };
  const page = (
    await createPage(owner.context, {
      caseId,
      folderId: null,
      title: `${prefix} Página`,
      content: 'Conteúdo compartilhado da página.',
    })
  ).page;
  const artifact = await createPrivateDocument(owner.context, {
    title: `${prefix} Minuta`,
    content: 'Cláusula primeira da minuta.',
  });

  const fileId = randomUUID();
  await db
    .prepare(
      `INSERT INTO vault_document(id,office_id,case_id,scope,original_name,stored_name,mime_type,byte_size,sha256,status,created_by)
       VALUES(?,?,?,'case',?,?,'text/plain',24,?,'ready',?)`,
    )
    .run(fileId, owner.context.officeId, caseId, `${prefix} Arquivo.txt`, `${fileId}.txt`, 'b'.repeat(64), owner.context.userId);
  await db
    .prepare(
      `INSERT INTO vault_document_version(id,office_id,document_id,version,original_name,stored_name,mime_type,byte_size,sha256,created_by,is_active)
       SELECT ?,office_id,id,1,original_name,stored_name,mime_type,byte_size,sha256,created_by,1 FROM vault_document WHERE id=?`,
    )
    .run(randomUUID(), fileId);
  await db
    .prepare('UPDATE vault_document SET extracted_version=1,extracted_sha256=sha256 WHERE id=?')
    .run(fileId);
  await db
    .prepare(
      `INSERT INTO vault_document_chunk(id,office_id,document_id,ordinal,stable_reference,content)
       VALUES(?,?,?,0,'parágrafo:1','Texto extraído do arquivo mencionado.')`,
    )
    .run(randomUUID(), owner.context.officeId, fileId);

  // Empty query returns suggestions across categories
  const initialItems = await searchChatMentions(owner.context, '', { caseId });
  assert.ok(initialItems.length > 0);

  // Filtered query finds all 7 mentionable kinds
  const matching = await searchChatMentions(owner.context, prefix, { caseId });
  assert.deepEqual(
    [...new Set(matching.map((item) => item.kind))].sort(),
    ['artifact', 'associate', 'case', 'client', 'file', 'page', 'task'],
  );

  // Outsider sees none of owner's items
  const outsiderMatches = await searchChatMentions(outsider.context, prefix);
  assert.deepEqual(outsiderMatches, []);
  await assert.rejects(() =>
    authorizeChatMentions(outsider.context, [{ kind: 'artifact', id: artifact.id }]),
  );
  await assert.rejects(() =>
    authorizeChatMentions(outsider.context, [{ kind: 'client', id: clientResult.client.id }]),
  );

  // Authorize scope with mentions and resolve turn context
  const scope = await authorizeMessageScope(owner.context, {
    canvasHref: '/app/command-center',
    documentIds: [],
    researchReferenceIds: [],
    mentions: matching.map((item) => ({ kind: item.kind, id: item.id, caseId: item.caseId })),
  });
  assert.equal(scope.mentions?.length, 7);
  assert.match(scope.label, /7 menções$/);

  const guard = new UntrustedToolResultGuard(async () => false);
  const resolved = await resolveMentionedTurnContext(
    owner.context,
    scope.mentions!,
    guard,
    new Set(),
  );
  assert.equal(resolved.promptBlocks.length, 7);
  assert.ok(resolved.promptBlocks.some((block) => block.includes('Cláusula primeira da minuta.')));
  assert.ok(resolved.promptBlocks.some((block) => block.includes('cliente@mention.test')));
  assert.ok(resolved.promptBlocks.some((block) => block.includes('Descrição relevante do caso')));
  assert.ok(resolved.promptBlocks.some((block) => block.includes(associate.email)));
  assert.ok(resolved.promptBlocks.some((block) => block.includes('Texto extraído do arquivo mencionado.')));
  assert.ok(resolved.promptBlocks.some((block) => block.includes('Conteúdo compartilhado da página.')));
  assert.ok(resolved.promptBlocks.some((block) => block.includes(taskResult.activity.id)));

  // Disabling Lume on the case blocks case/page/file mentions
  await db.prepare('UPDATE vault_case SET lume_enabled = FALSE WHERE id = ?').run(caseId);
  const afterDisable = await searchChatMentions(owner.context, prefix);
  assert.equal(
    afterDisable.some((item) => [caseId, page.id, fileId].includes(item.id)),
    false,
  );
  await assert.rejects(() =>
    authorizeChatMentions(owner.context, [{ kind: 'case', id: caseId, caseId }]),
  );
  assert.ok(mentionKey({ kind: 'artifact', id: artifact.id }).includes(artifact.id));
});
