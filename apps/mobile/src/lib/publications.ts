import type { OabIdentity, OabJob, OabPublicationPage, OabSearchInput, OabState, OabWatch, OabWatchChange } from '@k5/contracts/judicial/oab-publications';
import { apiJson } from './api';

/** The web's page size for a list of publications; the server caps it at 50. */
export const PUBLICATIONS_PAGE = 50;

/** A searched period, or a watched OAB: what the list of publications belongs to. */
export type PublicationSource = { kind: 'search' | 'watch'; id: string };
/** A page of publications, with the search's collection when the page is of a search. */
export type PublicationResults = OabPublicationPage & { job?: OabJob };

const path = (source: PublicationSource) => (source.kind === 'search'
  ? `/api/judicial/oab/search/${encodeURIComponent(source.id)}`
  : `/api/judicial/oab/watches/${encodeURIComponent(source.id)}/publications`);

/** The DJEN's availability and the office's watched OABs, as the web's Processos reads them. */
export const oabState = () => apiJson<OabState>('/api/judicial/oab/state');

export function listPublications(source: PublicationSource, cursor?: string) {
  const query = `?limit=${PUBLICATIONS_PAGE}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
  return apiJson<PublicationResults>(`${path(source)}${query}`);
}

/** Starts a one-off search of a period; the same idempotency key retried returns the same collection. */
export const searchOab = (input: OabSearchInput) =>
  apiJson<{ job: OabJob; created: boolean }>('/api/judicial/oab/search', { method: 'POST', body: JSON.stringify(input) });

/** Starts watching an OAB, or returns the watch the office already has for it. */
export const watchOab = (input: OabIdentity) =>
  apiJson<{ watch: OabWatch; created: boolean }>('/api/judicial/oab/watches', { method: 'POST', body: JSON.stringify(input) });

/** Pauses, resumes or ends a watch; a stale version is refused by the server. */
export const changeWatch = (id: string, change: OabWatchChange) =>
  apiJson<{ watch: OabWatch }>(`/api/judicial/oab/watches/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(change) });
