import { useCallback, useEffect, useState } from 'react';
import { apiJson, ApiRequestError } from './api';

/** What the server allows once signed in: the office, the terms to accept first, or an error to retry. */
export type WorkspaceAccess =
  | { state: 'checking' }
  | { state: 'open' }
  | { state: 'terms'; message: string }
  | { state: 'error'; message: string };

const TERMS_REFUSAL = /aceite os Termos/i;

export function useWorkspaceAccess() {
  const [access, setAccess] = useState<WorkspaceAccess>({ state: 'checking' });
  const check = useCallback(async () => {
    setAccess({ state: 'checking' });
    try {
      await apiJson('/api/profile');
      setAccess({ state: 'open' });
    } catch (error) {
      const message = error instanceof ApiRequestError ? error.message : 'Não foi possível abrir o Lume. Tente novamente.';
      setAccess(error instanceof ApiRequestError && error.status === 403 && TERMS_REFUSAL.test(message) ? { state: 'terms', message } : { state: 'error', message });
    }
  }, []);
  useEffect(() => { check(); }, [check]);
  return { access, check };
}

export async function acceptTerms() {
  await apiJson('/api/legal/acceptance', { method: 'POST', body: JSON.stringify({ document: 'terms' }) });
}
