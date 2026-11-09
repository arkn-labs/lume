import {
  contactPageDto, createShareOutput, documentPickPageDto, markReadOutput, messagePageDto, sendMessageOutput, startThreadOutput, threadPageDto,
  type ContactPage, type DocumentPick, type DocumentPickPage, type MessagePage, type PersonalThread, type StartThreadInput, type ThreadPage,
} from '@k5/contracts/messages/personal-chat';
import { Directory, File, Paths } from 'expo-file-system';
import type { MessageBody } from '@k5/contracts/messages/personal-chat';
import { ApiRequestError, apiJson } from './api';
import { downloadWithSession, openWithAnotherApp } from './case-files';
import { SERVER_URL } from './config';
import { newPortalKey } from './portal';

/** The web's pages: 30 conversations, 30 contacts, 30 Cofre documents and 50 messages at a time. */
const THREAD_PAGE = '30';
const CONTACT_PAGE = '30';
const DOCUMENT_PAGE = '30';
const MESSAGE_PAGE = '50';
/** The server caps a contact search at 160 characters. */
const CONTACT_QUERY_MAX = 160;

export type { ContactPage, DocumentPick, DocumentPickPage, MessagePage, ThreadPage };
export type Recipient = StartThreadInput['recipient'];

/**
 * A failed request, and whether it may have reached the server anyway (no answer, a timeout or a server error):
 * then the same request is sent again with the same key, so a message is never sent twice.
 */
export class MessageRequestError extends Error {
  constructor(message: string, readonly uncertain: boolean) { super(message); }
}

const UNCONFIRMED = 'Não foi possível confirmar a resposta. Confira a operação antes de continuar.';
const GENERIC = 'Não foi possível concluir. Tente novamente.';
const REQUEST_TIMEOUT = 408;
const SERVER_ERROR = 500;

type Schema<T> = { safeParse: (value: unknown) => { success: true; data: T } | { success: false } };

async function request<T>(path: string, schema: Schema<T>, init?: RequestInit): Promise<T> {
  let body: unknown;
  try {
    body = await apiJson<unknown>(`/api/messages/${path}`, init);
  } catch (cause) {
    if (!(cause instanceof ApiRequestError)) throw new MessageRequestError(GENERIC, true);
    throw new MessageRequestError(cause.message, cause.status === 0 || cause.status === REQUEST_TIMEOUT || cause.status >= SERVER_ERROR);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new MessageRequestError(UNCONFIRMED, true);
  return parsed.data;
}

const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });
const threadPath = (id: string) => `threads/${encodeURIComponent(id)}`;

export const messageError = (cause: unknown) => (cause instanceof Error ? cause.message : GENERIC);
/** A new idempotency key: the server takes a UUID, and Hermes has no crypto.randomUUID. */
export const newMessageKey = newPortalKey;

/** The person's conversations, the most recent first; `cursor` reads the next page. */
export function listThreads(cursor?: string | null, signal?: AbortSignal) {
  const params = new URLSearchParams({ limit: THREAD_PAGE });
  if (cursor) params.set('cursor', cursor);
  return request(`threads?${params}`, threadPageDto, { signal });
}

/** The newest messages, newest first as the server sends them; `before` reads the older ones. */
export function listMessages(threadId: string, before?: string | null, signal?: AbortSignal) {
  const params = new URLSearchParams({ limit: MESSAGE_PAGE });
  if (before) params.set('before', before);
  return request(`${threadPath(threadId)}/messages?${params}`, messagePageDto, { signal });
}

/** Sends a text; `clientMessageId` makes a repeated send of the same attempt land once. */
export const sendMessage = (threadId: string, clientMessageId: string, text: string) =>
  request(`${threadPath(threadId)}/messages`, sendMessageOutput, post({ clientMessageId, body: { kind: 'text', text } }));

/** Marks the conversation read up to this incoming message. */
export const markRead = (threadId: string, throughMessageId: string) =>
  request(`${threadPath(threadId)}/read`, markReadOutput, post({ throughMessageId }));

/** The office's people and the cases' participants the person can write to, by name or e-mail. */
export function listContacts(query: string, cursor?: string | null, signal?: AbortSignal) {
  const params = new URLSearchParams({ query: query.trim().slice(0, CONTACT_QUERY_MAX), limit: CONTACT_PAGE });
  if (cursor) params.set('cursor', cursor);
  return request(`contacts?${params}`, contactPageDto, { signal });
}

/** Opens (or finds) the conversation with a contact or an exact e-mail; `requestId` makes a retry land once. */
export const startThread = async (requestId: string, recipient: Recipient): Promise<PersonalThread> =>
  (await request('threads', startThreadOutput, post({ requestId, recipient }))).thread;

/** The server caps a Cofre search at 180 characters. */
const DOCUMENT_QUERY_MAX = 180;

/** The Cofre documents the person can share, by name, as the web's "Compartilhar do Cofre" lists them. */
export function listDocumentPicks(query: string, cursor?: string | null, signal?: AbortSignal) {
  const params = new URLSearchParams({ query: query.trim().slice(0, DOCUMENT_QUERY_MAX), limit: DOCUMENT_PAGE });
  if (cursor) params.set('cursor', cursor);
  return request(`picks/documents?${params}`, documentPickPageDto, { signal });
}

/** What a share sends: the version, and the keys that make a repeated send land once. */
export type ShareAttempt = { documentId: string; version: number; clientMessageId: string; idempotencyKey: string };

/** Shares one version of a Cofre document in the conversation. */
export const shareDocument = (threadId: string, attempt: ShareAttempt) =>
  request(`${threadPath(threadId)}/shares`, createShareOutput, post({ kind: 'document', ...attempt }));

/** Takes back the access to a document the person shared. */
export async function revokeShare(shareId: string) {
  try {
    await apiJson<null>(`/api/messages/document-shares/${encodeURIComponent(shareId)}`, { method: 'DELETE' });
  } catch (cause) {
    throw new MessageRequestError(cause instanceof ApiRequestError ? cause.message : GENERIC, false);
  }
}

type SharedDocument = Extract<MessageBody, { kind: 'document_share' }>;

/** Downloads the shared version with the session, in a cache folder of its own, and hands it to the phone to open. */
export async function openSharedDocument(body: SharedDocument) {
  const folder = new Directory(Paths.cache, `mensagem-${body.shareId}-v${body.version}`);
  folder.create({ idempotent: true, intermediates: true });
  const local = await downloadWithSession(`${SERVER_URL}${body.contentUrl}`, new File(folder, body.name.replace(/[\\/:*?"<>|]/g, '_')));
  await openWithAnotherApp(local, body.mimeType);
}

/** Puts the incoming conversations together without repeats, the most recently changed first, as the web. */
export function mergeThreads(current: PersonalThread[], incoming: PersonalThread[]) {
  return [...new Map([...current, ...incoming].map(thread => [thread.id, thread])).values()]
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || b.id.localeCompare(a.id));
}

/** The person on the other side: their name in the app, the address for an e-mail conversation. */
export const peerName = (thread: PersonalThread) => (thread.channel === 'in_app' ? thread.peer.name : thread.peer.email);
