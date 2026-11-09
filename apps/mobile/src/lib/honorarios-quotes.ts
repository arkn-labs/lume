import { Directory, File, Paths } from 'expo-file-system';
import type { FeeQuote, FeeQuoteList, FeeTerms } from '@k5/contracts/honorarios-quotes';
import { ApiRequestError, apiJson, sessionEnded, sessionHeaders } from './api';
import { SERVER_URL } from './config';

/** The web's `/api/honorarios/<operation>`, with the bodies the web's proposal panel sends. */
const call = <T>(operation: string, input: object) => apiJson<T>(`/api/honorarios/${operation}`, { method: 'POST', body: JSON.stringify(input) });

/** The office member's own proposals, the most recently changed first, up to 100. */
export const listQuotes = () => call<FeeQuoteList>('quote-list', {});
/** The current version, or an older one when `version` is given. */
export const getQuote = (id: string, version?: number) => call<FeeQuote>('quote-get', version ? { id, version } : { id });

export type QuoteDraft = { id?: string; expectedVersion: number; title: string; clientId: string; caseId: string | null; terms: FeeTerms };
/** A new proposal (version zero) or a revision of the version on screen; a stale version is refused by the server. */
export const saveQuote = (draft: QuoteDraft, idempotencyKey: string) => call<FeeQuote>('quote-save', { ...draft, idempotencyKey });

export type QuoteBilling = { id: string; version: number; component: number; firstDueOn: string; count: number; evidence: string; realizedBaseCents?: number };
/** Turns one component into installments; each component does it once. */
export const billQuote = (billing: QuoteBilling, idempotencyKey: string) => call<FeeQuote>('quote-bill', { ...billing, idempotencyKey });

export type ProposalFormat = 'pdf' | 'json';
const mimeTypes: Record<ProposalFormat, string> = { pdf: 'application/pdf', json: 'application/json' };
export const proposalMimeType = (format: ProposalFormat) => mimeTypes[format];

/**
 * The proposal's PDF, or its data, for the version on screen, in a cache folder of its own. The server converts the
 * PDF with LibreOffice, which can take longer than the download's 10-second read timeout, so it comes through fetch.
 */
export async function downloadProposal(quote: Pick<FeeQuote, 'id' | 'version'>, format: ProposalFormat) {
  let response: Response;
  try {
    response = await fetch(`${SERVER_URL}/api/honorarios/${encodeURIComponent(quote.id)}/proposal?format=${format}&version=${quote.version}`, { credentials: 'omit', headers: await sessionHeaders() });
  } catch {
    throw new ApiRequestError(0, 'Não foi possível baixar a proposta. Confira a internet e tente novamente.');
  }
  if (response.status === 401) await sessionEnded();
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string } | null;
    throw new ApiRequestError(response.status, body?.error ?? 'Não foi possível gerar a proposta.');
  }
  const folder = new Directory(Paths.cache, `proposta-${quote.id}`);
  folder.create({ idempotent: true, intermediates: true });
  const file = new File(folder, `proposta-v${quote.version}.${format}`);
  file.create({ overwrite: true });
  file.write(new Uint8Array(await response.arrayBuffer()));
  return file;
}
