import { authClient } from './auth';
import { APP_ORIGIN, SERVER_URL } from './config';

const OFFLINE_MESSAGE = 'Não foi possível conectar ao Lume. Confira a internet e tente novamente.';
const GENERIC_MESSAGE = 'Não foi possível concluir. Tente novamente.';

export class ApiRequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** Calls the Lume API as the signed-in person. A 401 means the session ended elsewhere, so the app signs out too. */
export async function apiJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${SERVER_URL}${path}`, {
      ...init,
      credentials: 'omit',
      headers: { 'content-type': 'application/json', ...init.headers, cookie: await authClient.getCookie(), origin: APP_ORIGIN },
    });
  } catch {
    throw new ApiRequestError(0, OFFLINE_MESSAGE);
  }
  const body = response.status === 204 ? null : await response.json().catch(() => null) as { error?: string } | null;
  // getSession() alone would not reach useSession(); refetching the session atom does, and a null session sends the app to sign-in.
  if (response.status === 401) await authClient.$store.atoms.session.get().refetch();
  if (!response.ok) throw new ApiRequestError(response.status, body?.error ?? GENERIC_MESSAGE);
  return body as T;
}
