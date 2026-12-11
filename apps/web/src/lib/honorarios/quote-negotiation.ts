import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { aclTransaction } from '@/lib/acl-transaction';
import { database, type Transaction } from '@/lib/database';
import type { WorkspaceContext } from '@/lib/application/context';
import { CapabilityError } from '@/lib/capabilities/errors';
import { requireClientPortalAccess, requirePortalStaff, type ClientContext, type PortalAccess } from '@/lib/client-portal/service';
import { notifyOffice } from '@/lib/client-portal/office-events';
import { recordAudit } from '@/lib/office-audit/record';
import { clean, type AuditRequest } from '@/lib/office-audit/request';
import { clientHref } from '@/lib/office-routes';
import { feeQuoteDto } from './pricing';
import { feeQuoteContent, feeQuoteFileName, proposalContentDto, type ProposalContent } from './quote-document';
import { proposalPdf } from './quote-pdf';
import { authorizeFeeQuotes, todayInSaoPaulo } from './quotes';
import { PROPOSAL_ACCEPTANCE_TEXT, nextStatus, officeActions, quoteState, stableJson, type QuoteAction, type QuotePosition, type QuoteStatus } from './negotiation';
import * as contract from './negotiation-contracts';

/*
 * A fee proposal between the office and its client (negotiation.ts holds the rules). The office
 * reaches only its own proposals (office and person of the session); the client reaches a proposal
 * only through a version published to the client of their portal access, so a proposal id from the
 * browser is just a name to look up among those. Every change takes the proposal's row lock first,
 * so both sides acting at once, or two tabs, apply one after the other against the same state.
 * These operations are the person's own: they are not given to the agent.
 */

const missing = () => new CapabilityError('NOT_FOUND', 'Proposta não encontrada.');
const refused = (outcome: { code: 'CONFLICT' | 'INVALID'; message: string }) => new CapabilityError(outcome.code, outcome.message);
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
/** The hash of what the client reads, independent of how the database orders a JSON object's keys. */
export const proposalContentHash = (content: ProposalContent) => sha256(stableJson(proposalContentDto.parse(content)));
const CLIENT_HOURLY_LIMIT = 30;
const versionSnapshot = z.object({ title: z.string(), clientId: z.string(), caseId: z.string().nullable(), pricing: feeQuoteDto.shape.pricing });

function humanOnly(context: WorkspaceContext) {
  if (context.invocation) throw new CapabilityError('FORBIDDEN', 'Enviar e negociar propostas com o cliente é feito pela tela.');
}

type QuoteRow = { id: string; client_id: string; case_id: string | null; title: string; version: number; status: QuoteStatus; sent_version: number | null; sent_at: string | null; sent_valid_until: string | null };
const position = (row: QuoteRow): QuotePosition => ({ status: row.status, sentVersion: row.sent_version, sentValidUntil: row.sent_valid_until, latestVersion: row.version });
const quoteColumns = `q.id,q.client_id,q.case_id,q.title,q.version,q.status,q.sent_version,q.sent_at,p.valid_until AS sent_valid_until`;
const sentPublication = 'LEFT JOIN fee_quote_publication p ON p.office_id=q.office_id AND p.quote_id=q.id AND p.version=q.sent_version';

/** One of the session's own proposals, locked for a change. */
async function lockOwnQuote(tx: Transaction, context: WorkspaceContext, quoteId: string) {
  const row = await tx.prepare(`SELECT ${quoteColumns} FROM fee_quote q ${sentPublication} WHERE q.office_id=? AND q.created_by=? AND q.id=? FOR UPDATE OF q`)
    .get<QuoteRow>(context.officeId, context.userId, quoteId);
  if (!row) throw missing();
  return row;
}

async function nextSequence(tx: Transaction, officeId: string, quoteId: string) {
  const row = await tx.prepare('SELECT COALESCE(MAX(sequence),0)+1 AS next FROM fee_quote_event WHERE office_id=? AND quote_id=?').get<{ next: number }>(officeId, quoteId);
  return Number(row?.next ?? 1);
}

