import { researchApi } from '@k5/contracts/research/api';
import type { TrademarkDetail, TrademarkSearchInput, TrademarkSearchView } from '@k5/contracts/research/trademarks';
import { ApiRequestError } from './api';
import type { PickedFile } from './attachments';
import { postFile } from './case-files';
import { checkedRequest, CheckedRequestError } from './checked-request';
import { newResearchKey } from './research';

/** The web's trademark screens talk to the capabilities over HTTP; the app does the same. */
const capability = checkedRequest('/api/capabilities/');
const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });
const searchBody = researchApi.trademarkSearch;

export type TrademarkSearch = TrademarkSearchView;
export type Trademark = TrademarkDetail;
export type TrademarkQuery = TrademarkSearchInput['query'];
export type TrademarkFilters = Pick<TrademarkSearchInput, 'country' | 'situation' | 'niceClass'>;

/** "Pesquisar marcas": the WIPO search runs on the server, and the app reads it again until it ends. */
export const startTrademarkSearch = (query: TrademarkQuery, filters: TrademarkFilters, idempotencyKey = newResearchKey()) =>
  capability('k5_research_start_trademark_search', searchBody, post({ query, ...filters, idempotencyKey })).then(body => body.search);

export const getTrademarkSearch = (searchId: string) =>
  capability('k5_research_get_trademark_search', searchBody, post({ searchId })).then(body => body.search);

/** "Carregar mais resultados", and "Tentar novamente" after a page failed. */
export const nextTrademarkPage = (searchId: string) =>
  capability('k5_research_next_trademark_page', searchBody, post({ searchId })).then(body => body.search);

export const cancelTrademarkSearch = (searchId: string) =>
  capability('k5_research_cancel_trademark_search', searchBody, post({ searchId })).then(body => body.search);

/** A found trademark with the WIPO record; `retry` asks the record again after it failed. */
export const getTrademark = (resultId: string, retry = false) =>
  capability('k5_research_get_trademark', researchApi.trademark, post({ resultId, retry })).then(body => body.trademark);

/** Sends the logo for a search by image, as the web's file field does before it starts the search. */
export async function uploadTrademarkLogo(file: PickedFile) {
  let body: unknown;
  try {
    body = await postFile('/api/research/trademarks/uploads', file, {});
  } catch (cause) {
    throw new CheckedRequestError(cause instanceof Error ? cause.message : 'Não foi possível enviar o logotipo.', !(cause instanceof ApiRequestError) || cause.status === 0);
  }
  const parsed = researchApi.trademarkUpload.safeParse(body);
  if (!parsed.success) throw new CheckedRequestError('Não foi possível enviar o logotipo.', true);
  return parsed.data.upload;
}

/** The logo sent with a search by image, read with the session. */
export const trademarkUploadPath = (uploadId: string) => `/api/research/trademarks/uploads/${encodeURIComponent(uploadId)}`;
