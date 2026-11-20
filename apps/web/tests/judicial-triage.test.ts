import { testDb as db } from './test-setup';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test, { type TestContext } from 'node:test';
import { createAiConnection } from '../src/lib/ai-connections-core';
import { updateModelAssignment } from '../src/lib/ai-assignments-core';
import { authStore, withPostgres } from '../src/lib/database';
import { parseCredentialKeyring } from '../src/lib/platform-crypto';
import { recordAcceptance } from '../src/lib/legal-acceptance';
import { LEGAL_VERSION } from '../src/lib/legal-version';
import { findOfficeForUser } from '../src/lib/offices';
import { createOabWatch, startOabSearch } from '../src/lib/judicial/oab-service';
import { processNextJudicialJob } from '../src/lib/judicial/jobs/collector';
import { scheduleDueSubscriptions } from '../src/lib/judicial/jobs/scheduler';
import { processNextPublicationTriage } from '../src/lib/judicial/jobs/triage-worker';
import { fixtureKey, resetTransport, setFixtureTransport } from '../src/lib/judicial/connectors';
import { createCaseLink, unlinkCase } from '../src/lib/judicial/repositories/links';
import { getPublicationTriage, setPublicationTriage } from '../src/lib/judicial/triage-service';
import { dueProcessors } from '../src/lib/processor-schedule';
import { openModules } from './support/open-module';
import { fixtureSession } from './session-fixture';

const installationId = 'djen-public-oab-v1';
const identity = { oabNumber: '12345A', uf: 'SP' } as const;
const cnj = '00000010520258260100';
const original = 'Intime-se a parte autora para juntar o comprovante de endereço.';
const correction = 'Errata: onde se lê parte autora, leia-se parte ré.';
const preparedText = 'Juntada de comprovante de endereço: [indicar documento e identificação da parte responsável].';
const response = {
  decision: 'prepared', summary: 'O despacho pede comprovante de endereço.',
  recommendation: 'Identifique e confira o comprovante antes da juntada.',
  sourceExcerpt: original, preparedText, materialDoubt: null, deadlineCheck: false,
};
const today = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

