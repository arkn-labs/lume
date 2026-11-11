import { ApiRequestError, apiJson } from './api';

/**
 * A failed request, and whether it may have reached the server anyway (no answer, a timeout or a server error):
 * then the same request is sent again with the same key, so a message is never sent twice.
 */
export class CheckedRequestError extends Error {
  constructor(message: string, readonly uncertain: boolean) { super(message); }
}

const UNCONFIRMED = 'Não foi possível confirmar a resposta. Confira a operação antes de continuar.';
export const GENERIC_FAILURE = 'Não foi possível concluir. Tente novamente.';
const REQUEST_TIMEOUT = 408;
const SERVER_ERROR = 500;

type Schema<T> = { safeParse: (value: unknown) => { success: true; data: T } | { success: false } };

/** The requests of one area of the API (`base` ends in a slash): each answer is checked against its schema. */
export function checkedRequest(base: string) {
  return async function request<T>(path: string, schema: Schema<T>, init?: RequestInit): Promise<T> {
    let body: unknown;
    try {
      body = await apiJson<unknown>(`${base}${path}`, init);
    } catch (cause) {
      if (!(cause instanceof ApiRequestError)) throw new CheckedRequestError(GENERIC_FAILURE, true);
      throw new CheckedRequestError(cause.message, cause.status === 0 || cause.status === REQUEST_TIMEOUT || cause.status >= SERVER_ERROR);
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new CheckedRequestError(UNCONFIRMED, true);
    return parsed.data;
  };
}

export const requestError = (cause: unknown) => (cause instanceof Error ? cause.message : GENERIC_FAILURE);
