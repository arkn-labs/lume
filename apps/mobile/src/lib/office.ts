import { Directory, File, Paths } from 'expo-file-system';
import type { ActivityPage, AuditCategory, CollaborationOverview } from '@k5/contracts/office/display';
import { apiJson } from './api';
import { downloadWithSession } from './case-files';
import { SERVER_URL } from './config';

/** What Associados can ask of `/api/collaboration`, as the web's buttons send it. */
export type CollaborationAction =
  | { action: 'invite'; invitation: { email: string } }
  | { action: 'respond'; id: string; accept: boolean }
  | { action: 'cancel'; id: string }
  | { action: 'associate'; userId: string };

/** What the web's card shows of a person with a Lume account. */
export type ProfileCard = { id: string; name: string; email: string; headline: string; avatarUrl: string | null };

/** The account behind an e-mail, or null when there is none, as the web's invite field asks. */
export const lookupProfile = async (email: string) =>
  (await apiJson<{ profile: ProfileCard | null }>(`/api/profile/lookup?email=${encodeURIComponent(email)}`)).profile;

export const collaborationOverview = () => apiJson<CollaborationOverview>('/api/collaboration');

/** Runs one action; an invitation answers with the path of its link and whether the person already sees it in the Lume. */
export const collaborate = (body: CollaborationAction) =>
  apiJson<{ path?: string; deliveredInApp?: boolean }>('/api/collaboration', { method: 'POST', body: JSON.stringify(body) });

/** The invitation's link as the web builds it, on the server the app talks to. */
export const invitationLink = (path: string) => `${SERVER_URL}${path}`;

/** Atividade's filters, as the web's query string names them. */
export type ActivityFilters = { category: AuditCategory | ''; actor: string; days: '7' | '30' | '90' };
/** Everyone: the actor filter left open. */
export const ANYONE = 'todos';

export function activityQuery(filters: ActivityFilters) {
  const params = new URLSearchParams({ dias: filters.days });
  if (filters.category) params.set('categoria', filters.category);
  if (filters.actor !== ANYONE) params.set('pessoa', filters.actor);
  return params.toString();
}

/** A page of the office's activity; the first one also brings the 7-day summary and the people. */
export const activityPage = (filters: ActivityFilters, cursor: string | null) =>
  apiJson<ActivityPage>(`/api/office/audit?${activityQuery(filters)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);

/** The CSV the web's "Exportar CSV" downloads, with the filters on screen, as a local copy to hand to another app. */
export function exportActivity(filters: ActivityFilters) {
  const folder = new Directory(Paths.cache, 'atividade');
  folder.create({ idempotent: true, intermediates: true });
  const target = new File(folder, `atividade-${filters.days}-dias.csv`);
  if (target.exists) target.delete();
  return downloadWithSession(`${SERVER_URL}/api/office/audit/export?${activityQuery(filters)}`, target);
}

/** How many events the file reader shows, as the web's "Histórico deste documento". */
const DOCUMENT_HISTORY_SIZE = 10;

/**
 * The latest events of one Cofre file in the person's own office. A file of a case shared by another office has no
 * trail here: the history is its owner's.
 */
export async function documentHistory(documentId: string) {
  const params = new URLSearchParams({ recurso_tipo: 'document', recurso: documentId });
  return (await apiJson<ActivityPage>(`/api/office/audit?${params}`)).entries.slice(0, DOCUMENT_HISTORY_SIZE);
}
