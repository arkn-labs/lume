import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { UIMessage } from 'ai';
import { testDatabase as db } from './test-setup';
import { createConversation } from '../src/lib/ai-store';
import { chatPromptMessages } from '../src/lib/chat-prompt';
import { referenceScope, toolReferences } from '../src/lib/chat-references';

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
      { type: 'data-tool', id: 'c1', data: { callId: 'c1', name: 'k5_artifacts_list', summary: 'Listou documentos do Lume: 1 documento(s) no contexto', state: 'completed', refs, scope } },
      { type: 'text', text: '[Não foi possível concluir a resposta. Tente novamente.]' },
    ] },
    { id: 'u2', role: 'user', parts: [{ type: 'text', text: 'tente novamente' }] },
  ];
  const text = async (current?: string) => JSON.stringify(await chatPromptMessages(owner, conversation.id, messages, false, undefined, current));
  // The same case and selection, in another order: the id and version come back as data.
  assert.match(await text(referenceScope({ caseId: 'case-1', documentIds: ['d1', 'd2'] })), /documento do Lume a1 \\"Minuta – Instrumento de Ingresso\\" versão 2/);
  for (const other of [referenceScope({ caseId: 'case-2', documentIds: ['d1', 'd2'] }), referenceScope(undefined), undefined]) {
    const prompt = await text(other);
    assert.ok(!prompt.includes('documento do Lume a1'), 'another context gets only the summary');
    assert.ok(prompt.includes('[ferramenta] Listou documentos do Lume'));
  }
});
