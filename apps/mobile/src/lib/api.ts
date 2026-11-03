import { authClient } from './auth';
import { APP_ORIGIN, SERVER_URL } from './config';
import { USAGE_LIMIT_STATUS, appUsageMessage } from './usage-limit';

const OFFLINE_MESSAGE = 'Não foi possível conectar ao Lume. Confira a internet e tente novamente.';
const GENERIC_MESSAGE = 'Não foi possível concluir. Tente novamente.';

export class ApiRequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** The session cookie and the app's origin, which every write needs to pass the server's CSRF check. */
export async function sessionHeaders(): Promise<Record<string, string>> {
  return { cookie: await authClient.getCookie(), origin: APP_ORIGIN };
}

/** A 401 means the session ended elsewhere. getSession() alone would not reach useSession(); refetching the session atom does, and a null session sends the app to sign-in. */
export async function sessionEnded() {
  await authClient.$store.atoms.session.get().refetch();
}

/** Calls the Lume API as the signed-in person. A 401 means the session ended elsewhere, so the app signs out too. */
export async function apiJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${SERVER_URL}${path}`, {
      ...init,
      credentials: 'omit',
      headers: { 'content-type': 'application/json', ...init.headers, ...await sessionHeaders() },
    });
  } catch {
    throw new ApiRequestError(0, OFFLINE_MESSAGE);
  }
  const body = response.status === 204 ? null : await response.json().catch(() => null) as { error?: string } | null;
  if (response.status === 401) await sessionEnded();
  if (response.status === USAGE_LIMIT_STATUS) throw new ApiRequestError(response.status, appUsageMessage(body?.error));
  if (!response.ok) throw new ApiRequestError(response.status, body?.error ?? GENERIC_MESSAGE);
  return body as T;
}
