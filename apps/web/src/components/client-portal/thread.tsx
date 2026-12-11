'use client';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { z } from 'zod';
import { portalThreadDto, type PortalThread } from '@/lib/client-portal/work-contracts';
import { Button } from '@/components/ui/button';
import { PaperPlaneTiltIcon } from '@/components/ui/icons';
import { Failure } from '@/components/honorarios/fields';
import { cn } from '@/lib/utils';
import { toSignIn, useAction } from './client';

const POLL_MS = 20_000;
const errorSchema = z.object({ error: z.string() });

/**
 * The conversation between a client and the office, the same on both sides: the person's own
 * messages in ink on the right, the other side's on a card on the left, grouped by day. It reads
 * again every 20 seconds while the page is visible, and marks the other side's messages as read.
 */
export function Thread({ mine, load, url, send, markRead, onUnread, otherName, fill = false }: {
  mine: 'client' | 'office';
  load: (signal: AbortSignal, etag?: string) => Promise<PortalThread | null>;
  url?: string;
  send: (body: string, idempotencyKey: string) => Promise<unknown>;
  markRead: () => Promise<unknown>;
  onUnread?: (count: number) => void;
  otherName: string;
  /** The conversation takes the height its parent gives, instead of its own. */
  fill?: boolean;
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

  // Messages of one day sit under that day's name, so a long conversation reads as a timeline.
  const days = new Map<string, PortalThread['messages']>();
  for (const message of thread?.messages ?? []) {
    const day = new Date(message.createdAt).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    days.set(day, [...(days.get(day) ?? []), message]);
  }
  const time = (value: string) => new Date(value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  return <div className={cn('flex min-h-0 min-w-0 flex-col', fill ? 'h-full' : 'h-[min(70dvh,640px)]')}>
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-5 overflow-y-auto px-1 pb-4" aria-live="polite" aria-busy={!thread && !loadError} role="log" aria-label="Conversa">
      {!thread && !loadError && <p role="status" className="py-6 text-sm text-muted-foreground">Carregando a conversa…</p>}
      {loadError && <p role="alert" className="py-6 text-sm text-destructive">{loadError}</p>}
      {thread && !thread.messages.length && <p className="m-auto max-w-[36ch] py-6 text-center text-[14.5px] leading-relaxed text-muted-foreground">Nenhuma mensagem ainda. Escreva abaixo para {otherName}.</p>}
      {[...days].map(([day, messages]) => <section key={day} aria-label={day} className="flex min-w-0 flex-col gap-2.5">
        <h3 className="sticky top-0 z-[1] mx-auto rounded-full bg-background/95 px-3 py-1 text-[12px] text-muted-foreground first-letter:uppercase">{day}</h3>
        {messages.map(message => {
          const own = message.from === mine;
          return <div key={message.id} className={cn('flex min-w-0 flex-col gap-1', own ? 'items-end' : 'items-start')}>
            {!own && <p className="px-1 text-[12px] font-medium text-foreground">{message.senderName}</p>}
            <p className={cn('max-w-[min(85%,62ch)] break-words whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-[14.5px] leading-relaxed',
              own ? 'rounded-br-md bg-primary text-primary-foreground' : 'rounded-bl-md border border-border bg-card text-foreground')}>{message.body}</p>
            <p className="px-1 text-[11.5px] text-muted-foreground tabular-nums">{time(message.createdAt)}{own && message.readAt ? ' · lida' : ''}</p>
          </div>;
        })}
      </section>)}
      <div ref={bottom} />
    </div>
    <form onSubmit={event => void submit(event)} className="flex min-w-0 shrink-0 flex-col gap-2 border-t border-border pt-3">
      <label htmlFor={id} className="sr-only">Mensagem para {otherName}</label>
      <div className="flex min-w-0 items-end gap-2 rounded-[14px] border border-input bg-card p-1.5 pl-3 transition-colors duration-150 ease-(--ease) focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
        <textarea id={id} value={body} onChange={event => setBody(event.target.value)} maxLength={4000} rows={1} placeholder={`Mensagem para ${otherName}`} disabled={action.pending}
          // Enter sends, as in any chat; Shift+Enter breaks the line. A phone's keyboard keeps Enter for the line break.
          onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }}
          className="field-sizing-content max-h-40 min-h-9 min-w-0 flex-1 resize-none bg-transparent py-1.5 text-[14.5px] leading-relaxed outline-none placeholder:text-muted-foreground disabled:opacity-60 max-md:min-h-11 max-md:py-2.5 max-md:text-base" />
        <Button type="submit" size="icon" className="shrink-0 rounded-[10px] max-md:size-11" disabled={action.pending || !body.trim()} aria-label={action.pending ? 'Enviando' : 'Enviar mensagem'}>
          <PaperPlaneTiltIcon aria-hidden="true" />
        </Button>
      </div>
      <Failure message={action.error} />
    </form>
  </div>;
}
