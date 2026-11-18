import { Linking } from 'react-native';
import type { Calendar, Draft, GoogleModule, GoogleOperationState, GoogleStatus, MailMessage, PersonalEvent, SharedEvent, ThreadSummary } from '@k5/contracts/google';
import type { VaultFile } from '@k5/contracts/vault-case';
import { ApiRequestError, apiJson } from './api';
import type { PickedFile } from './attachments';
import { postFile } from './case-files';
import { SERVER_URL } from './config';

export type { Calendar, Draft, GoogleModule, GoogleOperationState, GoogleStatus, MailMessage, PersonalEvent, SharedEvent, ThreadSummary } from '@k5/contracts/google';
export type MailThread = { id: string; subject: string; messages: MailMessage[] };
export type DraftSummary = { id: string; threadId: string | null; subject: string; to: string[]; snippet: string; updatedAt: string | null };

/** The server asks for the person's confirmation with 428 and names the proposal it registered. */
const APPROVAL_STATUS = 428;
const PROPOSAL = /Proposta registrada \[id: ([0-9a-f-]{36})\]/i;

/** The web's `/api/integrations/google/<operation>` routes (apps/web/src/lib/google/routes.ts), each a POST with the capability's input. */
export const googleCall = <T>(operation: string, input: object = {}) =>
  apiJson<T>(`/api/integrations/google/${operation}`, { method: 'POST', body: JSON.stringify(input) });

/** A write the office's rules hold for confirmation: the proposal to review, and the server's words before its id. */
export type PendingApproval = { id: string; message: string };

export function approvalOf(cause: unknown): PendingApproval | null {
  if (!(cause instanceof ApiRequestError) || cause.status !== APPROVAL_STATUS) return null;
  const id = PROPOSAL.exec(cause.message)?.[1];
  return id ? { id, message: cause.message.split(' Proposta registrada')[0] || 'Revise a ação.' } : null;
}

/** What the confirmation shows: the exact fields the server bound to the proposal. */
export async function approvalReview(approvalId: string) {
  const body = await apiJson<{ proposal?: { id?: string; status?: string }; review?: unknown }>(`/api/approvals/${encodeURIComponent(approvalId)}`);
  const review = body.review;
  if (body.proposal?.id !== approvalId || body.proposal.status !== 'pending') throw new Error('Não foi possível carregar a confirmação. Tente novamente.');
  if (!Array.isArray(review) || !review.length || !review.every(item => item && typeof item.label === 'string' && typeof item.value === 'string'))
    throw new Error('A proposta não contém uma revisão completa. Prepare a operação novamente.');
  return review as { label: string; value: string }[];
}

export async function approve(approvalId: string) {
  const body = await apiJson<{ proposal?: { id?: string; status?: string } }>(`/api/approvals/${encodeURIComponent(approvalId)}`, { method: 'POST', body: JSON.stringify({ action: 'approve' }) });
  if (body.proposal?.id !== approvalId || body.proposal.status !== 'approved') throw new Error('Não foi possível confirmar. Tente novamente.');
}

export const getStatus = () => googleCall<GoogleStatus>('status');

/** Whether a module can be used now: configured here, released to the office, on for it and authorized by the person. */
export const moduleReady = (status: GoogleStatus | null, module: GoogleModule) =>
  Boolean(status?.configured && status.modules.some(item => item.module === module && item.rolledOut && item.enabledByOffice && item.granted));

/** The web's GoogleConnectionNotice: why the module is not usable yet, or null when it is. */
export function connectionMessage(status: GoogleStatus, module: GoogleModule) {
  const feature = status.modules.find(item => item.module === module);
  if (!status.configured) return 'A integração Google ainda não foi configurada neste ambiente.';
  if (!feature?.rolledOut) return 'Este recurso ainda não foi liberado para o escritório.';
  if (!feature.enabledByOffice) return 'O administrador desativou este recurso para o escritório.';
  if (status.connection?.status === 'reauth_required') return 'Reconecte sua conta Google para continuar.';
  if (!feature.granted) return 'Conecte sua conta Google e autorize este recurso para continuar.';
  return null;
}

