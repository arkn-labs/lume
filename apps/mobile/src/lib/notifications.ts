import type { NotificationView } from '@k5/contracts/notifications/contracts';
import { apiJson, ApiRequestError, sessionEnded, sessionHeaders } from './api';
import { SERVER_URL } from './config';

export type NotificationTab = 'new' | 'archived';
export type NotificationPage = { notifications: NotificationView[]; nextCursor: string | null };

const PAGE_SIZE = '25';
const itemPath = (id: string) => `/api/notifications/${encodeURIComponent(id)}`;

/** "Novas" holds what is unread; read or archived ones move to "Arquivadas", as on the web. */
export function listNotifications(tab: NotificationTab, cursor?: string) {
  const params = new URLSearchParams(tab === 'new' ? { unreadOnly: 'true', limit: PAGE_SIZE } : { archived: 'true', limit: PAGE_SIZE });
  if (cursor) params.set('cursor', cursor);
  return apiJson<NotificationPage>(`/api/notifications?${params}`);
}

export async function archiveNotification(id: string) {
  await apiJson(`${itemPath(id)}/archive`, { method: 'POST' });
}

/** Archives everything up to the newest one shown, so one that arrives meanwhile stays in "Novas". */
export async function archiveAllNotifications(newest: NotificationView) {
  await apiJson('/api/notifications/read-all', { method: 'POST', body: JSON.stringify({ createdAt: newest.createdAt, id: newest.id }) });
}

export async function deleteAllNotifications() {
  await apiJson('/api/notifications', { method: 'DELETE' });
}

/** The app screen a notification leads to, when the app has one; the web path comes from the server's open route. */
export type NotificationDestination =
  | { pathname: '/casos/[id]'; params: { id: string } }
  | { pathname: '/'; params: { conversa: string } }
  | null;

const CASE_PATH = /^\/app\/vault\/cases\/([^/?#]+)/;

export function destinationOf(path: string | null): NotificationDestination {
  if (!path) return null;
  const url = new URL(path, SERVER_URL);
  const match = CASE_PATH.exec(url.pathname);
  if (match) return { pathname: '/casos/[id]', params: { id: decodeURIComponent(match[1]) } };
  // The web opens a conversation on any office page through ?conversationId=; the app opens it in the Lume tab.
  const conversation = url.pathname.startsWith('/app/') ? url.searchParams.get('conversationId') : null;
  return conversation ? { pathname: '/', params: { conversa: conversation } } : null;
}

/**
 * Opens a notification as the web's link does: the server marks it read and answers with where it leads.
 * The redirect is not followed, since its target is a web page; only its address is read.
 */
export async function openNotification(id: string): Promise<NotificationDestination> {
  let response: Response;
  try {
    response = await fetch(`${SERVER_URL}${itemPath(id)}/open`, { redirect: 'manual', credentials: 'omit', headers: await sessionHeaders() });
  } catch {
    throw new ApiRequestError(0, 'Não foi possível abrir a notificação. Confira a internet e tente novamente.');
  }
  if (response.status === 401) await sessionEnded();
  const location = response.headers.get('location') ?? (response.redirected ? response.url : null);
  if (!location && !response.ok) throw new ApiRequestError(response.status, 'Não foi possível abrir a notificação.');
  return destinationOf(location);
}
