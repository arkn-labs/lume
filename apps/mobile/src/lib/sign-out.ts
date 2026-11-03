import { ApiRequestError, apiJson } from './api';
import { authClient } from './auth';

/**
 * Ends every session of the account, then the local one. The Expo plugin drops the stored cookie before its
 * request goes out, so the server revokes first: on failure the person stays signed in and can try again.
 * Returns the message to show when it fails.
 */
export async function signOutEverywhere(): Promise<string | null> {
  try {
    await apiJson('/api/auth/sign-out', { method: 'POST', body: '{}' });
  } catch (error) {
    // A 401 means the session already ended elsewhere: only the local copy is left to clear.
    if (!(error instanceof ApiRequestError && error.status === 401)) {
      return error instanceof ApiRequestError ? error.message : 'Não foi possível sair. Tente novamente.';
    }
  }
  await authClient.signOut().catch(() => undefined);
  return null;
}
