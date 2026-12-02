import { testDb } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createTicket, listAuthorTickets, platformTicket, platformTickets, updateTicket } from '../src/lib/feedback-tickets';
import { processNextFeedbackClassification } from '../src/lib/feedback-triage';
import { saveConnection, connectionView } from '../src/lib/typesafe/config';
import { connectionSettings, type DecisionResponse } from '../src/lib/typesafe/contracts';
import type { DecisionRequest, DecisionTransport } from '../src/lib/typesafe/client';

async function member() {
  const officeId = randomUUID();
  const userId = randomUUID();
  if (!await testDb.prepare('SELECT 1 FROM office WHERE id=?').get(officeId)) await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório de teste');
  await testDb.prepare('INSERT INTO user(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@example.test`, 'Pessoa');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  return { officeId, userId };
}
async function admin() {
  const person = await member();
  await testDb.prepare('INSERT INTO platform_admin(user_id) VALUES(?)').run(person.userId);
  return person;
}

type Answers = { kind?: string; kindConfidence?: number; module?: string; severity?: number; value?: number; security?: number; personal?: number };
function reply(request: DecisionRequest, value: Answers): DecisionResponse {
  const choice = (name: string, picked: string, confidence = 0.95) => {
    const question = request.questions[name] as { criteria: Record<string, string> };
    return { type: 'choice' as const, choice: picked, confidence, probabilities: Object.fromEntries(Object.keys(question.criteria).map(key => [key, key === picked ? 1 : 0])) };
  };
  const severity = value.severity ?? 0;
  return { model: request.model, usage: { input_tokens: 50, output_tokens: 5 }, answers: {
    kind: choice('kind', value.kind ?? 'problem', value.kindConfidence),
    module: choice('module', value.module ?? 'cofre'),
    severity: { type: 'score', score: severity, confidence: 0.9, probabilities: { '0': Number(severity === 0), '1': Number(severity === 1), '2': Number(severity === 2), '3': Number(severity === 3) } },
    // Every question is answered, as Jev does; a neutral value keeps improvements at P2 unless a test says otherwise.
    value: { type: 'score', score: value.value ?? 1.5, confidence: 0.9, probabilities: { '0': 0, '1': 0.5, '2': 0.5, '3': 0 } },
    security: { type: 'noul', noul: value.security ?? 0.05 },
    personal_data: { type: 'noul', noul: value.personal ?? 0.05 },
  } };
}
const sender = (value: Answers): DecisionTransport => async (_key, request) => reply(request, value);
async function enableTypesafe(actor: string) {
  await saveConnection(actor, connectionSettings.parse({ apiKey: 'synthetic-key-not-secret', enabled: true, version: (await connectionView()).version }));
}
async function drain(send: DecisionTransport) { while (await processNextFeedbackClassification({ send })); }

test('feedback triage: disabled, classified, retried and never overriding an admin correction', async () => {
  const author = await member();
  const platform = await admin();
  // Without a platform connection the ticket still arrives, unclassified and marked for review.
  const off = await createTicket(author, { message: 'Não consigo instalar no iPhone.' }, null);
  await drain(sender({}));
  let view = (await platformTicket(platform.userId, off.id))!;
  assert.equal(view.classificationStatus, 'disabled'); assert.equal(view.needsReview, true); assert.equal(view.priority, 'p2');

  await enableTypesafe(platform.userId);
  const urgent = await createTicket(author, { message: 'Vi documentos de outro escritório na minha lista.', pagePath: '/app/vault' }, null);
  let seen: DecisionRequest | undefined;
  await drain(async (key, request) => { seen = request; return reply(request, { kind: 'problem', module: 'cofre', severity: 3, security: 0.92 }); });
  assert.deepEqual((seen!.state as { feedback: unknown }).feedback, { message: 'Vi documentos de outro escritório na minha lista.', page: '/app/vault' });
  view = (await platformTicket(platform.userId, urgent.id))!;
  assert.equal(view.classificationStatus, 'classified'); assert.equal(view.classifiedBy, 'model');
  assert.equal(view.kind, 'problem'); assert.equal(view.module, 'cofre'); assert.equal(view.priority, 'p0'); assert.equal(view.securityFlag, true);
  assert.equal(view.classification?.questionVersion, 'feedback-triage-pt-BR-v2');
  assert.ok(view.events.some(event => event.kind === 'classified'));

  // What the person chose reaches the model as labels, as a hint next to the text.
  const hinted = await createTicket(author, { message: 'O botão de anexar some no celular.', pagePath: '/app/agents', kind: 'problem', module: 'lume' }, null);
  await drain(async (key, request) => { seen = request; return reply(request, { kind: 'problem', module: 'lume', severity: 1 }); });
  assert.deepEqual((seen!.state as { feedback: unknown }).feedback, { message: 'O botão de anexar some no celular.', page: '/app/agents', reported_kind: 'Problema', reported_area: 'Justisia (agente)' });
  assert.equal((await platformTicket(platform.userId, hinted.id))!.priority, 'p2');

  // A provider failure is retried later instead of leaving the ticket unclassified.
  const flaky = await createTicket(author, { message: 'A pesquisa demora muito.' }, null);
  await drain(async () => { throw new Error('down'); });
  assert.equal((await platformTicket(platform.userId, flaky.id))!.classificationStatus, 'pending');
  await testDb.prepare('UPDATE feedback_ticket SET lease_until=0 WHERE id=?').run(flaky.id);
  await testDb.prepare('UPDATE typesafe_platform_connection SET circuit_until=0,failures=0 WHERE id=1').run();
  await drain(sender({ kind: 'problem', module: 'pesquisa', severity: 2 }));
  assert.equal((await platformTicket(platform.userId, flaky.id))!.priority, 'p1');

  // An admin correction made before the model answers is kept.
  const corrected = await createTicket(author, { message: 'Seria bom exportar a agenda.' }, null);
  const before = (await platformTicket(platform.userId, corrected.id))!;
  await updateTicket(platform.userId, corrected.id, { version: before.version, kind: 'suggestion', module: 'agenda', priority: 'p3' });
  await drain(sender({ kind: 'problem', module: 'cofre', severity: 3 }));
  view = (await platformTicket(platform.userId, corrected.id))!;
  assert.equal(view.kind, 'suggestion'); assert.equal(view.module, 'agenda'); assert.equal(view.priority, 'p3'); assert.equal(view.classifiedBy, 'admin');
  assert.equal(view.classification?.answers.kind?.choice, 'problem', 'the raw model answer stays for audit');
});

test('feedback admin: platform-only, versioned updates, history and a notification on resolution', async () => {
  const author = await member();
  const platform = await admin();
  const ticket = await createTicket(author, { message: 'O botão de salvar some no celular.' }, null);
  await assert.rejects(platformTickets(author.userId, {}), { status: 403 });
  await assert.rejects(updateTicket(author.userId, ticket.id, { version: 1, status: 'resolved' }), { status: 403 });

  const queue = await platformTickets(platform.userId, {});
  assert.ok(queue.tickets.some(item => item.id === ticket.id));
  let view = (await platformTicket(platform.userId, ticket.id))!;
  view = (await updateTicket(platform.userId, ticket.id, { version: view.version, status: 'in_progress', note: 'Reproduzido no Android.' }))!;
  await assert.rejects(updateTicket(platform.userId, ticket.id, { version: view.version - 1, status: 'dismissed' }), { status: 409 });
  view = (await updateTicket(platform.userId, ticket.id, { version: view.version, status: 'resolved', resolutionNote: 'Corrigido na versão de hoje.' }))!;
  assert.equal(view.status, 'resolved'); assert.ok(view.resolvedAt);
  assert.deepEqual(view.events.map(event => event.kind), ['created', 'status_changed', 'note', 'status_changed']);

  const events = await testDb.prepare("SELECT intended_recipients_json,data_json FROM notification_event WHERE event_type='system.feedback.resolved' AND source_id=?").all<{ intended_recipients_json: string; data_json: string }>(ticket.id);
  assert.equal(events.length, 1);
  assert.deepEqual(JSON.parse(events[0].intended_recipients_json), [author.userId]);
  const own = await listAuthorTickets(author);
  assert.equal(own[0].status, 'resolved'); assert.equal(own[0].resolutionNote, 'Corrigido na versão de hoje.');

  // Resolved tickets leave the default (open) queue but stay reachable by filter.
  assert.ok(!(await platformTickets(platform.userId, {})).tickets.some(item => item.id === ticket.id));
  assert.ok((await platformTickets(platform.userId, { status: 'resolved' })).tickets.some(item => item.id === ticket.id));
});
