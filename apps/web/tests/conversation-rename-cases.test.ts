import { testDb as db } from './test-setup';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import test, { after } from 'node:test';
import type { UIMessage } from 'ai';
import { authStore, withPostgres, withTransaction } from '../src/lib/database';
import { createConversation, conversation, saveMessages } from '../src/lib/ai-store';
import { admitTurn, releaseTurn, writeTurnHistory } from '../src/lib/chat-lease';
import { requestHeaders } from './support/request-headers';
import { LEGAL_VERSION } from '../src/lib/legal-version';

process.env.BETTER_AUTH_SECRET = randomBytes(48).toString('base64url');
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
const hooks = registerHooks({ resolve(specifier, context, next) {
  return specifier === 'next/headers' ? { url: new URL('./support/request-headers.ts', import.meta.url).href, shortCircuit: true } : next(specifier, context);
} });
after(() => hooks.deregister());

const origin = 'http://localhost:3000';
type Owner = { officeId: string; userId: string };
type Person = { cookie: string; owner: Owner };

async function fixture(count: number) {
  const pool = await authStore();
  const backend = globalThis as typeof globalThis & { k5Postgres?: { database: typeof db; store: typeof pool } };
  backend.k5Postgres = { database: db, store: pool };
  const { auth } = await import('../src/lib/auth');
  const people: Person[] = [];
  for (let index = 0; index < count; index++) {
    const signup = await withPostgres(pool, () => auth.handler(new Request(`${origin}/api/auth/sign-up/email`, {
      method: 'POST', headers: { origin, 'cf-connecting-ip': `10.126.0.${index + 1}`, 'content-type': 'application/json' },
      body: JSON.stringify({ name: `Pessoa ${index}`, officeName: `Escritório ${index}`, email: `${randomUUID()}@test.local`, password: 'Conversation-Test-2026!', acceptedLegalVersion: LEGAL_VERSION }),
    })));
    assert.equal(signup.status, 200, await signup.clone().text());
    const cookie = signup.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
    const { user } = await signup.json() as { user: { id: string } };
    const member = await db.prepare('SELECT office_id FROM office_member WHERE user_id=?').get<{ office_id: string }>(user.id);
    assert.ok(member);
    people.push({ cookie, owner: { userId: user.id, officeId: member.office_id } });
  }
  const call = (person: Person, path: string, init: RequestInit, action: (request: Request) => Promise<Response>) => {
    const headers = new Headers({ origin, cookie: person.cookie, 'content-type': 'application/json' });
    return withPostgres(pool, () => requestHeaders.run(headers, () => action(new Request(`${origin}${path}`, { ...init, headers }))));
  };
  return { people, call };
}

function textMessage(text: string): UIMessage[] {
  return [{ id: randomUUID(), role: 'user', parts: [{ type: 'text', text }] }];
}

function caseMessage(caseId: string, storage: 'part' | 'metadata', mention: Record<string, unknown> = { kind: 'case', id: caseId, label: 'Caso citado' }): UIMessage[] {
  return [{
    id: randomUUID(), role: 'user',
    ...(storage === 'metadata' ? { metadata: { lumeScope: {
      version: 2, label: 'Caso citado', documentIds: [], researchReferenceIds: [], mentions: [mention],
    } } } : {}),
    parts: [
      { type: 'text', text: 'Analise este caso.' },
      ...(storage === 'part' ? [{ type: 'data-mention', id: `mention-${mention.kind}-${mention.id}`, data: mention }] : []),
    ],
  }] as UIMessage[];
}

