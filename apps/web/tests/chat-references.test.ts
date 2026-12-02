import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { UIMessage } from 'ai';
import { testDatabase as db } from './test-setup';
import { createConversation } from '../src/lib/ai-store';
import { chatPromptMessages } from '../src/lib/chat-prompt';
import { referenceScope, toolReferences } from '../src/lib/chat-references';
import { recordProvenance } from '../src/lib/case-pages/provenance';

test('history keeps its text when the only failing source was deleted, and notes the removal', async () => {
  const owner = { officeId: randomUUID(), userId: randomUUID() };
  await db.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(owner.officeId, 'Histórico');
  await db.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(owner.userId, `${owner.userId}@example.test`, 'Advogada');
  await db.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), owner.officeId, owner.userId);
  const conversation = await createConversation(db, owner);
  const policyFor = (documentId: string) => ({
    format: 1, digest: 'digest', origin: 'uncertain', eligible: false,
    owners: [owner.userId], guards: [{ kind: 'document', id: documentId }], observed: [], receipt: randomUUID(),
  });
  const goneId = randomUUID();
  await db.prepare(`INSERT INTO vault_document(id,office_id,case_id,folder_id,scope,original_name,stored_name,mime_type,byte_size,sha256,status,created_by)
    VALUES(?,?,NULL,NULL,'library','peticao.pdf',?,'application/pdf',12,?,'ready',?)`).run(goneId, owner.officeId, `${goneId}.pdf`, 'a'.repeat(64), owner.userId);
  await db.prepare('UPDATE vault_document SET deleted_at=CURRENT_TIMESTAMP WHERE id=?').run(goneId);
  const messages: UIMessage[] = [
    { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'analise a petição juntada' }], metadata: { contentPolicy: policyFor(goneId) } },
    { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: 'A petição pede tutela de urgência.' }] },
    { id: 'u2', role: 'user', parts: [{ type: 'text', text: 'e o prazo dela?' }] },
  ];
  const notices: { sourceRemoved?: boolean } = {};
  const history = await chatPromptMessages(owner, conversation.id, messages, false, [], undefined, notices);
  const text = JSON.stringify(history);
  assert.ok(text.includes('analise a petição juntada'), 'the person text survives the deleted source');
  assert.equal(notices.sourceRemoved, true);
});

test('legacy history also keeps its text when the only failing source was deleted', async () => {
  const owner = { officeId: randomUUID(), userId: randomUUID() };
  await db.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(owner.officeId, 'Histórico legado');
  await db.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(owner.userId, `${owner.userId}@example.test`, 'Advogada');
  await db.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), owner.officeId, owner.userId);
  const conversation = await createConversation(db, owner);
  const goneId = randomUUID();
  await db.prepare(`INSERT INTO vault_document(id,office_id,case_id,folder_id,scope,original_name,stored_name,mime_type,byte_size,sha256,status,created_by)
    VALUES(?,?,NULL,NULL,'library','peticao.pdf',?,'application/pdf',12,?,'ready',?)`).run(goneId, owner.officeId, `${goneId}.pdf`, 'a'.repeat(64), owner.userId);
  await recordProvenance(owner, 'conversation', conversation.id, { complete: false, dependencies: [{ kind: 'document', id: goneId }] });
  await db.prepare('UPDATE vault_document SET deleted_at=CURRENT_TIMESTAMP WHERE id=?').run(goneId);
  const messages: UIMessage[] = [
    { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'analise a petição juntada' }] },
    { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: 'A petição pede tutela de urgência.' }] },
    { id: 'u2', role: 'user', parts: [{ type: 'text', text: 'e o prazo dela?' }] },
  ];
  const notices: { sourceRemoved?: boolean } = {};
  const history = await chatPromptMessages(owner, conversation.id, messages, false, [], undefined, notices);
  assert.ok(JSON.stringify(history).includes('analise a petição juntada'));
  assert.equal(notices.sourceRemoved, true);
});