/** Connecting the account stays on the site: Google's answer comes back to the web. */
export const openIntegrations = () => Linking.openURL(`${SERVER_URL}/app/integrations`);

export const googleError = (cause: unknown, fallback: string) => (cause instanceof Error && cause.message ? cause.message : fallback);

/** A new idempotency key: the server takes 8 to 128 characters, and Hermes has no crypto.randomUUID. */
export const newGoogleKey = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`;

// ---------- Gmail ----------

/** The web's folders, in its order. */
export const folders = [
  { value: 'INBOX', label: 'Recebidos' }, { value: 'STARRED', label: 'Com estrela' }, { value: 'SENT', label: 'Enviados' },
  { value: 'DRAFT', label: 'Rascunhos' }, { value: 'ALL', label: 'Todos' },
] as const;
export type Folder = (typeof folders)[number]['value'];

/** Twenty a page, as the web's list. */
const MAIL_PAGE = 20;

export const listThreads = (label: Exclude<Folder, 'DRAFT'>, query: string, pageToken?: string) =>
  googleCall<{ threads: ThreadSummary[]; nextPageToken: string | null }>('threads', { label, query: query || undefined, pageToken, limit: MAIL_PAGE });

export const listDrafts = (pageToken?: string) => googleCall<{ drafts: DraftSummary[]; nextPageToken: string | null }>('drafts', { pageToken, limit: MAIL_PAGE });

/** The conversation's messages as text: the HTML reader of the web (mail-thread) needs a sandboxed frame the app does not have. */
export const getThread = async (threadId: string) => (await googleCall<{ thread: MailThread }>('thread', { threadId })).thread;

export const getDraft = async (draftId: string) => (await googleCall<{ draft: Draft }>('draft', { draftId })).draft;

/**
 * A file the message carries, as the web's editor: a Cofre document, a file sent from the phone (held by the server
 * under an upload id) or one already in the Gmail draft.
 */
export type MailAttachment =
  | { kind: 'vault'; documentId: string; name: string }
  | { kind: 'upload'; uploadId: string; name: string }
  | { kind: 'draft'; partId: string; name: string };

/**
 * What a message being written sends, as the web's editor: addresses split on commas or semicolons. `seedId` names
 * the quick reply of the Lume it started from, so the server holds it to the conversation it was prepared for.
 */
export type Composition = { composeId?: string; seedId?: string; draftId?: string; to: string; cc: string; bcc: string; subject: string; body: string; replyToMessageId: string | null; attachments: MailAttachment[] };

const addresses = (value: string) => value.split(/[;,]/).map(item => item.trim()).filter(Boolean);

const attachmentPayload = (item: MailAttachment) => (item.kind === 'vault' ? { kind: 'vault', documentId: item.documentId }
  : item.kind === 'upload' ? { kind: 'upload', uploadId: item.uploadId } : { kind: 'draft', partId: item.partId });

export const compositionPayload = (value: Composition, idempotencyKey: string) => ({
  composeId: value.composeId, seedId: value.seedId, draftId: value.draftId, to: addresses(value.to), cc: addresses(value.cc), bcc: addresses(value.bcc),
  subject: value.subject, body: value.body, replyToMessageId: value.replyToMessageId,
  attachments: value.attachments.map(attachmentPayload), idempotencyKey,
});

export const fromDraft = (draft: Draft): Composition => ({
  draftId: draft.id, composeId: draft.composeId, to: draft.to.join(', '), cc: draft.cc.join(', '), bcc: draft.bcc.join(', '),
  subject: draft.subject, body: draft.body, replyToMessageId: draft.replyToMessageId,
  attachments: draft.attachments.map(item => ({ kind: 'draft', partId: item.partId, name: item.filename })),
});

/** Sends a file picked on the phone to the server, which keeps it for the message, as the web's "Anexar arquivo". */
export async function uploadMailFile(file: PickedFile): Promise<MailAttachment> {
  const body = await postFile<{ uploadId?: string; name?: string }>('/api/integrations/google/uploads', file, {});
  if (!body?.uploadId) throw new ApiRequestError(0, 'Não foi possível anexar o arquivo.');
  return { kind: 'upload', uploadId: body.uploadId, name: body.name ?? file.name };
}

/** Fifty a page, as the web's Cofre pickers read them. */
const VAULT_PAGE = 50;

/** Every ready file of the case, page by page, as the web's "Anexar do Cofre" lists them. */
export async function listReadyCaseFiles(caseId: string) {
  const files = new Map<string, VaultFile>();
  for (let offset = 0; ; ) {
    const page = await apiJson<{ documents: VaultFile[]; total: number }>(
      `/api/vault/documents?scope=case&caseId=${encodeURIComponent(caseId)}&limit=${VAULT_PAGE}&offset=${offset}`);
    if (!page.documents.length) break;
    for (const file of page.documents) files.set(file.id, file);
    offset += page.documents.length;
    if (offset >= page.total) break;
  }
  return [...files.values()].filter(file => file.status === 'ready');
}

/** What k5_gmail_import_attachment answers: the copy the Cofre queued (the web's driveImportDto, the fields read here). */
export type AttachmentImport = { import: { id: string; fileName: string; caseId: string | null; status: 'queued' | 'running' | 'completed' | 'failed'; errorMessage: string | null } };

export type SendResult = { operation: GoogleOperationState };
export type DraftSaveResult = { draft: Draft | null; operation: GoogleOperationState };

/** "Nome <a@b.com>" as "a@b.com". */
export const addressOf = (value: string) => value.match(/<([^<>]+)>/)?.[1] ?? value.trim();
/** "Nome" <a@b.com> as Nome, for the list. */
export const senderName = (from: string) => from.replace(/<[^<>]*>/g, '').replace(/"/g, '').trim() || from;

/** Gmail's list date: the time for today's messages, the day otherwise. */
export function listDate(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');
}

export const fullDate = (value: string | null) => (value ? new Date(value).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

// ---------- Calendar ----------

/** The day from local midnight to the next, as the web asks for a day's events. */
function dayBounds(day: string) {
  const from = new Date(`${day}T00:00:00`);
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  return { from: from.toISOString(), to: to.toISOString() };
}

/** The web reads up to 500 events of the day. */
const EVENT_LIMIT = 500;

export const listCalendars = async () => (await googleCall<{ calendars: Calendar[] }>('calendars')).calendars;
export const selectCalendars = async (calendarIds: string[]) => (await googleCall<{ calendars: Calendar[] }>('calendars-select', { calendarIds })).calendars;
export const syncCalendars = () => googleCall<{ queued: number }>('calendar-sync');
export const listEvents = async (day: string) => (await googleCall<{ events: PersonalEvent[] }>('events', { ...dayBounds(day), limit: EVENT_LIMIT })).events;
export const listSharedEvents = async (day: string) => (await googleCall<{ events: SharedEvent[] }>('shared-events', { ...dayBounds(day), limit: EVENT_LIMIT })).events;

/** The web's line under the event: the days of an all-day event, the times otherwise. */
export const eventWhen = (event: Pick<PersonalEvent, 'allDay' | 'startDate' | 'endDate' | 'startsAt' | 'endsAt'>) => (event.allDay
  ? `${event.startDate} até ${event.endDate} (fim exclusivo)`
  : `${new Date(event.startsAt!).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} até ${new Date(event.endsAt!).toLocaleString('pt-BR', { timeStyle: 'short' })}`);

export const syncLabels: Record<PersonalEvent['syncState'], string> = {
  synced: 'Sincronizado', pending_push: 'Enviando ao Google', conflict: 'Conflito para revisar',
  remote_deleted: 'Removido no Google', permission_lost: 'Permissão removida', failed: 'Falha de sincronização',
};