test('PATCH rename survives later history writes without changing message activity time or ownership checks', async () => {
  const { people, call } = await fixture(2);
  const [owner, other] = people;
  const { id } = await createConversation(db, owner.owner);
  await saveMessages(db, owner.owner, id, textMessage('Título automático original'));
  const before = await conversation(db, owner.owner, id);
  assert.ok(before);
  const { PATCH } = await import('../src/app/api/conversations/[id]/route');
  const params = { params: Promise.resolve({ id }) };
  const renamed = await call(owner, `/api/conversations/${id}`, {
    method: 'PATCH', body: JSON.stringify({ title: '  Nome escolhido pela pessoa  ' }),
  }, request => PATCH(request, params));
  assert.equal(renamed.status, 200, await renamed.clone().text());
  assert.deepEqual(await renamed.json(), { conversation: { id, title: 'Nome escolhido pela pessoa', updatedAt: before.conversation.updatedAt } });

  await saveMessages(db, owner.owner, id, textMessage('Nova mensagem não pode substituir o nome'));
  assert.equal((await conversation(db, owner.owner, id))?.conversation.title, 'Nome escolhido pela pessoa');

  const lease = await withTransaction(tx => admitTurn(tx, owner.owner, id));
  const duringTurn = textMessage('Mensagem durante a resposta');
  assert.equal(await writeTurnHistory(owner.owner, id, lease, duringTurn), true);
  assert.equal(await releaseTurn(owner.owner, id, lease, duringTurn), true);
  assert.equal((await conversation(db, owner.owner, id))?.conversation.title, 'Nome escolhido pela pessoa');

  const forbidden = await call(other, `/api/conversations/${id}`, {
    method: 'PATCH', body: JSON.stringify({ title: 'Nome de outra pessoa' }),
  }, request => PATCH(request, params));
  assert.equal(forbidden.status, 404);
  assert.equal((await forbidden.json()).error, 'Conversa não encontrada.');
  assert.equal((await conversation(db, owner.owner, id))?.conversation.title, 'Nome escolhido pela pessoa');

  const invalid = await call(owner, `/api/conversations/${id}`, {
    method: 'PATCH', body: JSON.stringify({ title: 'x'.repeat(121) }),
  }, request => PATCH(request, params));
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).error, 'O título da conversa deve ter no máximo 120 caracteres.');
  const blank = await call(owner, `/api/conversations/${id}`, {
    method: 'PATCH', body: JSON.stringify({ title: '   ' }),
  }, request => PATCH(request, params));
  assert.equal(blank.status, 400);
  assert.equal((await blank.json()).error, 'Informe um título para a conversa.');
});

test('case conversations include only the current user citations, require case access and cascade on delete', async () => {
  const { people, call } = await fixture(3);
  const [owner, associate, outsider] = people;
  const caseId = randomUUID();
  await db.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)')
    .run(caseId, owner.owner.officeId, 'Caso compartilhado', owner.owner.userId);
  await db.prepare(`INSERT INTO case_participant(office_id,case_id,user_id,permission,invited_by)
    VALUES(?,?,?,'editor',?)`).run(owner.owner.officeId, caseId, associate.owner.userId, owner.owner.userId);

  const own = await createConversation(db, owner.owner);
  const ownWithoutCitation = await createConversation(db, owner.owner);
  const ownOtherCase = await createConversation(db, owner.owner);
  const shared = await createConversation(db, associate.owner);
  await saveMessages(db, owner.owner, own.id, caseMessage(caseId, 'part'));
  await saveMessages(db, owner.owner, ownWithoutCitation.id, textMessage('Conversa sem menção'));
  await saveMessages(db, owner.owner, ownOtherCase.id, caseMessage(randomUUID(), 'part'));
  await saveMessages(db, associate.owner, shared.id, caseMessage(caseId, 'metadata'));
  // A note of the case carries the caseId the server resolved, so it cites the case too.
  const ownPage = await createConversation(db, owner.owner);
  await saveMessages(db, owner.owner, ownPage.id, caseMessage(caseId, 'part', { kind: 'page', id: randomUUID(), caseId, label: 'Nota do caso' }));

  const route = await import('../src/app/api/cases/[caseId]/conversations/route');
  const params = { params: Promise.resolve({ caseId }) };
  const list = (person: Person) => call(person, `/api/cases/${caseId}/conversations`, {}, request => route.GET(request, params));
  const ownerList = await list(owner);
  assert.equal(ownerList.status, 200, await ownerList.clone().text());
  assert.deepEqual((await ownerList.json()).conversations.map((item: { id: string }) => item.id), [ownPage.id, own.id]);
  const associateList = await list(associate);
  assert.equal(associateList.status, 200, await associateList.clone().text());
  assert.deepEqual((await associateList.json()).conversations.map((item: { id: string }) => item.id), [shared.id]);
  assert.equal((await list(outsider)).status, 404);

  const { DELETE } = await import('../src/app/api/conversations/[id]/route');
  const removed = await call(owner, `/api/conversations/${own.id}`, { method: 'DELETE', body: '{}' },
    request => DELETE(request, { params: Promise.resolve({ id: own.id }) }));
  assert.equal(removed.status, 204, await removed.text());
  assert.equal(await db.prepare('SELECT 1 FROM ai_conversation_case WHERE conversation_id=?').get(own.id), undefined);
  assert.deepEqual((await (await list(owner)).json()).conversations.map((item: { id: string }) => item.id), [ownPage.id]);

  // A later history without the mention takes the conversation out of the case.
  await saveMessages(db, owner.owner, ownPage.id, textMessage('Mensagem sem menção'));
  assert.deepEqual((await (await list(owner)).json()).conversations, []);
  assert.deepEqual((await (await list(associate)).json()).conversations.map((item: { id: string }) => item.id), [shared.id]);
});
