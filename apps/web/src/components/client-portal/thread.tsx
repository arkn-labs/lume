'use client';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { z } from 'zod';
import { portalThreadDto, type PortalThread } from '@/lib/client-portal/work-contracts';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Failure } from '@/components/honorarios/fields';
import { cn } from '@/lib/utils';
import { dateTime, toSignIn, useAction } from './client';

const POLL_MS = 20_000;
const errorSchema = z.object({ error: z.string() });

/**
 * The conversation between a client and the office, the same on both sides. The person's own
 * messages are the `muted` bubbles; the other side's have none (DESIGN.md, Mensagens). It reads
 * again every 20 seconds while the page is visible, and marks the other side's messages as read.
 */
export function Thread({ mine, load, url, send, markRead, onUnread, otherName }: {
  mine: 'client' | 'office';
  load: (signal: AbortSignal, etag?: string) => Promise<PortalThread | null>;
  url?: string;
  send: (body: string, idempotencyKey: string) => Promise<unknown>;
  markRead: () => Promise<unknown>;
  onUnread?: (count: number) => void;
  otherName: string;
}) {
  const [thread, setThread] = useState<PortalThread | null>(null);
  const [loadError, setLoadError] = useState('');
  const [body, setBody] = useState('');
  const attempt = useRef(crypto.randomUUID());
  const bottom = useRef<HTMLDivElement>(null);
  const action = useAction();
  const marked = useRef(0);
  const etags = useRef<Map<string, string>>(new Map());
  const id = useId();

  const [tick, setTick] = useState(0);
  const apply = useCallback((next: PortalThread) => {
    setThread(next); setLoadError('');
    if (next.unread > 0 && marked.current !== next.unread) { marked.current = next.unread; void markRead().then(() => onUnread?.(0)).catch(() => { marked.current = 0; }); }
    else if (next.unread === 0) onUnread?.(0);
  }, [markRead, onUnread]);

  useEffect(() => {
    const controller = new AbortController();
    const fetchThread = async (): Promise<PortalThread | null> => {
      if (!url) return load(controller.signal, etags.current.get('load'));
      const cachedEtag = etags.current.get(url);
      const response = await fetch(url, {
        cache: 'no-store',
        signal: controller.signal,
        headers: cachedEtag ? { 'If-None-Match': cachedEtag } : undefined,
      });
      if (response.status === 304) return null;
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 401 && mine === 'client') toSignIn();
        const parsed = errorSchema.safeParse(payload);
        throw new Error(parsed.success ? parsed.data.error : 'Não foi possível carregar a conversa.');
      }
      const nextEtag = response.headers.get('etag');
      if (nextEtag) etags.current.set(url, nextEtag);
      else etags.current.delete(url);
      return portalThreadDto.parse(payload);
    };

    void fetchThread().then(next => {
      if (!controller.signal.aborted && next !== null) apply(next);
    }).catch(cause => {
      if (!controller.signal.aborted) setLoadError(cause instanceof Error ? cause.message : 'Não foi possível carregar a conversa.');
    });
    return () => controller.abort();
  }, [load, url, mine, apply, tick]);

  useEffect(() => {
    let timer: number | undefined;
    const start = () => {
      if (timer !== undefined || document.visibilityState === 'hidden') return;
      timer = window.setInterval(() => {
        if (document.visibilityState === 'hidden') return;
        setTick(value => value + 1);
      }, POLL_MS);
    };
    const stop = () => {
      if (timer === undefined) return;
      window.clearInterval(timer);
      timer = undefined;
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        stop();
      } else {
        setTick(value => value + 1);
        start();
      }
    };
    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const count = thread?.messages.length ?? 0;
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [count]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if (!text) return;
    const ok = await action.run(async () => { await send(text, attempt.current); });
    if (ok) { setBody(''); attempt.current = crypto.randomUUID(); etags.current.clear(); setTick(value => value + 1); }
  }

  return <div className="flex min-w-0 flex-col gap-4">
    <div className="flex max-h-[min(60dvh,520px)] min-h-40 min-w-0 flex-col gap-3 overflow-y-auto rounded-xl border p-3 md:p-4" aria-live="polite" aria-busy={!thread && !loadError} role="log" aria-label="Conversa">
      {!thread && !loadError && <p role="status" className="py-6 text-sm text-muted-foreground">Carregando a conversa…</p>}
      {loadError && <p role="alert" className="py-6 text-sm text-destructive">{loadError}</p>}
      {thread && !thread.messages.length && <p className="py-6 text-sm text-muted-foreground">Nenhuma mensagem ainda. Escreva abaixo para {otherName}.</p>}
      {thread?.messages.map(message => {
        const own = message.from === mine;
        return <div key={message.id} className={cn('flex min-w-0 flex-col gap-1', own ? 'items-end' : 'items-start')}>
          <p className={cn('max-w-[85%] break-words whitespace-pre-wrap text-[14.5px] leading-relaxed md:text-sm', own ? 'rounded-2xl bg-muted px-3.5 py-2' : 'px-1')}>{message.body}</p>
          <p className="px-1 text-xs text-muted-foreground">{own ? 'Você' : message.senderName} · {dateTime(message.createdAt)}{own && message.readAt ? ' · lida' : ''}</p>
        </div>;
      })}
      <div ref={bottom} />
    </div>
    <form onSubmit={event => void submit(event)} className="flex min-w-0 flex-col gap-3">
      <label htmlFor={id} className="sr-only">Mensagem para {otherName}</label>
      <Textarea id={id} value={body} onChange={event => setBody(event.target.value)} maxLength={4000} rows={3} placeholder="Escreva sua mensagem" disabled={action.pending} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Failure message={action.error} />
        <Button type="submit" className="ml-auto" disabled={action.pending || !body.trim()}>{action.pending ? 'Enviando…' : 'Enviar mensagem'}</Button>
      </div>
    </form>
  </div>;
}
