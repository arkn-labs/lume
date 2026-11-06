import type { CaseHonorarios, HonorarioDetailView, HonorariosList, HonorariosOptions, HonorariosView, PaymentMethod } from '@k5/contracts/honorarios';
import { apiJson } from './api';

/** The web's `/api/honorarios/<operation>`: one POST per operation, with the same bodies the web's honorariosCall sends. */
const call = <T>(operation: string, input: object) => apiJson<T>(`/api/honorarios/${operation}`, { method: 'POST', body: JSON.stringify(input) });

export type HonorariosQuery = { view: HonorariosView; query?: string; clientId?: string; caseId?: string; dueFrom?: string; dueTo?: string; limit: number; offset: number };
export const listHonorarios = (query: HonorariosQuery) => call<HonorariosList>('list', query);
export const getHonorario = (agreementId: string) => call<HonorarioDetailView>('get', { agreementId });
/** The clients and cases the office may pick: for a new agreement, or to filter the list. */
export const honorariosOptions = (purpose: 'create' | 'filter') => call<HonorariosOptions>('options', { purpose, limit: 100 });

export type NewHonorario = { clientId: string; caseId: string | null; title: string; notes: string; installments: { amountCents: number; dueOn: string }[] };
export const createHonorario = (input: NewHonorario, idempotencyKey: string) => call<HonorarioDetailView>('create', { ...input, idempotencyKey });

export type Receipt = { installmentId: string; amountCents: number; receivedOn: string; method: PaymentMethod; notes: string };
export const receiveHonorario = (input: Receipt, idempotencyKey: string) => call<HonorarioDetailView>('receive', { ...input, idempotencyKey });
/** Undoes a receipt's record; the history keeps it, with the reason. */
export const reverseReceipt = (receiptId: string, reason: string, idempotencyKey: string) => call<HonorarioDetailView>('reverse', { receiptId, reason, idempotencyKey });
/** Cancels every installment of the agreement; only one with nothing received can be cancelled. */
export const cancelHonorario = (agreementId: string, reason: string, idempotencyKey: string) => call<HonorarioDetailView>('cancel', { agreementId, reason, idempotencyKey });

/** A case's installments in one situation, as the web's case panel reads them; the module must be open. */
export const listCaseHonorarios = (caseId: string, view: HonorariosView, offset: number) =>
  apiJson<CaseHonorarios>(`/api/cases/${encodeURIComponent(caseId)}/honorarios?view=${view}&offset=${offset}`);
