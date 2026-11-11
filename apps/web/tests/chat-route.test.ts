import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import test, { after } from 'node:test';
import { authStore, withPostgres } from '../src/lib/database';
import { createConversation } from '../src/lib/ai-store';
import { releaseTurn } from '../src/lib/chat-lease';
import { createAiConnection } from '../src/lib/ai-connections-core';
import { requestHeaders } from './support/request-headers';
import { executor } from './support/chat-route-executor';
import { createPage } from '../src/lib/case-pages/service';
import { LEGAL_VERSION } from '../src/lib/legal-version';
import { recordAcceptance } from '../src/lib/legal-acceptance';

process.env.BETTER_AUTH_SECRET = randomBytes(48).toString('base64url');
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
const hooks = registerHooks({ resolve(specifier, context, next) {
  const substitute = specifier === 'next/headers' ? './support/request-headers.ts'
    : specifier === '@/lib/chat-run' && context.parentURL?.includes('/api/chat/route.ts') ? './support/chat-route-executor.ts' : null;
  return substitute ? { url: new URL(substitute, import.meta.url).href, shortCircuit: true } : next(specifier, context);
} });
after(() => hooks.deregister());

async function fixture() {
  const pool = await authStore();
  const backend = globalThis as typeof globalThis & { k5Postgres?: { database: typeof testDb; store: typeof pool } };
  backend.k5Postgres = { database: testDb, store: pool };
  const { auth } = await import('../src/lib/auth');
  const { POST } = await import('../src/app/api/chat/route');
  const origin = 'http://localhost:3000';
  const signup = await withPostgres(pool, () => auth.handler(new Request(`${origin}/api/auth/sign-up/email`, {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Teste', officeName: 'Teste', email: `${randomUUID()}@test.local`, password: 'Route-Test-2026!', acceptedLegalVersion: LEGAL_VERSION }),
  })));
  assert.equal(signup.status, 200);
  const cookie = signup.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  const { user } = await signup.json();
  await recordAcceptance(testDb, user.id, 'ai_notice');
  const member = await testDb.prepare('SELECT office_id FROM office_member WHERE user_id=?').get<{ office_id: string }>(user.id);
  assert.ok(member);
  const owner = { userId: user.id, officeId: member.office_id };
  await createAiConnection(testDb, Buffer.from(process.env.K5_CREDENTIALS_KEY!, 'base64'), user.id,
    { name: `Direta ${user.id}`, provider: 'openai', apiKey: 'synthetic-route-key' });
  const post = (id: string, text = 'Nova pergunta', extra: Record<string, unknown> = {}) => {
    const headers = new Headers({ origin, cookie, 'content-type': 'application/json' });
    return withPostgres(pool, () => requestHeaders.run(headers, () => POST(new Request(`${origin}/api/chat`, {
      method: 'POST', headers, body: JSON.stringify({ conversationId: id, message: { id: randomUUID(), role: 'user', parts: [{ type: 'text', text }] }, ...extra }),
    }))));
  };
  return { owner, post };
}

test('POST refuses the turn until the person accepts the current AI notice, and stores nothing', async () => {
  const { owner, post } = await fixture();
  const { id } = await createConversation(testDb, owner);
  const turns = executor.turns.length;
  await testDb.prepare("DELETE FROM legal_acceptance WHERE user_id=? AND document='ai_notice'").run(owner.userId);
  const refused = await post(id, 'Conteúdo que não pode sair');
  assert.equal(refused.status, 403);
  assert.match((await refused.json()).error, /aviso sobre o uso de inteligência artificial/);
  assert.equal(executor.turns.length, turns);
  const stored = await testDb.prepare('SELECT messages FROM ai_conversation WHERE id=?').get<{ messages: string }>(id);
  assert.doesNotMatch(String(stored?.messages), /Conteúdo que não pode sair/);
  await recordAcceptance(testDb, owner.userId, 'ai_notice');
  const accepted = await post(id, 'Agora pode');
  assert.equal(accepted.status, 200, await accepted.text());
  await releaseTurn(owner, id, executor.turns.at(-1)!.lease);
});

test('POST regenerates the stored shared page selection and refuses it after current case access disappears', async () => {
  const { owner, post } = await fixture();
  const { id } = await createConversation(testDb, owner);
  const caseId = randomUUID();
  await testDb.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, owner.officeId, 'Página congelada', owner.userId);
  const { page } = await createPage(owner, { caseId, folderId: null, title: 'Trecho original', content: 'Conteúdo compartilhado' });
  const document = { kind: 'case-page', caseId, id: page.id };
  const message = { id: randomUUID(), role: 'user', parts: [{ type: 'text', text: 'Revise este trecho' }] };
  const first = await post(id, '', { message, document, selection: { document, excerpt: 'Conteúdo compartilhado' }, canvasHref: `/app/vault/cases/${caseId}/pages/${page.id}` });
  assert.equal(first.status, 200, await first.text());
  await releaseTurn(owner, id, executor.turns.at(-1)!.lease);
  const retry = await post(id, '', { message, trigger: 'regenerate-message', canvasHref: '/app/agenda', document: { kind: 'artifact', id: page.id } });
  assert.equal(retry.status, 200, await retry.text());
  const turn = executor.turns.at(-1)!;
  assert.deepEqual(turn.request.document, document);
  assert.deepEqual(turn.request.selection, { document, excerpt: 'Conteúdo compartilhado' });
  await releaseTurn(owner, id, turn.lease);
  await testDb.prepare('UPDATE vault_case SET deleted_at=CURRENT_TIMESTAMP WHERE id=?').run(caseId);
  assert.equal((await post(id, '', { message, trigger: 'regenerate-message', canvasHref: '/app/agenda' })).status, 404);
  assert.equal(executor.turns.at(-1), turn);
});
