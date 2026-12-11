import { testDb } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { authStore } from '../src/lib/database';
import { createAuth } from '../src/lib/auth-core';
import { withClientRegistration } from '../src/lib/client-portal/registration';
import { acceptPortalInvitation } from '../src/lib/client-portal/invitations';
import * as portal from '../src/lib/client-portal/service';
import { clientWork } from '../src/lib/client-portal/work';
import * as agenda from '../src/lib/application/agenda-service';
import { findOfficeForUser } from '../src/lib/offices';
import { agentTools } from '../src/lib/agent-tools';
import * as quotes from '../src/lib/honorarios/quotes';
import * as negotiation from '../src/lib/honorarios/quote-negotiation';
import { PROPOSAL_ACCEPTANCE_TEXT } from '../src/lib/honorarios/negotiation';
import type { WorkspaceContext } from '../src/lib/application/context';
import type { AuditRequest } from '../src/lib/office-audit/request';
import { LEGAL_VERSION } from '../src/lib/legal-version';

/*
 * Fee proposals sent to the client's portal and negotiated there (lib/honorarios/quote-negotiation.ts):
 * the state machine on the server, what the portal receives and what it never does, the evidence of an
 * acceptance, isolation between clients and offices, and both sides acting at once.
 */
const origin = 'http://localhost:3000', password = 'Senha-segura-2026!';
const facts: AuditRequest = { ipAddress: '203.0.113.9', region: null, userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36', deviceId: null, requestId: null };
const SECRET_JUSTIFICATION = 'Abaixo da tabela por ser cliente antigo, nota interna';
const SECRET_PARTNER = 'Dra. Parceira Interna';
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

async function world() {
  const settings = { secret: randomBytes(48).toString('base64url'), baseURL: origin, idleSeconds: 3600, ipHeaders: ['x-forwarded-for'] };
  const store = await authStore();
  const realms = { office: { auth: createAuth(store, testDb, settings), base: '/api/auth' }, portal: { auth: createAuth(store, testDb, { ...settings, realm: 'portal' }), base: '/api/portal-auth' } };
  const randomIp = () => `10.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 200) + 1}`;
  async function signup(email: string, realm: keyof typeof realms = 'office') {
    const { auth, base } = realms[realm], ip = randomIp();
    const response = await auth.handler(new Request(`${origin}${base}/sign-up/email`, { method: 'POST', headers: { origin, 'x-forwarded-for': ip, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Pessoa de teste', email, password, officeName: 'Escritório de teste', acceptedLegalVersion: LEGAL_VERSION }) }));
    assert.equal(response.status, 200, await response.clone().text());
    const { user } = await response.json();
    const cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join(';');
    const current = await (await auth.handler(new Request(`${origin}${base}/get-session`, { headers: { cookie, 'x-forwarded-for': ip } }))).json();
    return { user, context: { userId: current.user.id as string, sessionId: current.session.id as string } };
  }
  async function office() {
    const attorney = await signup(`${randomUUID()}@office.test`);
    const found = await findOfficeForUser(testDb, attorney.user.id); assert.ok(found);
    return { attorney, context: { ...attorney.context, officeId: found.officeId } satisfies WorkspaceContext };
  }
  async function enroll(owner: Awaited<ReturnType<typeof office>>, name = 'Cliente Maria') {
    const email = `${randomUUID()}@client.test`;
    const { client: { id: clientId } } = await agenda.createClient(owner.context, { name, email, stage: 'active' });
    const invited = await portal.invitePortal(owner.context, { clientId, email, version: 0 });
    const token = invited.invitationPath.split('/').at(-1)!;
    const account = await withClientRegistration(token, () => signup(email, 'portal'));
    assert.ok(invited.access);
    return { clientId, email, accessId: invited.access.id, client: account.context, user: account.user };
  }
  return { office, enroll };
}

function terms(overrides: Record<string, unknown> = {}) {
  return {
    uf: 'PE' as const, referenceId: null, serviceOn: day(0), scope: 'Ação de cobrança contra a Construtora Alfa, do ajuizamento ao trânsito em julgado.',
    paymentTerms: 'Entrada na assinatura e o restante em três parcelas mensais.', justification: SECRET_JUSTIFICATION, clientNotes: 'Despesas de cartório por conta do cliente.',
    validUntil: day(15), allocations: [{ name: SECRET_PARTNER, percent: '30' }], calculation: null,
    components: [
      { kind: 'fixed' as const, label: 'Contratação', due: 'contract' as const, condition: '', amountCents: 500_000 },
      { kind: 'percentage' as const, label: 'Êxito', due: 'success' as const, condition: 'No recebimento do crédito pelo cliente.', baseCents: 10_000_000, percent: '20' },
    ],
    ...overrides,
  };
}
async function draft(context: WorkspaceContext, clientId: string, overrides: Record<string, unknown> = {}) {
  return quotes.saveFeeQuote(context, { expectedVersion: 0, title: 'Proposta de honorários, cobrança Alfa', clientId, caseId: null, terms: terms(overrides), idempotencyKey: randomUUID() });
}
async function revise(context: WorkspaceContext, quote: { id: string; latestVersion: number; clientId: string }, overrides: Record<string, unknown> = {}) {
  return quotes.saveFeeQuote(context, { id: quote.id, expectedVersion: quote.latestVersion, title: 'Proposta de honorários, cobrança Alfa', clientId: quote.clientId, caseId: null, terms: terms(overrides), idempotencyKey: randomUUID() });
}
const send = (context: WorkspaceContext, id: string, version: number, extra: Record<string, unknown> = {}) =>
  negotiation.sendFeeQuote(context, { id, version, idempotencyKey: randomUUID(), ...extra });
type Client = { client: { userId: string; sessionId: string }; accessId: string };
const view = (c: Client, quoteId: string) => negotiation.clientProposal(c.client, c.accessId, quoteId);
const answer = (c: Client, quoteId: string, extra: Record<string, unknown> = {}) =>
  negotiation.answerProposal(c.client, c.accessId, quoteId, { body: 'Podemos parcelar a entrada?', idempotencyKey: randomUUID(), ...extra }, facts);
async function accept(c: Client, quoteId: string, extra: Record<string, unknown> = {}) {
  const current = await view(c, quoteId);
  return negotiation.acceptProposal(c.client, c.accessId, quoteId, { version: current.version, contentSha256: current.contentSha256, fullName: 'Maria da Silva Souza', accept: true, idempotencyKey: randomUUID(), ...extra }, facts);
}
const count = async (sql: string, ...params: unknown[]) => (await testDb.prepare(sql).get<{ total: number }>(...params))!.total;

test('sending publishes a frozen copy to the client; the portal gets what the client reads and nothing of the office', async () => {
  const w = await world(), o = await w.office(), c = await w.enroll(o);
  const quote = await draft(o.context, c.clientId);
  // A draft is the office's own: the portal does not know it exists.
  assert.deepEqual((await clientWork(c.client, c.accessId)).proposals, []);
  await assert.rejects(view(c, quote.id), { code: 'NOT_FOUND' });
  const before = await negotiation.feeQuoteNegotiation(o.context, quote.id);
  assert.equal(before.state, 'draft'); assert.equal(before.portal.state, 'active');
  assert.deepEqual(before.actions, { send: true, reply: false, withdraw: false, edit: true });

  const key = randomUUID();
  const sent = await negotiation.sendFeeQuote(o.context, { id: quote.id, version: 1, message: 'Segue a proposta conversada.', idempotencyKey: key });
  assert.deepEqual(sent, { quoteId: quote.id, clientId: c.clientId, notify: true });
  // A retry of the same request answers without publishing twice or telling the client twice.
  assert.deepEqual(await negotiation.sendFeeQuote(o.context, { id: quote.id, version: 1, message: 'Segue a proposta conversada.', idempotencyKey: key }), { ...sent, notify: false });
  assert.equal(await count('SELECT count(*)::int AS total FROM fee_quote_publication WHERE office_id=? AND quote_id=?', o.context.officeId, quote.id), 1);

  const [summary] = (await clientWork(c.client, c.accessId)).proposals;
  assert.equal(summary.id, quote.id); assert.equal(summary.state, 'sent'); assert.equal(summary.totalCents, quote.pricing.totalCents); assert.equal(summary.validUntil, day(15));
  const seen = await view(c, quote.id);
  assert.equal(seen.state, 'sent'); assert.equal(seen.version, 1);
  assert.ok(seen.content);
  assert.equal(seen.content.totalCents, quote.pricing.totalCents);
  assert.equal(seen.content.notes, 'Despesas de cartório por conta do cliente.');
  assert.equal(seen.content.validUntil, day(15));
  assert.equal(seen.contentSha256, negotiation.proposalContentHash(seen.content));
  assert.deepEqual(seen.actions, { accept: true, answer: true, decline: true });
  assert.deepEqual(seen.events.map(event => [event.kind, event.author, event.body]), [['sent', 'office', 'Segue a proposta conversada.']]);
  // Never the office's internal fields, warnings, calculation memory, people or ids.
  const payload = JSON.stringify([seen, summary]);
  for (const secret of [SECRET_JUSTIFICATION, SECRET_PARTNER, ...quote.pricing.warnings, c.clientId, o.context.officeId, o.context.userId, 'allocations', 'justification', 'calculation', 'warnings', 'authorName'])
    assert.ok(!payload.includes(secret), `the portal received ${secret}`);
  // The client's PDF is the copy that was sent.
  const pdf = await negotiation.clientProposalPdf(c.client, c.accessId, quote.id);
  assert.equal(Buffer.from(pdf.bytes.subarray(0, 5)).toString(), '%PDF-'); assert.equal(pdf.mimeType, 'application/pdf');

  const row = await testDb.prepare('SELECT status,sent_version FROM fee_quote WHERE office_id=? AND id=?').get<{ status: string; sent_version: number }>(o.context.officeId, quote.id);
  assert.deepEqual({ ...row }, { status: 'sent', sent_version: 1 });
  assert.equal(await count("SELECT count(*)::int AS total FROM office_audit_event WHERE office_id=? AND action='portal.proposal_sent'", o.context.officeId), 1);
  // The office's list and the agent's read show where it stands; the agent has no tool to negotiate.
  assert.equal((await quotes.getFeeQuote(o.context, { id: quote.id })).state, 'sent');
  assert.deepEqual(Object.keys(agentTools(o.context)).filter(name => /quote_(send|reply|withdraw|negotiat)|proposal/.test(name)), []);
});

test('the turns: an answer makes it the office\'s, a reply or a new version the client\'s, and only the latest version is accepted, with its evidence', async () => {
  const w = await world(), o = await w.office(), c = await w.enroll(o);
  const v1 = await draft(o.context, c.clientId);
  await send(o.context, v1.id, 1);
  await answer(c, v1.id, { proposedTotalCents: 1_800_000, proposedPaymentTerms: 'Entrada em duas vezes.' });
  assert.equal((await view(c, v1.id)).state, 'negotiating');
  const office = await negotiation.feeQuoteNegotiation(o.context, v1.id);
  assert.equal(office.state, 'negotiating');
  assert.deepEqual(office.actions, { send: false, reply: true, withdraw: true, edit: true });
  const answered = office.events.at(-1)!;
  assert.equal(answered.kind, 'client_message'); assert.equal(answered.proposedTotalCents, 1_800_000); assert.equal(answered.proposedPaymentTerms, 'Entrada em duas vezes.');
  const notice = await testDb.prepare("SELECT data_json FROM notification_event WHERE office_id=? AND event_type='portal.proposal.answered'").get<{ data_json: string }>(o.context.officeId);
  assert.ok(notice); assert.equal(JSON.parse(notice.data_json).quoteId, v1.id);
  assert.ok(!notice.data_json.includes('parcelar'), 'the notice never carries the message');

  await negotiation.replyFeeQuote(o.context, { id: v1.id, body: 'Podemos, em duas vezes.', idempotencyKey: randomUUID() });
  assert.equal((await view(c, v1.id)).state, 'sent');
  await answer(c, v1.id);
  // Editing creates a new version; the client still has the first until the office sends it.
  const v2 = await revise(o.context, v1, { paymentTerms: 'Entrada em duas vezes e o restante em três parcelas mensais.' });
  assert.equal(v2.latestVersion, 2); assert.equal((await view(c, v1.id)).version, 1);
  assert.equal((await view(c, v1.id)).content?.paymentTerms, 'Entrada na assinatura e o restante em três parcelas mensais.');
  await send(o.context, v1.id, 2);
  const current = await view(c, v1.id);
  assert.equal(current.state, 'sent'); assert.equal(current.version, 2);

  // An older version, or a copy other than the one on screen, is refused.
  await assert.rejects(accept(c, v1.id, { version: 1 }), { code: 'CONFLICT', message: /versão mais nova/ });
  await assert.rejects(accept(c, v1.id, { contentSha256: 'f'.repeat(64) }), { code: 'CONFLICT', message: /mudou/ });
  await assert.rejects(accept(c, v1.id, { fullName: 'Maria' }), /nome completo/);
  await assert.rejects(accept(c, v1.id, { accept: false }), /concorda/);
  const key = randomUUID();
  const receipt = await accept(c, v1.id, { idempotencyKey: key });
  assert.equal(receipt.version, 2); assert.equal(receipt.contentSha256, current.contentSha256); assert.equal(receipt.signerName, 'Maria da Silva Souza');
  assert.deepEqual(await accept(c, v1.id, { idempotencyKey: key }), receipt, 'a retry returns the same record');
  await assert.rejects(accept(c, v1.id), { code: 'CONFLICT', message: /já aceitou/ });

  const evidence = await testDb.prepare(`SELECT version,client_id,access_id,user_id,signer_name,signer_email,acceptance_text,content_sha256,signer_ip,signer_user_agent
    FROM fee_quote_acceptance WHERE office_id=? AND quote_id=?`).get<Record<string, unknown>>(o.context.officeId, v1.id);
  assert.deepEqual({ ...evidence }, { version: 2, client_id: c.clientId, access_id: c.accessId, user_id: c.client.userId, signer_name: 'Maria da Silva Souza', signer_email: c.email,
    acceptance_text: PROPOSAL_ACCEPTANCE_TEXT, content_sha256: current.contentSha256, signer_ip: facts.ipAddress, signer_user_agent: facts.userAgent });
  const published = await testDb.prepare('SELECT content_sha256 FROM fee_quote_publication WHERE office_id=? AND quote_id=? AND version=2').get<{ content_sha256: string }>(o.context.officeId, v1.id);
  assert.equal(published?.content_sha256, current.contentSha256);
  assert.deepEqual((await negotiation.feeQuoteNegotiation(o.context, v1.id)).events.map(event => event.kind), ['sent', 'client_message', 'office_message', 'client_message', 'sent', 'accepted']);
  assert.equal(await count("SELECT count(*)::int AS total FROM notification_event WHERE office_id=? AND event_type='portal.proposal.accepted'", o.context.officeId), 1);
  assert.equal(await count("SELECT count(*)::int AS total FROM office_audit_event WHERE office_id=? AND action='portal.proposal_accepted' AND actor_kind='client'", o.context.officeId), 1);

  // Accepted is locked: no edit, no new version, no withdrawal, no reply.
  const accepted = await negotiation.feeQuoteNegotiation(o.context, v1.id);
  assert.deepEqual(accepted.actions, { send: false, reply: false, withdraw: false, edit: false });
  await assert.rejects(revise(o.context, v2), { code: 'CONFLICT', message: /aceitou/ });
  await assert.rejects(negotiation.replyFeeQuote(o.context, { id: v1.id, body: 'Mais uma coisa', idempotencyKey: randomUUID() }), { code: 'CONFLICT' });
  await assert.rejects(negotiation.withdrawFeeQuote(o.context, { id: v1.id, idempotencyKey: randomUUID() }), { code: 'CONFLICT' });
  await assert.rejects(answer(c, v1.id), { code: 'CONFLICT' });
  // Acceptance alone creates no installment; billing then uses the accepted version.
  assert.equal(await count('SELECT count(*)::int AS total FROM honorario_agreement WHERE office_id=?', o.context.officeId), 0);
  await assert.rejects(quotes.billFeeQuote(o.context, { id: v1.id, version: 1, component: 0, firstDueOn: day(30), count: 2, evidence: 'Aceite no portal.', idempotencyKey: randomUUID() }), { code: 'CONFLICT' });
  await quotes.billFeeQuote(o.context, { id: v1.id, version: 2, component: 0, firstDueOn: day(30), count: 2, evidence: 'Aceite no portal.', idempotencyKey: randomUUID() });
  assert.equal(await count('SELECT count(*)::int AS total FROM honorario_agreement WHERE office_id=?', o.context.officeId), 1);

  // The history only grows.
  await assert.rejects(testDb.prepare('UPDATE fee_quote_acceptance SET signer_name=? WHERE office_id=? AND quote_id=?').run('Outra Pessoa', o.context.officeId, v1.id));
  await assert.rejects(testDb.prepare('DELETE FROM fee_quote_event WHERE office_id=? AND quote_id=?').run(o.context.officeId, v1.id));
  await assert.rejects(testDb.prepare('UPDATE fee_quote_publication SET valid_until=NULL WHERE office_id=? AND quote_id=?').run(o.context.officeId, v1.id));
});

test('refused transitions: a declined or withdrawn proposal ends, an expired one is not accepted until a new version', async () => {
  const w = await world(), o = await w.office(), c = await w.enroll(o);
  // A version whose validity already passed is not sent.
  const late = await draft(o.context, c.clientId, { validUntil: day(-1) });
  await assert.rejects(send(o.context, late.id, 1), { code: 'INVALID', message: /validade/ });
  // Only the latest saved version is sent.
  const revised = await revise(o.context, late, { validUntil: day(10) });
  await assert.rejects(send(o.context, late.id, 1), { code: 'CONFLICT', message: /versão atual/ });
  await send(o.context, late.id, revised.latestVersion);
  await assert.rejects(send(o.context, late.id, revised.latestVersion), { code: 'CONFLICT', message: /já tem esta versão/ });

  // Declined.
  await negotiation.declineProposal(c.client, c.accessId, late.id, { reason: 'Vou procurar outro escritório.', idempotencyKey: randomUUID() }, facts);
  assert.equal((await view(c, late.id)).state, 'declined');
  await assert.rejects(accept(c, late.id), { code: 'CONFLICT', message: /recusou/ });
  await assert.rejects(answer(c, late.id), { code: 'CONFLICT' });
  const after = await revise(o.context, revised, { validUntil: day(20) });
  await assert.rejects(send(o.context, late.id, after.latestVersion), { code: 'CONFLICT', message: /recusou/ });
  assert.equal(await count("SELECT count(*)::int AS total FROM notification_event WHERE office_id=? AND event_type='portal.proposal.declined'", o.context.officeId), 1);

  // Withdrawn: the client keeps the conversation, not the content or the PDF.
  const pulled = await draft(o.context, c.clientId);
  await send(o.context, pulled.id, 1);
  await negotiation.withdrawFeeQuote(o.context, { id: pulled.id, idempotencyKey: randomUUID() });
  const gone = await view(c, pulled.id);
  assert.equal(gone.state, 'withdrawn'); assert.equal(gone.content, null); assert.equal(gone.pdfUrl, null); assert.equal(gone.contentSha256, null);
  assert.deepEqual(gone.actions, { accept: false, answer: false, decline: false });
  await assert.rejects(negotiation.clientProposalPdf(c.client, c.accessId, pulled.id), { code: 'NOT_FOUND' });
  await assert.rejects(negotiation.acceptProposal(c.client, c.accessId, pulled.id, { version: 1, contentSha256: 'a'.repeat(64), fullName: 'Maria da Silva Souza', accept: true, idempotencyKey: randomUUID() }, facts), { code: 'CONFLICT', message: /retirou/ });
  // Nothing to withdraw or reply on a draft.
  const fresh = await draft(o.context, c.clientId);
  await assert.rejects(negotiation.withdrawFeeQuote(o.context, { id: fresh.id, idempotencyKey: randomUUID() }), { code: 'CONFLICT' });
  await assert.rejects(negotiation.replyFeeQuote(o.context, { id: fresh.id, body: 'Olá', idempotencyKey: randomUUID() }), { code: 'CONFLICT' });

  // Expired: the sent version's validity passed (the publication is append-only, so the test moves the date with its trigger off).
  const lapsing = await draft(o.context, c.clientId, { validUntil: day(5) });
  await send(o.context, lapsing.id, 1);
  await testDb.prepare('ALTER TABLE fee_quote_publication DISABLE TRIGGER fee_quote_publication_append_only').run();
  await testDb.prepare('UPDATE fee_quote_publication SET valid_until=? WHERE office_id=? AND quote_id=?').run(day(-2), o.context.officeId, lapsing.id);
  await testDb.prepare('ALTER TABLE fee_quote_publication ENABLE TRIGGER fee_quote_publication_append_only').run();
  const expired = await view(c, lapsing.id);
  assert.equal(expired.state, 'expired');
  assert.deepEqual(expired.actions, { accept: false, answer: true, decline: true });
  await assert.rejects(accept(c, lapsing.id), { code: 'CONFLICT', message: /valia até/ });
  assert.equal((await clientWork(c.client, c.accessId)).proposals.find(row => row.id === lapsing.id)?.state, 'expired');
  assert.equal((await quotes.getFeeQuote(o.context, { id: lapsing.id })).state, 'expired');
  await answer(c, lapsing.id, { body: 'Pode renovar?' });
  const renewed = await revise(o.context, lapsing, { validUntil: day(30) });
  await send(o.context, lapsing.id, renewed.latestVersion);
  assert.equal((await view(c, lapsing.id)).state, 'sent');
  assert.equal((await accept(c, lapsing.id)).version, 2);
});

test('another client of the office, a revoked access and a client of another office get not found, on read and on every action', async () => {
  const w = await world(), a = await w.office(), b = await w.office();
  const owner = await w.enroll(a, 'Cliente Um'), sibling = await w.enroll(a, 'Cliente Dois'), stranger = await w.enroll(b, 'Cliente Três');
  const quote = await draft(a.context, owner.clientId);
  await send(a.context, quote.id, 1);
  const key = () => randomUUID();
  for (const other of [sibling, stranger]) {
    assert.deepEqual((await clientWork(other.client, other.accessId)).proposals, []);
    for (const accessId of [other.accessId, owner.accessId]) {
      const as = { client: other.client, accessId };
      await assert.rejects(view(as, quote.id), { code: 'NOT_FOUND' });
      await assert.rejects(negotiation.clientProposalPdf(other.client, accessId, quote.id), { code: 'NOT_FOUND' });
      await assert.rejects(negotiation.answerProposal(other.client, accessId, quote.id, { body: 'Oi', idempotencyKey: key() }, facts), { code: 'NOT_FOUND' });
      await assert.rejects(negotiation.acceptProposal(other.client, accessId, quote.id, { version: 1, contentSha256: 'a'.repeat(64), fullName: 'Pessoa Estranha', accept: true, idempotencyKey: key() }, facts), { code: 'NOT_FOUND' });
      await assert.rejects(negotiation.declineProposal(other.client, accessId, quote.id, { idempotencyKey: key() }, facts), { code: 'NOT_FOUND' });
    }
  }
  // An id that is not a proposal's, or not a UUID, is not found either.
  await assert.rejects(view(owner, randomUUID()), { code: 'NOT_FOUND' });
  await assert.rejects(view(owner, "x' OR 1=1"), { code: 'NOT_FOUND' });

  // The office of another client reaches nothing of this proposal.
  await assert.rejects(negotiation.feeQuoteNegotiation(b.context, quote.id), { code: 'NOT_FOUND' });
  await assert.rejects(send(b.context, quote.id, 1), { code: 'NOT_FOUND' });
  await assert.rejects(negotiation.replyFeeQuote(b.context, { id: quote.id, body: 'Oi', idempotencyKey: key() }), { code: 'NOT_FOUND' });
  await assert.rejects(negotiation.withdrawFeeQuote(b.context, { id: quote.id, idempotencyKey: key() }), { code: 'NOT_FOUND' });

  // The same person, client of a second office: revoking the first access leaves the session, and that access finds nothing.
  const { client: { id: secondClient } } = await agenda.createClient(b.context, { name: 'Cliente Um em B', email: owner.email, stage: 'active' });
  const second = await portal.invitePortal(b.context, { clientId: secondClient, email: owner.email, version: 0 });
  await acceptPortalInvitation(testDb, second.invitationPath.split('/').at(-1)!, owner.user, { id: owner.client.sessionId });
  await portal.revokePortal(a.context, { clientId: owner.clientId, version: (await portal.managePortal(a.context, owner.clientId)).access!.version });
  await assert.rejects(view(owner, quote.id), { code: 'NOT_FOUND' });
  await assert.rejects(accept(owner, quote.id), { code: 'NOT_FOUND' });
  await assert.rejects(negotiation.answerProposal(owner.client, owner.accessId, quote.id, { body: 'Oi', idempotencyKey: key() }, facts), { code: 'NOT_FOUND' });
  await assert.rejects(negotiation.clientProposalPdf(owner.client, owner.accessId, quote.id), { code: 'NOT_FOUND' });
  assert.deepEqual((await clientWork(owner.client, second.access!.id)).proposals, [], 'the other office\'s portal never shows it');
  // With the access off, the office cannot reply or send; it is told where access is granted.
  await assert.rejects(negotiation.replyFeeQuote(a.context, { id: quote.id, body: 'Oi', idempotencyKey: key() }), { code: 'CONFLICT', message: /desativado/ });
  const revoked = await negotiation.feeQuoteNegotiation(a.context, quote.id);
  assert.equal(revoked.portal.state, 'revoked'); assert.match(revoked.portal.href, new RegExp(`/app/office/clients/${owner.clientId}\\?portal=acesso$`));
  assert.equal(await count('SELECT count(*)::int AS total FROM fee_quote_event WHERE office_id=? AND quote_id=?', a.context.officeId, quote.id), 1, 'nothing was written by the refused actions');
});

test('office-side scoping: the agent, a case guest and a client without portal access', async () => {
  const w = await world(), o = await w.office(), c = await w.enroll(o);
  const quote = await draft(o.context, c.clientId);
  const agent = { ...o.context, invocation: 'agent' as const };
  await assert.rejects(negotiation.feeQuoteNegotiation(agent, quote.id), { code: 'FORBIDDEN' });
  await assert.rejects(send(agent, quote.id, 1), { code: 'FORBIDDEN' });
  await assert.rejects(negotiation.replyFeeQuote(agent, { id: quote.id, body: 'Oi', idempotencyKey: randomUUID() }), { code: 'FORBIDDEN' });
  await assert.rejects(negotiation.withdrawFeeQuote(agent, { id: quote.id, idempotencyKey: randomUUID() }), { code: 'FORBIDDEN' });
  const guest = { ...o.context, caseScope: { caseId: randomUUID(), homeOfficeId: o.context.officeId } };
  await assert.rejects(negotiation.feeQuoteNegotiation(guest, quote.id), { code: 'FORBIDDEN' });
  await assert.rejects(send(guest, quote.id, 1), { code: 'FORBIDDEN' });

  // No portal access: the office is told, and nothing is granted or published.
  const { client: { id: offline } } = await agenda.createClient(o.context, { name: 'Cliente sem portal', email: `${randomUUID()}@client.test`, stage: 'active' });
  const unsent = await draft(o.context, offline);
  assert.equal((await negotiation.feeQuoteNegotiation(o.context, unsent.id)).portal.state, 'none');
  await assert.rejects(send(o.context, unsent.id, 1), { code: 'CONFLICT', message: /ainda não tem acesso ao portal/ });
  assert.equal(await count('SELECT count(*)::int AS total FROM client_portal_access WHERE office_id=? AND client_id=?', o.context.officeId, offline), 0);
  assert.equal(await count('SELECT count(*)::int AS total FROM fee_quote_publication WHERE office_id=? AND quote_id=?', o.context.officeId, unsent.id), 0);

  // Once sent, the proposal stays with its client.
  await send(o.context, quote.id, 1);
  await assert.rejects(quotes.saveFeeQuote(o.context, { id: quote.id, expectedVersion: 1, title: quote.title, clientId: offline, caseId: null, terms: terms(), idempotencyKey: randomUUID() }), { code: 'CONFLICT', message: /outro cliente/ });
});

test('both sides at once: an acceptance and a new version, or two acceptances, leave one consistent outcome', async () => {
  const w = await world(), o = await w.office(), c = await w.enroll(o);
  const quote = await draft(o.context, c.clientId);
  await send(o.context, quote.id, 1);
  const shown = await view(c, quote.id);
  const v2 = await revise(o.context, quote);
  const [accepted, resent] = await Promise.allSettled([
    negotiation.acceptProposal(c.client, c.accessId, quote.id, { version: 1, contentSha256: shown.contentSha256, fullName: 'Maria da Silva Souza', accept: true, idempotencyKey: randomUUID() }, facts),
    send(o.context, quote.id, v2.latestVersion),
  ]);
  assert.equal([accepted, resent].filter(result => result.status === 'fulfilled').length, 1, 'exactly one of them wins');
  const row = await testDb.prepare('SELECT status,sent_version FROM fee_quote WHERE office_id=? AND id=?').get<{ status: string; sent_version: number }>(o.context.officeId, quote.id);
  const acceptances = await count('SELECT count(*)::int AS total FROM fee_quote_acceptance WHERE office_id=? AND quote_id=?', o.context.officeId, quote.id);
  if (accepted.status === 'fulfilled') {
    assert.deepEqual({ ...row }, { status: 'accepted', sent_version: 1 }); assert.equal(acceptances, 1);
    assert.equal(resent.status === 'rejected' && (resent.reason as { code?: string }).code, 'CONFLICT');
  } else {
    assert.deepEqual({ ...row }, { status: 'sent', sent_version: 2 }); assert.equal(acceptances, 0);
    assert.equal((accepted.reason as { code?: string }).code, 'CONFLICT');
  }

  // Two tabs accept the same version: one record.
  const other = await draft(o.context, c.clientId);
  await send(o.context, other.id, 1);
  const copy = await view(c, other.id);
  const both = await Promise.allSettled([1, 2].map(() => negotiation.acceptProposal(c.client, c.accessId, other.id,
    { version: 1, contentSha256: copy.contentSha256, fullName: 'Maria da Silva Souza', accept: true, idempotencyKey: randomUUID() }, facts)));
  assert.equal(both.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(await count('SELECT count(*)::int AS total FROM fee_quote_acceptance WHERE office_id=? AND quote_id=?', o.context.officeId, other.id), 1);
  assert.equal(await count("SELECT count(*)::int AS total FROM fee_quote_event WHERE office_id=? AND quote_id=? AND kind='accepted'", o.context.officeId, other.id), 1);

  // An answer and a withdrawal at once: the order decides, and the state matches the last step.
  const third = await draft(o.context, c.clientId);
  await send(o.context, third.id, 1);
  await Promise.allSettled([answer(c, third.id), negotiation.withdrawFeeQuote(o.context, { id: third.id, idempotencyKey: randomUUID() })]);
  const events = await testDb.prepare('SELECT kind FROM fee_quote_event WHERE office_id=? AND quote_id=? ORDER BY sequence').all<{ kind: string }>(o.context.officeId, third.id);
  const status = (await testDb.prepare('SELECT status FROM fee_quote WHERE office_id=? AND id=?').get<{ status: string }>(o.context.officeId, third.id))!.status;
  assert.equal(status, 'withdrawn', 'the withdrawal always lands: after an answer it is still allowed');
  assert.equal(events.at(-1)!.kind, 'withdrawn', 'an answer after the withdrawal is refused');
  assert.ok(events.filter(event => event.kind === 'client_message').length <= 1);
});