test('history still drops text whose source exists but is no longer accessible, and notes the removal', async () => {
  const owner = { officeId: randomUUID(), userId: randomUUID() };
  const otherOffice = randomUUID(); const otherUser = randomUUID();
  await db.prepare('INSERT INTO office(id,name) VALUES(?,?),(?,?)').run(owner.officeId, 'Histórico', otherOffice, 'Outro');
  await db.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?),(?,?,?)').run(owner.userId, `${owner.userId}@example.test`, 'Advogada', otherUser, `${otherUser}@example.test`, 'Outra');
  await db.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), owner.officeId, owner.userId);
  const conversation = await createConversation(db, owner);
  const keptId = randomUUID();
  await db.prepare(`INSERT INTO vault_document(id,office_id,case_id,folder_id,scope,original_name,stored_name,mime_type,byte_size,sha256,status,created_by)
    VALUES(?,?,NULL,NULL,'library','peticao.pdf',?,'application/pdf',12,?,'ready',?)`).run(keptId, otherOffice, `${keptId}.pdf`, 'a'.repeat(64), otherUser);
  const policy = {
    format: 1, digest: 'digest', origin: 'uncertain', eligible: false,
    owners: [owner.userId], guards: [{ kind: 'document', id: keptId }], observed: [], receipt: randomUUID(),
  };
  const messages: UIMessage[] = [
    { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'analise a petição juntada' }], metadata: { contentPolicy: policy } },
    { id: 'u2', role: 'user', parts: [{ type: 'text', text: 'pode continuar?' }] },
  ];
  const notices: { sourceRemoved?: boolean } = {};
  const history = await chatPromptMessages(owner, conversation.id, messages, false, [], undefined, notices);
  const text = JSON.stringify(history);
  assert.ok(!text.includes('analise a petição juntada'), 'revoked access still drops the turn text');
  assert.equal(notices.sourceRemoved, true);
});

test('"tente novamente" finds what the failed turn listed, only while the person stays in that context', async () => {
  const owner = { officeId: randomUUID(), userId: randomUUID() };
  await db.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(owner.officeId, 'Referências');
  await db.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(owner.userId, `${owner.userId}@example.test`, 'Advogada');
  await db.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), owner.officeId, owner.userId);
  const conversation = await createConversation(db, owner);
  const scope = referenceScope({ caseId: 'case-1', documentIds: ['d2', 'd1'] });
  const refs = toolReferences({ artifacts: [{ id: 'a1', title: 'Minuta – Instrumento de Ingresso', version: 2 }] });
  const messages: UIMessage[] = [
    { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'revisa ela pra mim' }] },
    { id: 'r1', role: 'assistant', parts: [
      { type: 'data-tool', id: 'c1', data: { callId: 'c1', name: 'k5_artifacts_list', summary: 'Listou documentos da Justisia: 1 documento(s) no contexto', state: 'completed', refs, scope } },
      { type: 'text', text: '[Não foi possível concluir a resposta. Tente novamente.]' },
    ] },
    { id: 'u2', role: 'user', parts: [{ type: 'text', text: 'tente novamente' }] },
  ];
  const text = async (current?: string) => JSON.stringify(await chatPromptMessages(owner, conversation.id, messages, false, undefined, current));
  // The same case and selection, in another order: the id and version come back as data.
  assert.match(await text(referenceScope({ caseId: 'case-1', documentIds: ['d1', 'd2'] })), /documento da Justisia a1 \\"Minuta – Instrumento de Ingresso\\" versão 2/);
  for (const other of [referenceScope({ caseId: 'case-2', documentIds: ['d1', 'd2'] }), referenceScope(undefined), undefined]) {
    const prompt = await text(other);
    assert.ok(!prompt.includes('documento da Justisia a1'), 'another context gets only the summary');
    assert.ok(prompt.includes('[ferramenta] Listou documentos da Justisia'));
  }
});
