import { testDb } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';

import { envelopeHref } from '../src/lib/office-routes';
import { eventCopy } from '../src/lib/notifications/policy';
import { resolveNotificationDestination } from '../src/lib/notifications/repository';
import { actOnPortalSignEnvelope } from '../src/lib/sign/portal';
import { recordSignerAction } from '../src/lib/sign/signing';
import { fieldOf, sentEnvelope, signAsExternal, signWorld, type Office } from './support/sign-envelope-fixture';

/*
 * The lawyer who sent an envelope hears of each signature and refusal in Notificações, from the
 * portal and from an e-mailed link alike. The last signature is one notice that says the PDF is
 * being sealed, and nothing else is written for that moment.
 */

type EventRow = { id: string; office_id: string; event_type: string; source_kind: string; source_id: string; intended_recipients_json: string; data_json: string };
const events = (envelopeId: string) => testDb.prepare(`SELECT id,office_id,event_type,source_kind,source_id,intended_recipients_json,data_json
  FROM notification_event WHERE source_id=? AND event_type LIKE 'sign.%' ORDER BY created_at,id`).all<EventRow>(envelopeId);
const data = (row: EventRow) => JSON.parse(row.data_json) as Record<string, unknown>;

let world: Awaited<ReturnType<typeof signWorld>>;
let office: Office;
test.before(async () => {
  world = await signWorld();
  office = await world.office();
});

test('each signature tells the sender, by portal or by link, with the count; the last one says the PDF is being sealed', async () => {
  const client = await world.enroll(office);
  const sent = await sentEnvelope(office, client.clientId, [
    { name: 'Ana Souza', order: 0 }, { name: 'Cliente Maria', order: 0, portalAccessId: client.accessId, email: client.email },
    { name: 'Bruno Lima', order: 1 },
  ], { portalAccessId: client.accessId });
  const [ana, portalSigner, bruno] = sent.plan.signers;
  const id = sent.key.envelopeId;

  await signAsExternal(sent.key, ana, fieldOf(sent.plan, ana.id), sent.sha256);
  await signAsExternal(sent.key, ana, fieldOf(sent.plan, ana.id), sent.sha256);
  let rows = await events(id);
  assert.equal(rows.length, 1, 'a repeated signature adds no notice');
  assert.deepEqual([rows[0].office_id, rows[0].event_type, rows[0].source_kind], [office.officeId, 'sign.envelope.signed', 'system']);
  assert.deepEqual(JSON.parse(rows[0].intended_recipients_json), [office.userId], 'the person who sent the envelope');
  assert.deepEqual(data(rows[0]), { envelopeId: id, clientId: client.clientId, title: 'Contrato de honorários', signerName: 'Ana Souza', signed: 1, total: 3 });
  assert.deepEqual(eventCopy('sign.envelope.signed', data(rows[0]), office.userId),
    { title: 'Nova assinatura', summary: 'Ana Souza assinou “Contrato de honorários”. 1 de 3 já assinaram.' });

  await actOnPortalSignEnvelope(client.client, client.accessId, id, { action: 'sign', consent: true, sourceSha256: sent.sha256,
    fields: [{ kind: 'text', fieldId: fieldOf(sent.plan, portalSigner.id).id, value: 'Cliente Maria' }] });
  rows = await events(id);
  assert.equal(rows.length, 2);
  assert.deepEqual([data(rows[1]).signerName, data(rows[1]).signed], ['Cliente Maria', 2], 'the portal signature counts the same way');
  const portalNotices = await testDb.prepare(`SELECT count(*)::int AS n FROM notification_event WHERE office_id=? AND event_type='portal.document.signed'`)
    .get<{ n: number }>(office.officeId);
  assert.equal(portalNotices!.n, 0, 'the envelope signature is not told twice');

  await signAsExternal(sent.key, bruno, fieldOf(sent.plan, bruno.id), sent.sha256);
  rows = await events(id);
  assert.equal(rows.length, 3, 'one notice for the last signature, none for "all signed"');
  assert.deepEqual(data(rows[2]), { envelopeId: id, clientId: client.clientId, title: 'Contrato de honorários', signerName: 'Bruno Lima', signed: 3, total: 3, last: true });
  assert.deepEqual(eventCopy('sign.envelope.signed', data(rows[2]), office.userId),
    { title: 'Todos assinaram', summary: 'Bruno Lima assinou “Contrato de honorários”, a última das 3 assinaturas. O PDF está sendo selado.' });

  // The notice opens the envelope, in the sender's office only.
  await testDb.prepare('INSERT INTO notification_recipient(event_id,office_id,user_id,created_at) VALUES(?,?,?,?)')
    .run(rows[2].id, office.officeId, office.userId, new Date().toISOString());
  assert.equal(await resolveNotificationDestination(office, rows[2].id, testDb), envelopeHref(client.clientId, id));
  const stranger = await world.office();
  assert.equal(await resolveNotificationDestination(stranger, rows[2].id, testDb), null);
});

test('a refusal tells the sender who refused and how many had signed', async () => {
  const clientId = await world.client(office);
  const sent = await sentEnvelope(office, clientId, [{ name: 'Ana Souza', order: 0 }, { name: 'Bruno Lima', order: 1 }]);
  const [ana, bruno] = sent.plan.signers;
  await signAsExternal(sent.key, ana, fieldOf(sent.plan, ana.id), sent.sha256);
  const decline = () => recordSignerAction(async () => ({ ...sent.key, signerId: bruno.id, method: 'email_code' as const }), { action: 'decline', reason: 'Não concordo.' });
  await decline();
  await decline();
  const rows = await events(sent.key.envelopeId);
  assert.deepEqual(rows.map(row => row.event_type), ['sign.envelope.signed', 'sign.envelope.declined'], 'one notice for the refusal');
  assert.deepEqual(data(rows[1]), { envelopeId: sent.key.envelopeId, clientId, title: 'Contrato de honorários', signerName: 'Bruno Lima', signed: 1, total: 2 });
  assert.deepEqual(eventCopy('sign.envelope.declined', data(rows[1]), office.userId),
    { title: 'Assinatura recusada', summary: 'Bruno Lima recusou assinar “Contrato de honorários”. O envelope foi encerrado com 1 de 2 assinaturas.' });
  assert.ok(!rows[1].data_json.includes('Não concordo'), 'the reason stays in the envelope, not in the notice');
});

test('a single signer is told without a count of one', () => {
  assert.deepEqual(eventCopy('sign.envelope.signed', { signerName: 'Ana', title: 'Procuração', signed: 1, total: 1, last: true }, 'user'),
    { title: 'Todos assinaram', summary: 'Ana assinou “Procuração”. O PDF está sendo selado.' });
});
