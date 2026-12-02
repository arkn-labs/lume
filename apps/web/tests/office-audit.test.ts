import { testDb } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { auditActions, auditCatalog, auditLine } from '../src/lib/office-audit/catalog';
import { recordAudit } from '../src/lib/office-audit/record';
import { activitySummary, listActivity, parseActivityFilters, parseSourceDocuments } from '../src/lib/office-audit/query';
import { vaultSourceDocuments } from '../src/lib/knowledge/retrieval';
import { cleanAuditRetention } from '../src/lib/office-audit/retention';

const none = { ipAddress: null, region: null, userAgent: null, deviceId: null, requestId: null };

async function office(name: string) {
  const officeId = randomUUID(), userId = randomUUID();
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, `${name} Advocacia`);
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@example.test`, name);
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  return { officeId, userId };
}

test('every catalog action has a category, a retention class and a sentence', () => {
  for (const action of auditActions) {
    const entry = auditCatalog[action];
    assert.ok(entry.category && entry.retention && entry.sensitivity, action);
    assert.ok(auditLine(action, null, {}).length > 2, action);
    assert.ok(auditLine(action, 'Contrato.pdf', {}).length > 2, action);
    // Access events keep the IP 6 months; the classes follow the categories.
    if (entry.category === 'acesso') assert.equal(entry.retention, 'acesso', action);
    if (entry.category === 'conteudo') assert.equal(entry.retention, 'conteudo', action);
  }
  assert.equal(auditLine('vault.document_downloaded', 'Petição inicial.pdf'), 'baixou o documento “Petição inicial.pdf”');
  assert.equal(auditLine('auth.sign_in', null, { newDevice: true }), 'entrou de um novo dispositivo');
  assert.equal(auditLine('agent.action', 'Silva', { capability: 'k5_agenda_create_activity' }), 'criou uma tarefa ou reunião na Agenda (Silva)');
  assert.equal(auditLine('agent.action', null, { capability: 'k5_vault_something_new' }), 'alterou o Cofre');
});

test('the activity reads its own office, masks the address, filters and pages without skipping or repeating', async () => {
  const mine = await office('Duda'), other = await office('Outra');
  const at = '2026-10-21T15:00:00.000000Z';
  // Five events in the same instant, plus a module log row and another office's event.
  for (let index = 0; index < 5; index++) {
    await testDb.prepare(`INSERT INTO office_audit_event(id,office_id,occurred_at,actor_kind,actor_user_id,action,category,sensitivity,retention,
      resource_kind,resource_id,resource_label,ip_address,user_agent) VALUES(?,?,?,'owner',?,'vault.document_downloaded','conteudo','sensivel','conteudo','document',?,?,'189.40.12.7','Mozilla/5.0 (Windows NT 10.0) Chrome/130.0')`)
      .run(`e${index}-${randomUUID()}`, mine.officeId, at, mine.userId, `doc${index}`, `Documento ${index}`);
  }
  await recordAudit(testDb, { officeId: mine.officeId, action: 'agent.action', actorKind: 'agent', actorUserId: mine.userId, details: { capability: 'k5_gmail_send' }, request: none });
  await testDb.prepare(`INSERT INTO ads_connection_audit(id,office_id,actor_user_id,action,account_id) VALUES(?,?,?,?,?)`).run(randomUUID(), mine.officeId, mine.userId, 'connected', 'act_9');
  await recordAudit(testDb, { officeId: other.officeId, action: 'auth.sign_in', actorKind: 'owner', actorUserId: other.userId, request: none });

  const all = await listActivity(mine.officeId, { limit: 50 }, {}, testDb);
  assert.equal(all.entries.length, 7);
  assert.ok(all.entries.every(entry => entry.actorUserId !== other.userId));
  const download = all.entries.find(entry => entry.action === 'vault.document_downloaded')!;
  assert.equal(download.ip, '189.40.x.x');
  assert.equal(download.device, 'Chrome no Windows');
  assert.match(download.line, /^baixou o documento “Documento \d”$/);
  assert.equal(download.resource?.href, `/app/vault/files/${download.resource?.id}`);
  assert.equal(all.entries.find(entry => entry.action === 'agent.action')?.actor, 'Duda, pela Justisia,');
  assert.equal(all.entries.find(entry => entry.source === 'ads')?.category, 'integracoes');
  assert.equal((await listActivity(mine.officeId, { limit: 50 }, { fullIp: true }, testDb)).entries.find(entry => entry.action === 'vault.document_downloaded')?.ip, '189.40.12.7');

  const seen = new Set<string>();
  let cursor: string | null = null;
  do {
    const page = await listActivity(mine.officeId, { category: 'conteudo', cursor, limit: 2 }, {}, testDb);
    for (const entry of page.entries) { assert.ok(!seen.has(entry.id), 'repeated'); seen.add(entry.id); }
    cursor = page.next;
  } while (cursor);
  assert.equal(seen.size, 5);

  assert.deepEqual((await listActivity(mine.officeId, { actor: 'agent' }, {}, testDb)).entries.map(entry => entry.action), ['agent.action']);
  assert.equal((await listActivity(mine.officeId, { resource: { kind: 'document', id: 'doc3' } }, {}, testDb)).entries.length, 1);
  assert.deepEqual((await listActivity(other.officeId, {}, {}, testDb)).entries.map(entry => entry.action), ['auth.sign_in']);
  const summary = await activitySummary(mine.officeId, testDb);
  assert.equal(summary.agentActions, 1);
  assert.equal(summary.daily.length, 7);
  assert.equal(summary.daily.reduce((sum, day) => sum + day.count, 0) >= 1, true);

  const parsed = parseActivityFilters(new URLSearchParams('categoria=acesso&pessoa=x%27%3B--&dias=45&de=2026-13-99&recurso_tipo=document&recurso=d1'));
  assert.equal(parsed.category, 'acesso');
  assert.equal(parsed.actor, null);
  assert.equal(parsed.days, null);
  assert.deepEqual(parsed.resource, { kind: 'document', id: 'd1' });
});

test('a Lume search names the vault documents it used, and nothing else', async () => {
  assert.deepEqual(vaultSourceDocuments([
    { sourceType: 'vault', documentId: 'd1', documentName: 'Contrato.pdf' },
    { sourceType: 'vault', documentId: 'd1', documentName: 'Contrato.pdf' },
    { sourceType: 'vault', documentId: 'd2', documentName: 'Petição\ninicial.pdf' },
    { sourceType: 'research', documentId: 'r1', documentName: 'Acórdão' },
  ]), [{ id: 'd1', name: 'Contrato.pdf' }, { id: 'd2', name: 'Petição inicial.pdf' }]);
  assert.deepEqual(parseSourceDocuments('[{"id":"d1","name":"Contrato.pdf"},{"id":"x; DROP","name":"x"},{"id":"d2"}]'), [{ id: 'd1', name: 'Contrato.pdf' }]);
  assert.deepEqual(parseSourceDocuments('não é json'), []);

  const mine = await office('Gabi'), other = await office('Outra busca');
  await testDb.prepare(`INSERT INTO knowledge_retrieval_audit(id,office_id,user_id,query,strategy,source_count,source_documents)
    VALUES(?,?,?,'hashdabusca','hybrid',2,?::jsonb)`).run(randomUUID(), mine.officeId, mine.userId, JSON.stringify([{ id: 'doc-fonte-1', name: 'Contrato.pdf' }]));
  await testDb.prepare(`INSERT INTO knowledge_retrieval_audit(id,office_id,user_id,query,strategy,source_count,source_documents)
    VALUES(?,?,?,'hashdabusca','hybrid',1,?::jsonb)`).run(randomUUID(), other.officeId, other.userId, JSON.stringify([{ id: 'doc-alheio', name: 'Segredo.pdf' }]));
  const entries = (await listActivity(mine.officeId, { limit: 50 }, {}, testDb)).entries;
  const search = entries.find(entry => entry.source === 'knowledge')!;
  assert.match(search.line, /usou 2 fontes/);
  assert.deepEqual(search.sources, [{ id: 'doc-fonte-1', name: 'Contrato.pdf' }]);
  assert.ok(entries.every(entry => entry.sources.every(source => source.id !== 'doc-alheio')));
});

test('retention clears old addresses, then old events, by class', async () => {
  const mine = await office('Fábio');
  const insert = (action: string, category: string, retention: string, months: number) => testDb.prepare(`INSERT INTO office_audit_event(id,office_id,occurred_at,actor_kind,actor_user_id,action,category,sensitivity,retention,ip_address,user_agent)
    VALUES(?,?,now() - (?::integer * INTERVAL '1 month'),'owner',?,?,?,'normal',?,'189.40.12.7','Mozilla/5.0') RETURNING id`)
    .get<{ id: string }>(randomUUID(), mine.officeId, months, mine.userId, action, category, retention);
  const recentAccess = await insert('auth.sign_in', 'acesso', 'acesso', 2);
  const oldAccess = await insert('auth.sign_in', 'acesso', 'acesso', 7);
  const expiredAccess = await insert('auth.sign_in', 'acesso', 'acesso', 13);
  const oldContent = await insert('vault.document_downloaded', 'conteudo', 'conteudo', 13);
  const governance = await insert('vault.case_deleted', 'exclusao', 'governanca', 13);
  assert.ok(await cleanAuditRetention(testDb) >= 3);
  const rows = new Map((await testDb.prepare('SELECT id, ip_address, user_agent FROM office_audit_event WHERE office_id=?')
    .all<{ id: string; ip_address: string | null; user_agent: string | null }>(mine.officeId)).map(row => [row.id, row]));
  assert.equal(rows.get(recentAccess!.id)?.ip_address, '189.40.12.7');
  assert.equal(rows.get(oldAccess!.id)?.ip_address, null);
  assert.equal(rows.get(oldAccess!.id)?.user_agent, null);
  assert.ok(!rows.has(expiredAccess!.id));
  assert.ok(!rows.has(oldContent!.id));
  assert.ok(rows.has(governance!.id));
  // Outside the retention function the trail is append-only again.
  await assert.rejects(testDb.prepare('DELETE FROM office_audit_event WHERE id=?').run(governance!.id), /somente acréscimo/);
});