/** A retried request (same person and key) answers with what is there now instead of acting twice. */
async function replayed(tx: Transaction, officeId: string, quoteId: string, userId: string, key: string, kind: string, body: string | null = null) {
  const row = await tx.prepare('SELECT kind,body FROM fee_quote_event WHERE office_id=? AND quote_id=? AND author_user_id=? AND idempotency_key=?')
    .get<{ kind: string; body: string | null }>(officeId, quoteId, userId, key);
  if (!row) return false;
  if (row.kind !== kind || (body !== null && row.body !== body)) throw new CapabilityError('CONFLICT', 'Esta tentativa já foi usada para outra ação.');
  return true;
}

type EventInput = { officeId: string; quoteId: string; clientId: string; kind: (typeof contract.negotiationEventKinds)[number]; version: number; author: 'office' | 'client';
  userId: string; accessId?: string | null; body?: string | null; proposedTotalCents?: number | null; proposedPaymentTerms?: string | null; key: string };
async function appendEvent(tx: Transaction, event: EventInput) {
  await tx.prepare(`INSERT INTO fee_quote_event(id,office_id,quote_id,client_id,sequence,kind,version,author_kind,author_user_id,access_id,body,proposed_total_cents,proposed_payment_terms,idempotency_key)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(randomUUID(), event.officeId, event.quoteId, event.clientId, await nextSequence(tx, event.officeId, event.quoteId), event.kind, event.version,
    event.author, event.userId, event.accessId ?? null, event.body ?? null, event.proposedTotalCents ?? null, event.proposedPaymentTerms ?? null, event.key);
}

async function setStatus(tx: Transaction, officeId: string, quoteId: string, status: QuoteStatus, sentVersion?: number) {
  if (sentVersion !== undefined) await tx.prepare('UPDATE fee_quote SET status=?,sent_version=?,sent_at=clock_timestamp(),status_changed_at=clock_timestamp() WHERE office_id=? AND id=?').run(status, sentVersion, officeId, quoteId);
  else await tx.prepare('UPDATE fee_quote SET status=?,status_changed_at=clock_timestamp() WHERE office_id=? AND id=?').run(status, officeId, quoteId);
}

function apply(row: QuoteRow, action: QuoteAction, target?: { version?: number; validUntil?: string | null }) {
  const outcome = nextStatus(position(row), action, todayInSaoPaulo(), target);
  if (!outcome.ok) throw refused(outcome);
  return outcome.status;
}

/** The client's portal access as the office sees it: whether a proposal can reach them. */
async function portalAccess(db: Pick<Transaction, 'prepare'>, officeId: string, clientId: string) {
  const row = await db.prepare(`SELECT id,CASE WHEN revoked_at IS NOT NULL THEN 'revoked' WHEN accepted_at IS NOT NULL THEN 'active'
    WHEN expires_at<=clock_timestamp() THEN 'expired' ELSE 'invited' END AS state FROM client_portal_access WHERE office_id=? AND client_id=?`)
    .get<{ id: string; state: 'revoked' | 'active' | 'expired' | 'invited' }>(officeId, clientId);
  return row ?? { id: null, state: 'none' as const };
}

// ---------------------------------------------------------------- Office

/** The negotiation of one of the session's proposals: where it stands, every step, the acceptance and what can be done now. */
export async function feeQuoteNegotiation(context: WorkspaceContext, quoteId: string) {
  humanOnly(context);
  await authorizeFeeQuotes(context);
  if (!z.string().uuid().safeParse(quoteId).success) throw missing();
  const row = await database.prepare(`SELECT ${quoteColumns},c.name AS client_name,v.snapshot AS latest_snapshot FROM fee_quote q ${sentPublication}
    JOIN crm_client c ON c.office_id=q.office_id AND c.id=q.client_id
    JOIN fee_quote_version v ON v.office_id=q.office_id AND v.quote_id=q.id AND v.version=q.version
    WHERE q.office_id=? AND q.created_by=? AND q.id=?`).get<QuoteRow & { client_name: string; latest_snapshot: unknown }>(context.officeId, context.userId, quoteId);
  if (!row) throw missing();
  const events = await database.prepare(`SELECT e.id,e.kind,e.version,e.author_kind AS author,e.body,e.proposed_total_cents AS "proposedTotalCents",
    e.proposed_payment_terms AS "proposedPaymentTerms",e.created_at AS at,u.name AS "authorName"
    FROM fee_quote_event e JOIN "user" u ON u.id=e.author_user_id WHERE e.office_id=? AND e.quote_id=? ORDER BY e.sequence`).all(context.officeId, quoteId);
  const acceptance = await database.prepare(`SELECT version,content_sha256 AS "contentSha256",accepted_at AS "acceptedAt",signer_name AS "signerName",signer_email AS "signerEmail",
    signer_ip AS "signerIp",signer_user_agent AS "signerUserAgent",acceptance_text AS "acceptanceText" FROM fee_quote_acceptance WHERE office_id=? AND quote_id=?`).get(context.officeId, quoteId);
  const access = await portalAccess(database, context.officeId, row.client_id);
  const today = todayInSaoPaulo();
  const latestValidUntil = versionSnapshot.parse(row.latest_snapshot).pricing.terms.validUntil ?? null;
  return contract.officeNegotiationDto.parse({
    quoteId, clientId: row.client_id, clientName: row.client_name, status: row.status, state: quoteState(row.status, row.sent_valid_until, today),
    latestVersion: row.version, latestValidUntil, sentVersion: row.sent_version, sentAt: row.sent_at, sentValidUntil: row.sent_valid_until,
    portal: { state: access.state, href: `${clientHref(row.client_id)}?portal=acesso` },
    events, acceptance: acceptance ?? null, actions: officeActions(position(row), today, latestValidUntil),
  });
}

/**
 * Publishes a saved version to the proposal's client: the client's copy is frozen with its hash, and
 * the client reads it in the portal. Needs the client's portal access (invited or active); it is never
 * granted here. `notify` says whether the client should get the portal's e-mail notice.
 */
export async function sendFeeQuote(context: WorkspaceContext, raw: unknown) {
  humanOnly(context);
  const input = contract.sendQuoteInput.parse(raw);
  await authorizeFeeQuotes(context);
  return aclTransaction(async tx => {
    await authorizeFeeQuotes(context, tx);
    const row = await lockOwnQuote(tx, context, input.id);
    if (await replayed(tx, context.officeId, row.id, context.userId, input.idempotencyKey, 'sent')) return { quoteId: row.id, clientId: row.client_id, notify: false };
    await requirePortalStaff(context, row.client_id, true, tx);
    const saved = await tx.prepare('SELECT snapshot,created_at AS "createdAt" FROM fee_quote_version WHERE office_id=? AND quote_id=? AND version=?')
      .get<{ snapshot: unknown; createdAt: string }>(context.officeId, row.id, input.version);
    if (!saved) throw missing();
    const snapshot = versionSnapshot.parse(saved.snapshot);
    const validUntil = snapshot.pricing.terms.validUntil ?? null;
    const status = apply(row, 'send', { version: input.version, validUntil });
    if (snapshot.clientId !== row.client_id) throw new CapabilityError('CONFLICT', 'A proposta mudou. Abra a versão atual antes de enviar.');
    const access = await tx.prepare(`SELECT id,accepted_at FROM client_portal_access WHERE office_id=? AND client_id=? AND revoked_at IS NULL
      AND (accepted_at IS NOT NULL OR expires_at>clock_timestamp()) FOR SHARE`).get<{ id: string; accepted_at: string | null }>(context.officeId, row.client_id);
    if (!access) throw new CapabilityError('CONFLICT', 'Este cliente ainda não tem acesso ao portal. Libere o acesso na página do cliente e envie de novo.');
    const names = await tx.prepare(`SELECT c.name AS client,k.name AS "caseName" FROM crm_client c
      LEFT JOIN vault_case k ON k.office_id=c.office_id AND k.id=? AND k.deleted_at IS NULL WHERE c.office_id=? AND c.id=?`)
      .get<{ client: string; caseName: string | null }>(snapshot.caseId, context.officeId, row.client_id);
    if (!names) throw missing();
    const content = feeQuoteContent({ title: snapshot.title, version: input.version, pricing: snapshot.pricing }, { client: names.client, caseName: names.caseName, issuedAt: saved.createdAt });
    await tx.prepare(`INSERT INTO fee_quote_publication(office_id,quote_id,version,client_id,access_id,content,content_sha256,valid_until,published_by)
      VALUES(?,?,?,?,?,?::jsonb,?,?,?)`).run(context.officeId, row.id, input.version, row.client_id, access.id, JSON.stringify(content), proposalContentHash(content), validUntil, context.userId);
    await setStatus(tx, context.officeId, row.id, status, input.version);
    await appendEvent(tx, { officeId: context.officeId, quoteId: row.id, clientId: row.client_id, kind: 'sent', version: input.version, author: 'office',
      userId: context.userId, body: input.message || null, key: input.idempotencyKey });
    await recordAudit(tx, { officeId: context.officeId, action: 'portal.proposal_sent', actorKind: 'owner', actorUserId: context.userId, sessionId: context.sessionId,
      resource: { kind: 'client', id: row.client_id, label: snapshot.title, caseId: snapshot.caseId } });
    return { quoteId: row.id, clientId: row.client_id, notify: true };
  });
}

/** The office's answer to the client, on the version the client has. It hands the turn back to the client. */
export async function replyFeeQuote(context: WorkspaceContext, raw: unknown) {
  humanOnly(context);
  const input = contract.replyQuoteInput.parse(raw);
  await authorizeFeeQuotes(context);
  return aclTransaction(async tx => {
    await authorizeFeeQuotes(context, tx);
    const row = await lockOwnQuote(tx, context, input.id);
    if (await replayed(tx, context.officeId, row.id, context.userId, input.idempotencyKey, 'office_message', input.body)) return { quoteId: row.id, clientId: row.client_id, notify: false };
    await requirePortalStaff(context, row.client_id, true, tx);
    const status = apply(row, 'office_message');
    if (!await tx.prepare('SELECT 1 FROM client_portal_access WHERE office_id=? AND client_id=? AND revoked_at IS NULL FOR SHARE').get(context.officeId, row.client_id))
      throw new CapabilityError('CONFLICT', 'O acesso do cliente ao portal está desativado. Reative o acesso para responder.');
    await appendEvent(tx, { officeId: context.officeId, quoteId: row.id, clientId: row.client_id, kind: 'office_message', version: row.sent_version!, author: 'office',
      userId: context.userId, body: input.body, key: input.idempotencyKey });
    await setStatus(tx, context.officeId, row.id, status);
    await recordAudit(tx, { officeId: context.officeId, action: 'portal.proposal_replied', actorKind: 'owner', actorUserId: context.userId, sessionId: context.sessionId,
      resource: { kind: 'client', id: row.client_id, label: row.title, caseId: row.case_id } });
    return { quoteId: row.id, clientId: row.client_id, notify: true };
  });
}

/** The office takes the proposal back: the client keeps the history but no longer reads, downloads or accepts it. */
export async function withdrawFeeQuote(context: WorkspaceContext, raw: unknown) {
  humanOnly(context);
  const input = contract.withdrawQuoteInput.parse(raw);
  await authorizeFeeQuotes(context);
  return aclTransaction(async tx => {
    await authorizeFeeQuotes(context, tx);
    const row = await lockOwnQuote(tx, context, input.id);
    if (await replayed(tx, context.officeId, row.id, context.userId, input.idempotencyKey, 'withdrawn')) return { quoteId: row.id, clientId: row.client_id, notify: false };
    const status = apply(row, 'withdraw');
    await appendEvent(tx, { officeId: context.officeId, quoteId: row.id, clientId: row.client_id, kind: 'withdrawn', version: row.sent_version!, author: 'office',
      userId: context.userId, key: input.idempotencyKey });
    await setStatus(tx, context.officeId, row.id, status);
    await recordAudit(tx, { officeId: context.officeId, action: 'portal.proposal_withdrawn', actorKind: 'owner', actorUserId: context.userId, sessionId: context.sessionId,
      resource: { kind: 'client', id: row.client_id, label: row.title, caseId: row.case_id } });
    return { quoteId: row.id, clientId: row.client_id, notify: false };
  });
}

// ---------------------------------------------------------------- Portal

type PublishedRow = QuoteRow & { content: unknown; content_sha256: string; published_at: string };

/** A proposal published to the client of `access`, by the id the browser named; anything else is not found. */
async function publishedQuote(db: Pick<Transaction, 'prepare'>, access: PortalAccess, quoteId: string, lock = false) {
  if (!z.string().uuid().safeParse(quoteId).success) throw missing();
  const row = await db.prepare(`SELECT ${quoteColumns},p.content,p.content_sha256,p.published_at FROM fee_quote q
    JOIN fee_quote_publication p ON p.office_id=q.office_id AND p.quote_id=q.id AND p.version=q.sent_version
    WHERE q.office_id=? AND q.client_id=? AND q.id=? AND p.client_id=? ${lock ? 'FOR UPDATE OF q' : ''}`)
    .get<PublishedRow>(access.office_id, access.client_id, quoteId, access.client_id);
  if (!row) throw missing();
  return row;
}

/** The client's copy, checked against the hash it was sent with. */
function publishedContent(row: PublishedRow) {
  const content = proposalContentDto.parse(row.content);
  if (proposalContentHash(content) !== row.content_sha256) throw new CapabilityError('NOT_READY', 'Não foi possível conferir a proposta. Avise o escritório.');
  return content;
}

/** The proposals published to the client of an access, newest first, for the portal's lists. */
export async function clientProposals(access: PortalAccess, db: Pick<Transaction, 'prepare'> = database) {
  const rows = await db.prepare(`SELECT q.id,q.status,q.sent_version AS version,q.sent_at AS "sentAt",p.valid_until AS "validUntil",p.content->>'title' AS title,
    (p.content->>'totalCents')::bigint AS "totalCents",
    COALESCE((SELECT MAX(e.created_at) FROM fee_quote_event e WHERE e.office_id=q.office_id AND e.quote_id=q.id),q.sent_at) AS "updatedAt"
    FROM fee_quote q JOIN fee_quote_publication p ON p.office_id=q.office_id AND p.quote_id=q.id AND p.version=q.sent_version
    WHERE q.office_id=? AND q.client_id=? AND p.client_id=? ORDER BY q.sent_at DESC,q.id LIMIT 100`)
    .all<{ id: string; status: QuoteStatus; validUntil: string | null } & Record<string, unknown>>(access.office_id, access.client_id, access.client_id);
  const today = todayInSaoPaulo();
  return contract.portalProposalSummaryDto.array().parse(rows.map(row => ({ ...row, state: quoteState(row.status, row.validUntil, today) })));
}

/** One proposal as the client reads it: the copy they have, the steps of the negotiation and what they can do now. */
export async function clientProposal(context: ClientContext, accessId: string, quoteId: string) {
  const access = await requireClientPortalAccess(context, accessId);
  const row = await publishedQuote(database, access, quoteId);
  const withdrawn = row.status === 'withdrawn';
  const content = withdrawn ? null : publishedContent(row);
  const events = await database.prepare(`SELECT kind,version,author_kind AS author,body,proposed_total_cents AS "proposedTotalCents",
    proposed_payment_terms AS "proposedPaymentTerms",created_at AS at FROM fee_quote_event WHERE office_id=? AND quote_id=? AND client_id=? ORDER BY sequence`)
    .all(access.office_id, row.id, access.client_id);
  const acceptance = await database.prepare('SELECT version,accepted_at AS "acceptedAt",signer_name AS "signerName" FROM fee_quote_acceptance WHERE office_id=? AND quote_id=? AND client_id=?')
    .get(access.office_id, row.id, access.client_id);
  await requireClientPortalAccess(context, accessId);
  const today = todayInSaoPaulo();
  const can = (action: QuoteAction) => nextStatus(position(row), action, today, { version: row.sent_version ?? undefined }).ok;
  return contract.portalProposalDto.parse({
    id: row.id, state: quoteState(row.status, row.sent_valid_until, today), version: row.sent_version, sentAt: row.sent_at, validUntil: row.sent_valid_until,
    content, contentSha256: withdrawn ? null : row.content_sha256,
    pdfUrl: withdrawn ? null : `/api/client-portal/${encodeURIComponent(accessId)}/proposals/${encodeURIComponent(row.id)}/pdf`,
    events, acceptance: acceptance ?? null,
    actions: { accept: can('accept'), answer: can('client_message'), decline: can('decline') },
    acceptanceText: PROPOSAL_ACCEPTANCE_TEXT,
  });
}

/** The PDF of the client's copy, in the office's brand. A withdrawn proposal no longer downloads. */
export async function clientProposalPdf(context: ClientContext, accessId: string, quoteId: string) {
  const access = await requireClientPortalAccess(context, accessId);
  const row = await publishedQuote(database, access, quoteId);
  if (row.status === 'withdrawn') throw missing();
  const content = publishedContent(row);
  const bytes = await proposalPdf(access.office_id, content);
  // The access is read again after the slow part, as the portal's downloads do.
  const current = await publishedQuote(database, await requireClientPortalAccess(context, accessId), quoteId);
  if (current.status === 'withdrawn' || current.sent_version !== row.sent_version) throw new CapabilityError('CONFLICT', 'A proposta mudou. Atualize a página.');
  return { bytes, name: feeQuoteFileName({ title: content.title }), mimeType: 'application/pdf' };
}

/** Every change the client makes: the access and the proposal are locked, and the turn's rules applied. */
async function clientChange<T>(context: ClientContext, accessId: string, quoteId: string, key: string, kind: 'client_message' | 'accepted' | 'declined',
  body: string | null, act: (tx: Transaction, access: PortalAccess, row: PublishedRow) => Promise<T>, replay: (tx: Transaction, access: PortalAccess, row: PublishedRow) => Promise<T>) {
  await requireClientPortalAccess(context, accessId);
  return aclTransaction(async tx => {
    const access = await requireClientPortalAccess(context, accessId, tx, true);
    const row = await publishedQuote(tx, access, quoteId, true);
    if (await replayed(tx, access.office_id, row.id, context.userId, key, kind, body)) return replay(tx, access, row);
    return act(tx, access, row);
  });
}

/** The client's counterpoints: a message, and optionally another total or other payment conditions. It is the office's turn after it. */
export async function answerProposal(context: ClientContext, accessId: string, quoteId: string, raw: unknown, facts: AuditRequest) {
  const input = contract.answerProposalInput.parse(raw);
  const result = { answered: true as const };
  return clientChange(context, accessId, quoteId, input.idempotencyKey, 'client_message', input.body, async (tx, access, row) => {
    const recent = await tx.prepare(`SELECT count(*)::int AS total FROM fee_quote_event WHERE office_id=? AND client_id=? AND author_kind='client' AND created_at>clock_timestamp()-INTERVAL '1 hour'`)
      .get<{ total: number }>(access.office_id, access.client_id);
    if ((recent?.total ?? 0) >= CLIENT_HOURLY_LIMIT) throw new CapabilityError('RATE_LIMITED', 'Muitas respostas em pouco tempo. Aguarde alguns minutos.');
    const status = apply(row, 'client_message');
    await appendEvent(tx, { officeId: access.office_id, quoteId: row.id, clientId: access.client_id, kind: 'client_message', version: row.sent_version!, author: 'client',
      userId: context.userId, accessId: access.id, body: input.body, proposedTotalCents: input.proposedTotalCents ?? null, proposedPaymentTerms: input.proposedPaymentTerms ?? null, key: input.idempotencyKey });
    await setStatus(tx, access.office_id, row.id, status);
    await recordAudit(tx, { officeId: access.office_id, action: 'portal.proposal_answered', actorKind: 'client', actorUserId: context.userId, sessionId: context.sessionId,
      resource: { kind: 'client', id: access.client_id, label: row.title }, request: facts });
    // A burst of answers is one notice per proposal and ten minutes, as the portal's messages are.
    await notifyOffice(tx, { officeId: access.office_id, clientId: access.client_id, clientName: access.client_name, event: 'portal.proposal.answered', quoteId: row.id,
      dedupeKey: `portal:proposal:${row.id}:answer:${Math.floor(Date.now() / 600_000)}` });
    return result;
  }, async () => result);
}

/**
 * The client's acceptance of the version they have. The page sends the version and the hash it
 * showed; the record keeps who (the portal account of this access and the typed name), when (the
 * database's clock), which version and hash, and from where (the address the edge vouches for and the
 * browser), as the portal's simple acceptance of documents does. Nothing in it comes from the body
 * except the typed name. Accepting creates no installment and no charge.
 */
export async function acceptProposal(context: ClientContext, accessId: string, quoteId: string, raw: unknown, facts: AuditRequest) {
  const input = contract.acceptProposalInput.parse(raw);
  const record = async (tx: Transaction, access: PortalAccess, row: PublishedRow) => {
    const accepted = await tx.prepare('SELECT version,content_sha256,accepted_at,signer_name FROM fee_quote_acceptance WHERE office_id=? AND quote_id=? AND client_id=?')
      .get<{ version: number; content_sha256: string; accepted_at: string; signer_name: string }>(access.office_id, row.id, access.client_id);
    if (!accepted) throw missing();
    return { accepted: true as const, version: accepted.version, contentSha256: accepted.content_sha256, acceptedAt: accepted.accepted_at, signerName: accepted.signer_name };
  };
  return clientChange(context, accessId, quoteId, input.idempotencyKey, 'accepted', null, async (tx, access, row) => {
    const status = apply(row, 'accept', { version: input.version });
    publishedContent(row);
    if (input.contentSha256 !== row.content_sha256) throw new CapabilityError('CONFLICT', 'A proposta mudou depois que você abriu. Atualize a página e leia a versão atual.');
    await tx.prepare(`INSERT INTO fee_quote_acceptance(office_id,quote_id,version,client_id,access_id,user_id,signer_name,signer_email,acceptance_text,content_sha256,signer_ip,signer_user_agent)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(access.office_id, row.id, row.sent_version, access.client_id, access.id, context.userId, input.fullName, access.email,
      PROPOSAL_ACCEPTANCE_TEXT, row.content_sha256, clean(facts.ipAddress, 64), clean(facts.userAgent, 300));
    await appendEvent(tx, { officeId: access.office_id, quoteId: row.id, clientId: access.client_id, kind: 'accepted', version: row.sent_version!, author: 'client',
      userId: context.userId, accessId: access.id, key: input.idempotencyKey });
    await setStatus(tx, access.office_id, row.id, status);
    await recordAudit(tx, { officeId: access.office_id, action: 'portal.proposal_accepted', actorKind: 'client', actorUserId: context.userId, sessionId: context.sessionId,
      resource: { kind: 'client', id: access.client_id, label: row.title }, request: facts });
    await notifyOffice(tx, { officeId: access.office_id, clientId: access.client_id, clientName: access.client_name, event: 'portal.proposal.accepted', quoteId: row.id,
      dedupeKey: `portal:proposal:${row.id}:accepted` });
    return record(tx, access, row);
  }, record);
}

