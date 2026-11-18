import {
  emailInsightResultSchema, emailTriageResult,
  type DigestPeriod, type EmailDigest, type EmailInsightResult, type EmailTriageResult, type ThreadInsight,
} from '@k5/contracts/google-mail-smart';
import { ApiRequestError, apiJson } from './api';

export {
  digestPeriodNames, digestPeriodSpan, digestPeriods, triageCategoryLabels, triagePriorityLabels, triagePriorityOrder,
  type DigestPeriod, type DigestThread, type EmailDigest, type EmailTriageItem, type ThreadInsight,
} from '@k5/contracts/google-mail-smart';

/** What a smart option shows while it works, once it answered, or when it failed: the web's Pending. */
export type Pending<T> = { status: 'loading' } | { status: 'ready'; value: T } | { status: 'failed'; error: string };

const DIGEST_FAILURE = 'Não foi possível preparar o resumo. Tente novamente.';
const THREAD_FAILURE = 'Não foi possível resumir esta conversa. Tente novamente.';
const TRIAGE_FAILURE = 'Não foi possível classificar esta página.';
const SERVER_ERROR = 500;

/** The server's words for a refusal it explains (a 4xx, or no connection); its own failures read as the web's fallback. */
const failure = (cause: unknown, fallback: string) =>
  new Error(cause instanceof ApiRequestError && cause.status < SERVER_ERROR ? cause.message : fallback);

async function requestInsight(input: { kind: 'digest'; period: DigestPeriod } | { kind: 'thread'; threadId: string }, fallback: string, signal?: AbortSignal): Promise<EmailInsightResult> {
  let body: unknown;
  try {
    body = await apiJson<unknown>('/api/integrations/google/mail-insights', { method: 'POST', body: JSON.stringify(input), signal });
  } catch (cause) {
    throw failure(cause, fallback);
  }
  const parsed = emailInsightResultSchema.safeParse(body);
  if (!parsed.success) throw new Error(fallback);
  return parsed.data;
}

/** The web's "Resumo": the inbox of the period, what asks for attention and the themes. */
export async function requestDigest(period: DigestPeriod, signal?: AbortSignal): Promise<EmailDigest> {
  const result = await requestInsight({ kind: 'digest', period }, DIGEST_FAILURE, signal);
  if (!('digest' in result)) throw new Error(DIGEST_FAILURE);
  return result.digest;
}

/** The web's "Resumo e respostas rápidas" of one conversation. */
export async function requestThreadInsight(threadId: string, signal?: AbortSignal): Promise<ThreadInsight> {
  const result = await requestInsight({ kind: 'thread', threadId }, THREAD_FAILURE, signal);
  if (!('insight' in result)) throw new Error(THREAD_FAILURE);
  return result.insight;
}

/** The web's "Classificar": the page's conversations by subject and priority, without changing Gmail. */
export async function triagePage(threadIds: string[]): Promise<EmailTriageResult> {
  let body: unknown;
  try {
    body = await apiJson<unknown>('/api/integrations/google/mail-triage', { method: 'POST', body: JSON.stringify({ threadIds }) });
  } catch (cause) {
    throw new Error(cause instanceof ApiRequestError ? cause.message : TRIAGE_FAILURE);
  }
  const parsed = emailTriageResult.safeParse(body);
  if (!parsed.success) throw new Error(TRIAGE_FAILURE);
  return parsed.data;
}

/** The web's line above the classified page, for each answer. */
export const triageNotice: Record<EmailTriageResult['status'], string> = {
  evaluated: 'Página classificada pelo TypeSafe AI. As sugestões não alteram o Gmail.',
  partial: 'Classificação parcial. Algumas conversas ficaram sem análise.',
  disabled: 'Classificação de e-mails não habilitada.',
  unavailable: 'Classificação indisponível no momento. Tente novamente.',
  budget_exceeded: 'Limite de classificação atingido. Tente novamente mais tarde.',
};

/** "18/11, 10:15", as the web's summary rows date a conversation. */
export const digestWhen = (value: string) => (value ? new Date(value).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