async function fixture({ module = true, ai = true, notice = true, account }: {
  module?: boolean; ai?: boolean; notice?: boolean; account?: { userId: string; officeId: string; sessionId: string };
} = {}) {
  const userId = account?.userId ?? randomUUID(), officeId = account?.officeId ?? randomUUID(), caseId = randomUUID();
  if (!account) {
    await db.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@triage.test`, 'Advogada');
    await db.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório da triagem');
    await db.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  }
  const owner = { userId, officeId, sessionId: account?.sessionId ?? await fixtureSession(userId) };
  await db.prepare('INSERT INTO vault_case(id,office_id,created_by,name,description) VALUES(?,?,?,?,?)')
    .run(caseId, officeId, userId, 'Caso sintético', 'Comprovante informado pelo cliente; falta localizar o arquivo.');
  if (module) await openModules(officeId, ['publications']);
  await recordAcceptance(db, userId, 'terms');
  if (notice) await recordAcceptance(db, userId, 'ai_notice');
  await db.prepare(`UPDATE judicial_source_installation SET enabled=1,live_transport_enabled=1,rate_limit_per_minute=60000,
    permission_ai=? WHERE id=?`).run(ai ? 'permitido' : 'nao_esclarecido', installationId);
  const { link } = await createCaseLink({ ...owner, caseId, installationId, cnjNumber: cnj, nativeNumber: null, degree: 'first', confirmed: true });
  const { watch } = await createOabWatch(owner, identity);

  const publication = (body = original, kind = 'Intimação') => ({
    id: randomUUID(), texto: body, numeroProcesso: cnj, numeroEdicao: '3010', numeroPagina: '70',
    dataDisponibilizacao: today(), tipoComunicacao: kind,
  });
  async function collect(items: ReturnType<typeof publication>[], kind: 'watch' | 'search' = 'watch') {
    let window: { windowFrom: string; windowTo: string } | undefined;
    if (kind === 'search') {
      const date = today();
      await startOabSearch(owner, { ...identity, from: date, to: date, idempotencyKey: randomUUID() });
      window = { windowFrom: date, windowTo: date };
    } else {
      await db.prepare('UPDATE judicial_subscription SET next_run_at=0 WHERE id=(SELECT subscription_id FROM judicial_oab_watch WHERE id=?)')
        .run(watch.id);
      // Move the clock to another real scheduling slot without waiting six hours.
      const scheduleNow = Date.now() + (slot++) * 21_600_000;
      assert.equal((await scheduleDueSubscriptions(scheduleNow)).queued, 1);
      window = await db.prepare(`SELECT j.window_from AS "windowFrom",j.window_to AS "windowTo"
        FROM judicial_sync_job j JOIN judicial_oab_watch w ON w.subscription_id=j.subscription_id
        WHERE w.id=? ORDER BY j.sequence_no DESC LIMIT 1`).get<{ windowFrom: string; windowTo: string }>(watch.id);
    }
    assert.ok(window);
    await db.prepare('DELETE FROM judicial_rate_budget WHERE office_id=?').run(officeId);
    setFixtureTransport(new Map([[fixtureKey(installationId, 'GET', 'api/v1/comunicacao', {
      numeroOab: identity.oabNumber, ufOab: identity.uf,
      dataDisponibilizacaoInicio: window.windowFrom, dataDisponibilizacaoFim: window.windowTo,
      itensPorPagina: 100, pagina: 1,
    }), { body: JSON.stringify({ count: items.length, items }) }]]));
    const outcome = await processNextJudicialJob();
    assert.ok(outcome);
    assert.equal(outcome.status, 'completed', outcome.detail);
    return outcome;
  }
  let slot = 0;
  return { owner, caseId, link, collect, publication, enable: () => setPublicationTriage(owner, caseId, true),
    get: () => getPublicationTriage(owner, caseId) };
}

async function provider(t: TestContext, actor: string, answer: (call: number) => object | Promise<object> = () => response) {
  const connection = await createAiConnection(db, parseCredentialKeyring(), actor, {
    name: `Triagem ${actor}`, provider: 'cliproxyapi', apiKey: 'synthetic-triage-key',
  });
  await updateModelAssignment(db, actor, {
    scope: 'task', target: 'summary.publication_triage',
    model: { mode: 'explicit', connectionId: connection.id, modelId: 'gpt-6-luna' }, effort: { mode: 'provider_default' },
  });
  const wire: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    assert.equal(req.url, 'https://api.lume.software/v1/responses');
    wire.push(await req.text());
    const output = await answer(wire.length);
    return Response.json({
      id: `resp_${wire.length}`, object: 'response', created_at: 1, model: 'gpt-6-luna', status: 'completed',
      output: [{ type: 'message', id: `msg_${wire.length}`, role: 'assistant', status: 'completed',
        content: [{ type: 'output_text', text: JSON.stringify(output), annotations: [] }] }],
      usage: { input_tokens: 40, output_tokens: 10, total_tokens: 50 },
    });
  });
  return wire;
}

test.beforeEach(async () => {
  await db.exec("UPDATE judicial_subscription SET status='cancelled' WHERE status='active'");
});
test.afterEach(() => resetTransport());

test('opt-in HTTP → OAB recorrente → entrega privada cobrada via HTTP, sem chat, histórico ou replay', async t => {
  const origin = 'http://localhost:3000';
  process.env.BETTER_AUTH_URL = origin;
  process.env.BETTER_AUTH_SECRET = randomBytes(48).toString('base64url');
  const pool = await authStore();
  // As in chat-route.test.ts, both TS module loaders must share the test pool for Better Auth.
  const backend = globalThis as typeof globalThis & { k5Postgres?: { database: typeof db; store: typeof pool } };
  const previous = backend.k5Postgres;
  backend.k5Postgres = { database: db, store: pool };
  t.after(() => { backend.k5Postgres = previous; });
  const { auth } = await import('../src/lib/auth');
  const { GET, PATCH } = await import('../src/app/api/cases/[caseId]/publication-triage/route');
  const signup = await withPostgres(pool, () => auth.handler(new Request(`${origin}/api/auth/sign-up/email`, {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Advogada', officeName: 'Escritório da triagem',
      email: `${randomUUID()}@triage.test`, password: 'Senha-sintetica-2026!', acceptedLegalVersion: LEGAL_VERSION }),
  })));
  assert.equal(signup.status, 200, await signup.clone().text());
  const { user } = await signup.json() as { user: { id: string } };
  const office = await findOfficeForUser(db, user.id);
  assert.ok(office);
  const cookie = signup.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  const session = await withPostgres(pool, () => auth.api.getSession({ headers: new Headers({ cookie }) }));
  assert.ok(session);
  const f = await fixture({ account: { userId: user.id, officeId: office.officeId, sessionId: session.session.id } });
  const wire = await provider(t, f.owner.userId);
  async function triage(enabled?: boolean) {
    const request = new Request(`${origin}/api/cases/${f.caseId}/publication-triage`, enabled === undefined
      ? { headers: { cookie } }
      : { method: 'PATCH', headers: { cookie, origin, 'content-type': 'application/json' },
        body: JSON.stringify({ enabled }) });
    const handler = enabled === undefined ? GET : PATCH;
    const result = await withPostgres(pool, () => handler(request, { params: Promise.resolve({ caseId: f.caseId }) }));
    assert.equal(result.status, 200, await result.clone().text());
    return await result.json() as Awaited<ReturnType<typeof getPublicationTriage>>;
  }
  assert.deepEqual(await triage(true), { enabled: true, items: [] });
  const historical = f.publication('Publicação da primeira coleta.');
  const searched = f.publication('Publicação de busca avulsa.');
  await f.collect([historical]);
  await f.collect([searched], 'search');
  assert.equal(await processNextPublicationTriage(), undefined);
  const act = f.publication();
  assert.equal((await f.collect([historical, act]))?.alerts, 1);
  assert.equal((await dueProcessors(db, Date.now(), false)).judicial, true, 'o cron hospedado acorda se só a triagem está pendente');
  assert.equal((await processNextPublicationTriage())?.status, 'completed');
  const [item, duplicate] = (await triage()).items;
  assert.ok(item);
  assert.equal(duplicate, undefined);
  assert.deepEqual([item.status, item.preparedText, item.sourceExcerpt], ['prepared', preparedText, original]);
  assert.equal(new Date(item.createdAt).toISOString(), item.createdAt);
  assert.match(wire[0], /falta localizar o arquivo/);
  const receipt = await db.prepare("SELECT charged_usd_micro,conversation_id FROM ai_usage WHERE office_id=? AND task='summary.publication_triage'")
    .get<{ charged_usd_micro: number; conversation_id: string | null }>(f.owner.officeId);
  assert.ok((receipt?.charged_usd_micro ?? 0) > 0);
  assert.equal(receipt?.conversation_id, null);
  assert.equal((await f.collect([act]))?.alerts, 0);
  assert.equal(await processNextPublicationTriage(), undefined);
  assert.equal(wire.length, 1);
  await assert.rejects(getPublicationTriage({ ...f.owner, officeId: randomUUID() }, f.caseId), { code: 'NOT_FOUND' });
  await assert.rejects(getPublicationTriage({ officeId: f.owner.officeId, userId: randomUUID() }, f.caseId), { code: 'NOT_FOUND' });
  const notices = await db.prepare('SELECT count(*) AS n FROM notification_event WHERE office_id=?').get<{ n: number }>(f.owner.officeId);
  assert.equal(notices?.n, 1, 'nenhum aviso foi criado pela triagem');
  const tasks = await db.prepare('SELECT count(*) AS n FROM agenda_activity WHERE office_id=?').get<{ n: number }>(f.owner.officeId);
  assert.equal(tasks?.n, 0);
  const chats = await db.prepare('SELECT count(*) AS n FROM ai_conversation WHERE office_id=?').get<{ n: number }>(f.owner.officeId);
  assert.equal(chats?.n, 0);
});

test('a errata substitui a entrega anterior e sobe dúvida material sem perder a minuta parcial', async t => {
  const f = await fixture();
  const wire = await provider(t, f.owner.userId, n => n === 1 ? response : {
    ...response, summary: 'A ordem antes dirigida à autora passou à ré.', sourceExcerpt: correction,
    materialDoubt: 'Falta a certidão de ciência da parte ré.', deadlineCheck: true,
  });
  await f.enable();
  await f.collect([]);
  await f.collect([f.publication()]);
  await processNextPublicationTriage();
  const [before] = (await f.get()).items;
  assert.ok(before);
  await f.collect([f.publication(correction, 'Errata')]);
  assert.deepEqual((await f.get()).items, []);
  await processNextPublicationTriage();
  const items = (await f.get()).items;
  assert.equal(items.length, 1);
  assert.notEqual(items[0].publicationId, before.publicationId);
  assert.equal(items[0].status, 'needs_review');
  assert.equal(items[0].sourceExcerpt, correction);
  assert.equal(items[0].preparedText, preparedText);
  assert.match(items[0].recommendation, /certidão de ciência.*Nenhum prazo definitivo foi lançado/);
  assert.match(wire[1], /Intime-se a parte autora/);
});

test('fonte sem permissão mantém aviso; depois do opt-in, revogação antes do despacho bloqueia a IA', async t => {
  const f = await fixture({ ai: false });
  const wire = await provider(t, f.owner.userId);
  assert.deepEqual(await f.enable(), { enabled: true, items: [] });
  await f.collect([]);
  assert.equal((await f.collect([f.publication()]))?.alerts, 1);
  assert.equal(await processNextPublicationTriage(), undefined);
  await db.prepare("UPDATE judicial_source_installation SET permission_ai='permitido' WHERE id=?").run(installationId);
  await f.enable();
  await f.collect([f.publication()]);
  await db.prepare("UPDATE judicial_source_installation SET permission_ai='proibido' WHERE id=?").run(installationId);
  assert.equal((await processNextPublicationTriage())?.status, 'discarded');
  assert.deepEqual(await f.get(), { enabled: true, items: [] });
  assert.equal(wire.length, 0);
});

for (const revoke of ['pause', 'membership', 'link', 'notice', 'sig', 'module'] as const) {
  test(`${revoke}: uma resposta em voo não produz entrega depois da perda de autoridade`, async t => {
    const f = await fixture();
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    await provider(t, f.owner.userId, async n => {
      if (n === 2) {
        entered.resolve();
        await release.promise;
      }
      return response;
    });
    await f.enable();
    await f.collect([]);
    await f.collect([f.publication()]);
    assert.equal((await processNextPublicationTriage())?.status, 'completed');
    const [before] = (await f.get()).items;
    await f.collect([f.publication()]);
    const running = processNextPublicationTriage();
    try {
      await Promise.race([entered.promise, running.then(() => assert.fail('a segunda chamada não chegou ao transporte'))]);
      if (revoke === 'pause') {
        assert.deepEqual(await setPublicationTriage(f.owner, f.caseId, false), { enabled: false, items: [before] });
        await f.enable();
      } else if (revoke === 'membership') {
        await db.prepare('DELETE FROM office_member WHERE office_id=? AND user_id=?').run(f.owner.officeId, f.owner.userId);
      } else if (revoke === 'notice') {
        await db.prepare("UPDATE legal_acceptance SET version='obsolete' WHERE user_id=? AND document='ai_notice'").run(f.owner.userId);
      } else if (revoke === 'sig') {
        await db.prepare('UPDATE vault_case SET lume_enabled=FALSE WHERE id=?').run(f.caseId);
        await db.prepare('UPDATE vault_case SET lume_enabled=TRUE WHERE id=?').run(f.caseId);
      } else if (revoke === 'module') {
        await db.prepare("UPDATE office_module_access SET revoked_at=clock_timestamp() WHERE office_id=? AND module='publications'")
          .run(f.owner.officeId);
      } else {
        await unlinkCase(f.owner.officeId, f.link.id);
      }
    } finally { release.resolve(); }
    assert.equal((await running)?.status, 'discarded');
    if (revoke === 'membership') await assert.rejects(f.get(), { code: 'NOT_FOUND' });
    else assert.deepEqual((await f.get()).items, revoke === 'pause' ? [before] : []);
  });
}

test('aviso de IA corrente é separado do opt-in: faltante exige 428 e versão antiga bloqueia o despacho', async t => {
  const f = await fixture({ notice: false });
  const wire = await provider(t, f.owner.userId);
  await assert.rejects(f.enable(), { status: 428 });
  await recordAcceptance(db, f.owner.userId, 'ai_notice');
  await f.enable();
  await f.collect([]);
  await f.collect([f.publication()]);
  await db.prepare("UPDATE legal_acceptance SET version='obsolete' WHERE user_id=? AND document='ai_notice'").run(f.owner.userId);
  assert.equal((await processNextPublicationTriage())?.status, 'discarded');
  assert.equal(wire.length, 0);
  assert.deepEqual(await f.get(), { enabled: true, items: [] });
  assert.deepEqual(await setPublicationTriage(f.owner, f.caseId, false), { enabled: false, items: [] });
});

test('o teto diário é por escritório; publicação sem análise vira conferência privada', async t => {
  const f = await fixture();
  const wire = await provider(t, f.owner.userId);
  await f.enable();
  await f.collect([]);
  // Start one call from the limit and race two real workers for the remaining unit.
  await db.prepare(`INSERT INTO judicial_triage_budget(office_id,day,calls)
    VALUES(?,(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date,9)`).run(f.owner.officeId);
  await f.collect([f.publication(), f.publication()]);
  await Promise.all([processNextPublicationTriage(), processNextPublicationTriage()]);
  assert.equal(wire.length, 1);
  assert.deepEqual((await f.get()).items.map(item => item.status).sort(), ['needs_review', 'prepared']);
  assert.match((await f.get()).items.find(item => item.status === 'needs_review')!.summary, /limite diário/);
});

test('a resposta de um lease expirado não publica nem substitui a entrega da retomada', async t => {
  const f = await fixture();
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  await provider(t, f.owner.userId, async n => {
    if (n === 1) {
      entered.resolve();
      await release.promise;
      return { ...response, summary: 'Resposta obsoleta.' };
    }
    return { ...response, decision: 'no_action', summary: 'Publicação de ciência sem ordem para a parte.',
      recommendation: 'Nenhuma providência: o ato não pede manifestação.', preparedText: null };
  });
  await f.enable();
  await f.collect([]);
  await f.collect([f.publication()]);
  const old = processNextPublicationTriage();
  try {
    await Promise.race([entered.promise, old.then(() => assert.fail('a chamada não chegou ao transporte'))]);
    await db.prepare("UPDATE judicial_triage_job SET lease_until=clock_timestamp()-interval '1 second' WHERE office_id=? AND state='running'")
      .run(f.owner.officeId);
    assert.equal((await processNextPublicationTriage())?.status, 'completed');
  } finally { release.resolve(); }
  assert.equal((await old)?.status, 'discarded');
  const [item, extra] = (await f.get()).items;
  assert.equal(extra, undefined);
  assert.equal(item?.status, 'no_action');
  assert.equal(item?.preparedText, null);
  assert.match(item?.recommendation ?? '', /ato não pede manifestação/);
});

test('falha de provedor faz backoff e três tentativas no máximo, sem perda silenciosa', async t => {
  const f = await fixture();
  const wire = await provider(t, f.owner.userId, () => { throw new Error('Falha sintética de transporte.'); });
  await f.enable();
  await f.collect([]);
  await f.collect([f.publication()]);
  for (let n = 1; n <= 3; n++) {
    assert.equal((await processNextPublicationTriage())?.status, n < 3 ? 'retrying' : 'needs_review');
    assert.equal(wire.length, n);
    assert.equal(await processNextPublicationTriage(), undefined);
    if (n < 3) await db.prepare(`UPDATE judicial_triage_job SET available_at=clock_timestamp() WHERE office_id=? AND state='queued'`)
      .run(f.owner.officeId);
  }
  const [item] = (await f.get()).items;
  assert.equal(item?.status, 'needs_review');
  assert.match(item?.summary ?? '', /após as tentativas/);
});