/** The client declines, with a reason if they give one. The negotiation ends. */
export async function declineProposal(context: ClientContext, accessId: string, quoteId: string, raw: unknown, facts: AuditRequest) {
  const input = contract.declineProposalInput.parse(raw);
  const result = { declined: true as const };
  return clientChange(context, accessId, quoteId, input.idempotencyKey, 'declined', null, async (tx, access, row) => {
    const status = apply(row, 'decline');
    await appendEvent(tx, { officeId: access.office_id, quoteId: row.id, clientId: access.client_id, kind: 'declined', version: row.sent_version!, author: 'client',
      userId: context.userId, accessId: access.id, body: input.reason || null, key: input.idempotencyKey });
    await setStatus(tx, access.office_id, row.id, status);
    await recordAudit(tx, { officeId: access.office_id, action: 'portal.proposal_declined', actorKind: 'client', actorUserId: context.userId, sessionId: context.sessionId,
      resource: { kind: 'client', id: access.client_id, label: row.title }, request: facts });
    await notifyOffice(tx, { officeId: access.office_id, clientId: access.client_id, clientName: access.client_name, event: 'portal.proposal.declined', quoteId: row.id,
      dedupeKey: `portal:proposal:${row.id}:declined` });
    return result;
  }, async () => result);
}

