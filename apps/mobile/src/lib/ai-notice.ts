import { useCallback, useEffect, useRef, useState } from 'react';
import { apiJson, ApiRequestError } from './api';

/** Whether the person has read the current AI notice, which the web shows in place of the chat until then. */
export type AiNoticeState =
  | { state: 'checking' }
  | { state: 'pending' }
  | { state: 'accepted' }
  | { state: 'error'; message: string };

type Acceptance = { accepted: { ai_notice?: boolean } };

/** Whether the server holds this person's acceptance of the current AI notice. */
export async function aiNoticeAccepted() {
  return Boolean((await apiJson<Acceptance>('/api/legal/acceptance')).accepted.ai_notice);
}

export function useAiNotice() {
  const [notice, setNotice] = useState<AiNoticeState>({ state: 'checking' });
  // Each check and acceptance takes a number; a check answers only while its number is the latest.
  const sequence = useRef(0);
  const check = useCallback(async () => {
    const mine = ++sequence.current;
    setNotice({ state: 'checking' });
    try {
      const state = await aiNoticeAccepted() ? 'accepted' : 'pending';
      if (mine === sequence.current) setNotice({ state });
    } catch (error) {
      if (mine === sequence.current) setNotice({ state: 'error', message: error instanceof ApiRequestError ? error.message : 'Não foi possível abrir o Lume. Tente novamente.' });
    }
  }, []);
  useEffect(() => { check(); }, [check]);
  const accepted = useCallback(() => { sequence.current++; setNotice({ state: 'accepted' }); }, []);
  return { notice, check, accepted };
}

/** The insert is idempotent, so a passing 5xx from the platform gets one retry, as on the web. */
export async function acceptAiNotice() {
  const post = () => apiJson('/api/legal/acceptance', { method: 'POST', body: JSON.stringify({ document: 'ai_notice' }) });
  try {
    await post();
  } catch (error) {
    if (!(error instanceof ApiRequestError && error.status >= 500)) throw error;
    await post();
  }
}
