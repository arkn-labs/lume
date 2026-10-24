'use client';
import { useCallback, useRef, useState } from 'react';
import { z } from 'zod';
export async function portalCall(url: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(url, { cache: 'no-store', ...init });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) { const error = z.object({ error: z.string() }).safeParse(body); throw new Error(error.success ? error.data.error : 'Não foi possível concluir. Tente novamente.'); }
  return body;
}
export function portalMutation(operation: string, data: Record<string, unknown>) {
  return portalCall('/api/client-portal/manage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operation, data }) });
}
export function portalPost(url: string, data: unknown, method = 'POST') {
  return portalCall(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
}
export async function portalGet<T>(url: string, schema: z.ZodType<T>, signal?: AbortSignal): Promise<T> {
  return schema.parse(await portalCall(url, { signal }));
}

/**
 * One action at a time with its pending flag, error and notice. A double click is ignored while the
 * first runs, and a network failure reads as such instead of as the browser's own message.
 */
export function useAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const running = useRef(false);
  const run = useCallback(async (action: () => Promise<string | void>) => {
    if (running.current) return false;
    running.current = true; setPending(true); setError(''); setNotice('');
    try { const done = await action(); if (typeof done === 'string') setNotice(done); return true; }
    catch (cause) { setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Não foi possível conectar. Tente novamente.'); return false; }
    finally { running.current = false; setPending(false); }
  }, []);
  return { pending, error, notice, run, setError, setNotice };
}

export const dateTime = (instant: string) => new Date(instant).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
/** A calendar date (YYYY-MM-DD) as the person writes it, at noon so the time zone never moves the day. */
export const dayLabel = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR');
