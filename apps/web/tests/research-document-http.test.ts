import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import test, { after } from 'node:test';
import { authStore, withPostgres } from '../src/lib/database';
import { requestHeaders } from './support/request-headers';
import { LEGAL_VERSION } from '../src/lib/legal-version';
import { defaultResearchCriteria, researchSearchViewSchema } from '../src/lib/research/contracts';
import { upsertInstallation } from '../src/lib/judicial/repositories/installations';
import { upsertSourceJudgment } from '../src/lib/research/catalog';

process.env.BETTER_AUTH_SECRET = randomBytes(48).toString('base64url');
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
const origin = 'http://localhost:3000';
const hooks = registerHooks({ resolve(specifier, context, next) {
  return specifier === 'next/headers' ? { url: new URL('./support/request-headers.ts', import.meta.url).href, shortCircuit: true } : next(specifier, context);
} });
after(() => hooks.deregister());

async function fixture() {
  const pool = await authStore();
  const backend = globalThis as typeof globalThis & { k5Postgres?: { database: typeof testDb; store: typeof pool } };
  backend.k5Postgres = { database: testDb, store: pool };
  const { auth } = await import('../src/lib/auth');
  const signup = await withPostgres(pool, () => auth.handler(new Request(`${origin}/api/auth/sign-up/email`, {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Pesquisa HTTP', officeName: 'Pesquisa HTTP', email: `${randomUUID()}@test.local`, password: 'Route-Test-2026!', acceptedLegalVersion: LEGAL_VERSION }),
  })));
  assert.equal(signup.status, 200);
  const cookie = signup.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  const { user } = await signup.json() as { user: { id: string } };
  const call = async (path: string, input: unknown, handler: (request: Request) => Promise<Response>, extra: Record<string, string> = {}) => {
    const headers = new Headers({ origin, cookie, 'content-type': 'application/json', ...extra });
    return withPostgres(pool, () => requestHeaders.run(headers, () => handler(new Request(`${origin}${path}`, { method: 'POST', headers, body: JSON.stringify(input) }))));
  };
  const operations = await import('../src/app/api/research/operations/[operation]/route');
  const operation = (name: string, input: unknown, extra?: Record<string, string>) => call(`/api/research/operations/${name}`, input, request => operations.POST(request, { params: Promise.resolve({ operation: name }) }), extra);
  return { call, operation, userId: user.id };
}

test('leituras privadas POST exigem sessão e origem, respondendo no-store também ao recusar', async () => {
  const owner = await fixture();
  const denials: Array<{ headers: Record<string, string>; status: number }> = [{ headers: { cookie: '' }, status: 401 }, { headers: { origin: 'https://untrusted.example' }, status: 403 }, { headers: { origin: '' }, status: 403 }];
  for (const { headers, status } of denials) {
    const denied = await owner.operation('catalog', {}, headers);
    assert.equal(denied.status, status);
    assert.equal(denied.headers.get('cache-control'), 'private, no-store');
  }
  const response = await owner.operation('catalog', {});
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal((await owner.operation('arbitrary-executor', {})).status, 404);
});

test('editor público inicia pesquisa humana sem aprovação WebMCP e leitura não aceita outro dono ou sessão revogada', async () => {
  const owner = await fixture(), other = await fixture();
  const artifacts = await import('../src/app/api/artifacts/route');
  const created = await owner.call('/api/artifacts', { title: 'Peça pessoal HTTP', content: 'O passageiro relata atraso do voo.' }, artifacts.POST);
  assert.equal(created.status, 201);
  const artifact = (await created.json() as { artifact: { id: string; version: number } }).artifact;
  const searches = await import('../src/app/api/research/searches/route');
  const started = await owner.call('/api/research/searches', { kind: 'document', source: { kind: 'editor', ref: { kind: 'artifact', id: artifact.id }, expectedVersion: artifact.version, scope: { kind: 'whole' } }, hint: '', criteria: defaultResearchCriteria, idempotencyKey: randomUUID() }, searches.POST);
  assert.equal(started.status, 201);
  const search = researchSearchViewSchema.parse((await started.json() as { search: unknown }).search);
  assert.equal(search.document?.state.kind, 'planning');
  assert.equal((await owner.operation('search', { searchId: search.id })).status, 200);
  assert.equal((await other.operation('search', { searchId: search.id })).status, 404);
  await testDb.prepare('DELETE FROM session WHERE "userId"=?').run(owner.userId);
  assert.equal((await owner.operation('search', { searchId: search.id })).status, 401);
});

test('HTTP humano lê fonte local-only e projeção WebMCP omite seu texto e citação', async () => {
  const owner = await fixture(), tribunal = `TJ${randomUUID().slice(0, 8)}`;
  const source = await upsertInstallation({ kind: 'jurisprudence_api', courtCode: tribunal, courtName: 'Fonte sintética HTTP', degree: 'second', system: 'proprietary', purpose: 'jurisprudence', authKind: 'none', discoveryStatus: 'pilot', permissions: { query: 'permitido', cache: 'permitido', documents: 'permitido', redistribution: 'permitido', ai: 'nao_esclarecido' }, enabled: true, allowedHosts: [], rateLimitPerMinute: 1000, dailyRequestBudget: 1000 });
  await upsertSourceJudgment(source, { sourceJudgmentId: randomUUID(), tribunal, courtUnit: null, caseNumber: null, title: 'Julgado apenas para leitura HTTP', className: null, rapporteur: null, decisionType: 'acordao', decisionDate: '2026-10-10', sourceUpdatedAt: null, sourceUrl: null, ementa: 'Atraso do voo e ausência de prova do dano.', fullText: null, fullTextStatus: 'unavailable' });
  const searches = await import('../src/app/api/research/searches/route');
  const started = await owner.call('/api/research/searches', { kind: 'topic', query: 'atraso voo', criteria: { ...defaultResearchCriteria, installations: { kind: 'selected', values: [source.id] } }, sources: { kind: 'corpus' }, idempotencyKey: randomUUID() }, searches.POST);
  assert.equal(started.status, 201);
  const search = researchSearchViewSchema.parse((await started.json() as { search: unknown }).search);
  const manualResponse = await owner.operation('search', { searchId: search.id });
  assert.equal(manualResponse.status, 200);
  const manual = researchSearchViewSchema.parse((await manualResponse.json() as { search: unknown }).search);
  assert.equal(manual.pages[0].results[0].title, 'Julgado apenas para leitura HTTP');
  assert.match(manual.pages[0].results[0].ementa ?? '', /ausência de prova/);
  const agentResponse = await owner.operation('search', { searchId: search.id }, { 'x-k5-surface': 'webmcp' });
  assert.equal(agentResponse.status, 200);
  const projected = researchSearchViewSchema.parse((await agentResponse.json() as { search: unknown }).search).pages[0].results[0];
  assert.equal(projected.title, 'Julgado indisponível');
  assert.equal(projected.ementa, null);
  assert.equal(projected.snapshot, undefined);
});
