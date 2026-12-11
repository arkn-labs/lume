'use client';
import { useCallback, useRef, useState } from 'react';
import { z } from 'zod';
export async function portalCall(url: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(url, { cache: 'no-store', ...init });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && clientRealm(url)) toSignIn();
    const error = z.object({ error: z.string() }).safeParse(body); throw new Error(error.success ? error.data.error : 'Não foi possível concluir. Tente novamente.');
  }
  return body;
}
/** The client's own portal routes; the office's management and overview reads answer for the office session. */
const clientRealm = (url: string) => url.startsWith('/api/client-portal/') && !/^\/api\/client-portal\/(manage|overview)(\/|\?|$)/.test(url);
/** A portal session that ended (access revoked, signed out elsewhere) sends the client to sign in, keeping the place. */
export function toSignIn() {
  if (typeof window === 'undefined' || window.location.pathname.startsWith('/client/sign-in')) return;
  // A full load, not a client transition: this helper runs outside React, and the sign-in page reads
  // the ended session on the server.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.href = `/client/sign-in?next=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}`;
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

/** What a portal link opens: one item of "Para você", the conversation, or a free upload. */
export type PortalItem =
  | { kind: 'signature' | 'task' | 'charge' | 'proposal'; id: string }
  | { kind: 'messages' | 'upload' };

const itemKinds = { assinatura: 'signature', pedido: 'task', cobranca: 'charge', proposta: 'proposal' } as const;
const kindNames = { signature: 'assinatura', task: 'pedido', charge: 'cobranca', proposal: 'proposta' } as const;
const itemId = /^[A-Za-z0-9-]{1,64}$/;

/**
 * Reads `?acesso=<accessId>&item=<tipo>:<id>` (tipo: assinatura, pedido, cobranca or proposta; also
 * `item=mensagens` and `item=enviar`). Anything else opens the list.
 * TODO(A1): the notices' links (front A1) fix the final format; keep this the only parser.
 */
export function parsePortalLink(search: string): { access: string | null; item: PortalItem | null } {
  const params = new URLSearchParams(search);
  const access = params.get('acesso');
  const raw = params.get('item') ?? '';
  let item: PortalItem | null = null;
  if (raw === 'mensagens') item = { kind: 'messages' };
  else if (raw === 'enviar') item = { kind: 'upload' };
  else {
    const [name, id] = raw.split(':');
    const kind = itemKinds[name as keyof typeof itemKinds];
    if (kind && id && itemId.test(id)) item = { kind, id };
  }
  return { access: access && itemId.test(access) ? access : null, item };
}

/** The query string of a portal link; the inverse of `parsePortalLink`. */
export function portalLink(access: string, item: PortalItem | null) {
  const params = new URLSearchParams();
  if (access) params.set('acesso', access);
  if (item) params.set('item', item.kind === 'messages' ? 'mensagens' : item.kind === 'upload' ? 'enviar' : `${kindNames[item.kind]}:${(item as { id: string }).id}`);
  return `?${params.toString()}`;
}

/** The bytes of a portal file, with the server's message when it refuses. */
export async function portalBytes(url: string, signal?: AbortSignal) {
  const response = await fetch(url, { cache: 'no-store', signal });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const error = z.object({ error: z.string() }).safeParse(body);
    throw new Error(error.success ? error.data.error : 'Não foi possível abrir o documento.');
  }
  return new Uint8Array(await response.arrayBuffer());
}

export type Tone = 'late' | 'pending' | 'done' | 'quiet';
/** Status is colored text, never a container (DESIGN.md, Color and shape). */
export const toneClass: Record<Tone, string> = {
  late: 'font-medium text-destructive', pending: 'font-medium text-warning-ink', done: 'font-medium text-success-ink', quiet: 'text-muted-foreground',
};

const DAY = 86_400_000;
const localDay = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
/** An item's title in the portal, the `h2` under the page's `h1`: the workspace's title type, a step down from the view title. */
export const itemTitle = 'font-heading text-[26px] leading-[1.2] font-normal tracking-[-0.02em] text-balance outline-none [overflow-wrap:anywhere] md:text-[30px]';

/**
 * A due date as the client reads it: "Venceu ontem", "Vence hoje", "Até amanhã", "Até 22/11". Its
 * color follows the office's `dueTone` (DESIGN.md, "Meaningful color"): late in red, today and
 * tomorrow in amber, a later date plain.
 */
export function dueLabel(dueOn: string, verb: 'Até' | 'Vence' = 'Até'): { text: string; tone: Tone; late: boolean } {
  const [year, month, day] = dueOn.split('-').map(Number);
  const days = Math.round((Date.UTC(year, month - 1, day) - localDay(new Date())) / DAY);
  const short = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}${year === new Date().getFullYear() ? '' : `/${year}`}`;
  if (days < -1) return { text: `Venceu em ${short}`, tone: 'late', late: true };
  if (days === -1) return { text: 'Venceu ontem', tone: 'late', late: true };
  if (days === 0) return { text: 'Vence hoje', tone: 'pending', late: false };
  if (days === 1) return { text: `${verb} amanhã`, tone: 'pending', late: false };
  return { text: `${verb} ${short}`, tone: 'quiet', late: false };
}

/** An instant relative to today: "hoje às 14:32", "ontem", "12/11". */
export function whenLabel(instant: string) {
  const date = new Date(instant);
  const days = Math.round((localDay(new Date()) - localDay(date)) / DAY);
  if (days === 0) return `hoje às ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
  if (days === 1) return 'ontem';
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
}

export const MAX_UPLOAD_BYTES = 20_000_000;
export const UPLOAD_ACCEPT = '.pdf,.docx,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg';
