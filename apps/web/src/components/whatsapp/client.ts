'use client';

import { useEffect } from 'react';
import { z } from 'zod';

/** How long the person can still answer, in words: the channel closes 24 hours after the client's last message. */
export function replyWindowLabel(closesAt: string | null, now: number) {
  const left = closesAt ? Date.parse(closesAt) - now : 0;
  if (left <= 0) return 'Prazo de resposta encerrado';
  const hours = Math.floor(left / 3_600_000);
  if (hours < 1) return 'Você pode responder por menos de 1 hora';
  return `Você pode responder por mais ${hours} ${hours === 1 ? 'hora' : 'horas'}`;
}

const apiError = z.object({ code: z.string().optional() });
const errorLabels: Record<string, string> = {
  UNAUTHORIZED: 'Sua sessão terminou. Entre novamente para continuar.',
  FORBIDDEN: 'Seu acesso permite apenas consultar as conversas.',
  WINDOW_CLOSED: 'O prazo de resposta terminou. Aguarde uma nova mensagem do cliente.',
  REPLY_WINDOW_CLOSED: 'O prazo de resposta terminou. Aguarde uma nova mensagem do cliente.',
  RECONNECT_REQUIRED: 'Reconecte a conta em Integrações para enviar mensagens.',
  NOT_CONNECTED: 'Conecte uma conta em Integrações para enviar mensagens.',
  RATE_LIMITED: 'Aguarde um momento antes de tentar novamente.',
};

export class WhatsAppRequestError extends Error {
  constructor(message: string, readonly uncertain: boolean) {
    super(message);
  }
}

export async function whatsappRequest<T>(path: string, schema: z.ZodType<T>, fallback: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/whatsapp/${path}`, { cache: 'no-store', credentials: 'same-origin', ...init });
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new WhatsAppRequestError('Não foi possível se conectar. Verifique sua conexão.', true);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = apiError.safeParse(body);
    const code = parsed.success ? parsed.data.code : undefined;
    throw new WhatsAppRequestError(code ? errorLabels[code.toUpperCase()] ?? fallback : fallback, response.status >= 500);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new WhatsAppRequestError(fallback, true);
  return parsed.data;
}

export function requestMessage(error: unknown, fallback: string) {
  return error instanceof WhatsAppRequestError ? error.message : fallback;
}

export function useVisiblePoll(load: (signal: AbortSignal) => Promise<void>) {
  useEffect(() => {
    let controller: AbortController | null = null;
    let timer: number | undefined;
    let disposed = false;
    let failures = 0;
    const clearTimer = () => { if (timer !== undefined) { window.clearTimeout(timer); timer = undefined; } };
    const schedule = () => {
      if (disposed || document.visibilityState !== 'visible') return;
      clearTimer();
      const delay = Math.min(32_000, 8_000 * 2 ** Math.min(failures, 2));
      timer = window.setTimeout(run, delay);
    };
    const run = () => {
      if (disposed || document.visibilityState !== 'visible' || !navigator.onLine || controller) return;
      clearTimer();
      const current = new AbortController();
      controller = current;
      void load(current.signal)
        .then(() => { failures = 0; })
        .catch(() => { if (!current.signal.aborted) failures += 1; })
        .finally(() => {
          if (controller === current) controller = null;
          schedule();
        });
    };
    const visibility = () => {
      if (document.visibilityState === 'hidden') {
        clearTimer();
        controller?.abort();
        controller = null;
      } else { failures = 0; run(); }
    };
    const onOnline = () => { failures = 0; run(); };
    run();
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('online', onOnline);
    return () => {
      disposed = true;
      clearTimer();
      controller?.abort();
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('online', onOnline);
    };
  }, [load]);
}
