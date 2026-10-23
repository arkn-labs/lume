"use client";

import { useCallback, useEffect, useState } from 'react';
import { Check, LoaderCircle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Markdown } from '@/components/markdown';
import { sourceHref } from '@/lib/citations/labels';
import type { CitationReview } from '@/lib/citations/verdict';
import { humanReviewResponse, type HumanReviewItem } from '@/lib/document-human-review-contract';
import { repliesMessage } from '@/lib/review-replies';
import { cn } from '@/lib/utils';

export type StoredCitations = { review: (CitationReview & { artifactVersion: number }) | null; version: number };
export type ArtifactReference = { id?: string; sourceLabel?: string; label?: string; locator?: string; excerpt?: string };
export type ValidationIssue = string | { title?: string; reason?: string; details?: string; message?: string; text?: string; quote?: string };

type Decision = HumanReviewItem['decision'];
/** A comment is open until the person resolves it; a reply waits to be sent to the Lume. */
const isOpen = (item: HumanReviewItem) => item.decision !== 'confirmed';
const isReplied = (item: HumanReviewItem) => item.decision === 'in_review' && item.note.trim().length > 0;
export type ReviewComments = {
  items: HumanReviewItem[] | null;
  error: string;
  busy: string;
  open: HumanReviewItem[];
  retry(): void;
  decide(item: HumanReviewItem, decision: Decision, note: string): Promise<boolean>;
  send(): Promise<void>;
};

/** The document's review comments, read and decided through the human-review API. */
export function useReviewComments({ artifactId, version, enabled, refresh, onSend }: {
  artifactId: string; version: number; enabled: boolean; refresh: boolean;
  /** Hands the replies to the Lume; it throws when they could not be sent. */
  onSend: (message: string) => Promise<void>;
}): ReviewComments {
  const [items, setItems] = useState<HumanReviewItem[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    fetch(`/api/artifacts/${artifactId}/human-review`, { signal: controller.signal, cache: 'no-store' }).then(async response => {
      if (!response.ok) throw new Error('Não foi possível carregar os comentários.');
      const data = humanReviewResponse.parse(await response.json());
      if (controller.signal.aborted) return;
      if (data.version !== version) throw new Error('O documento mudou. Reabra a versão atual.');
      setError(''); setItems(data.items);
    }).catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Não foi possível carregar os comentários.'); });
    return () => controller.abort();
  }, [artifactId, version, enabled, refresh, attempt]);

  const patch = useCallback(async (item: HumanReviewItem, decision: Decision, note: string) => {
    const response = await fetch(`/api/artifacts/${artifactId}/human-review`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ version, itemKey: item.key, decision, note, revision: item.revision }) });
    const body: unknown = await response.json();
    if (!response.ok) throw new Error(body && typeof body === 'object' && 'error' in body && typeof body.error === 'string' ? body.error : 'Não foi possível salvar o comentário.');
    const data = humanReviewResponse.parse(body);
    if (data.version !== version) throw new Error('O documento mudou. Reabra a versão atual.');
    setItems(data.items);
    return data.items;
  }, [artifactId, version]);

  const decide = useCallback(async (item: HumanReviewItem, decision: Decision, note: string) => {
    setBusy(item.key); setError('');
    try { await patch(item, decision, note); return true; }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível salvar.'); return false; }
    finally { setBusy(''); }
  }, [patch]);

  const send = useCallback(async () => {
    const replied = items?.filter(isReplied) ?? [];
    if (!replied.length) return;
    setBusy('send'); setError('');
    try {
      await onSend(repliesMessage(replied));
      // Sent replies stay with their comments, marked as sent, until the Lume's new version replaces them.
      let current = items ?? [];
      for (const item of replied) {
        const fresh = current.find(row => row.key === item.key);
        if (fresh) current = await patch(fresh, 'needs_adjustment', fresh.note);
      }
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível enviar as respostas.'); }
    finally { setBusy(''); }
  }, [items, onSend, patch]);

  return { items, error, busy, open: items?.filter(isOpen) ?? [], retry: () => setAttempt(value => value + 1), decide, send };
}

/** The comments beside the text: one card per open point, the resolved ones folded below. */
export function DocumentComments({ comments, dirty, rechecking, onRecheck, active, onActivate, references }: {
  comments: ReviewComments; dirty: boolean; rechecking: boolean; onRecheck(): void;
  active: string | null; onActivate(key: string): void; references: ArtifactReference[];
}) {
  const { items, error, busy, open } = comments;
  const resolved = items?.filter(item => !isOpen(item)) ?? [];
  const replied = open.filter(isReplied).length;
  const disabled = dirty || !!busy || rechecking;
  return <section aria-label="Comentários" className="flex min-h-0 flex-1 flex-col">
    <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-2">
      <h2 className="text-sm font-medium">Comentários{open.length > 0 && <span className="ml-1.5 font-mono text-xs font-normal text-muted-foreground">{open.length}</span>}</h2>
      <Button type="button" size="sm" variant="ghost" className="min-h-11 md:min-h-8" disabled={disabled} onClick={onRecheck}>
        {rechecking && <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}Conferir citações
      </Button>
    </div>
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
      {dirty && <p role="status" className="mb-3 text-xs text-muted-foreground">Salvando o documento antes de responder…</p>}
      {!items && !error && <div role="status" aria-label="Carregando comentários" className="flex flex-col gap-2">{[0, 1, 2].map(index => <div key={index} className="h-24 rounded-lg bg-muted" />)}</div>}
      {items && open.length === 0 && <p className="py-6 text-[13px] text-muted-foreground">Nenhum comentário aberto. O Lume comenta aqui os pontos que pedem conferência, e “Conferir citações” comenta as citações que a fonte não sustenta.</p>}
      <div className="flex flex-col gap-2">
        {open.map(item => <CommentCard key={item.key} item={item} active={item.key === active} disabled={disabled} saving={busy === item.key} onActivate={() => onActivate(item.key)} onDecide={(decision, note) => comments.decide(item, decision, note)} />)}
      </div>
      {resolved.length > 0 && <details className="mt-4 text-sm">
        <summary className="min-h-11 cursor-pointer py-3 text-[13px] text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-8 md:py-1.5">Resolvidos ({resolved.length})</summary>
        <div className="mt-2 flex flex-col gap-2">
          {resolved.map(item => <div key={item.key} className="flex items-start gap-2 rounded-lg border p-3 text-[13px]">
            <span className="min-w-0 flex-1 break-words text-muted-foreground">{item.label}</span>
            <Button type="button" size="sm" variant="ghost" className="min-h-11 md:min-h-7" disabled={disabled} onClick={() => void comments.decide(item, item.note.trim() ? 'in_review' : 'pending', item.note)}><RotateCcw aria-hidden="true" />Reabrir</Button>
          </div>)}
        </div>
      </details>}
      {references.length > 0 && <details className="mt-4 text-sm"><summary className="min-h-11 cursor-pointer py-3 text-[13px] text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-8 md:py-1.5">Fontes do documento</summary><div className="mt-2 space-y-3">{references.map((reference, index) => <div key={reference.id ?? index} className="text-[13px]">
        <p>{reference.sourceLabel ?? reference.label ?? `Fonte ${index + 1}`}</p>
        {reference.locator && <p className="text-xs text-muted-foreground">{reference.locator}</p>}
        {reference.excerpt && <p className="mt-1 text-xs text-muted-foreground">{reference.excerpt}</p>}
      </div>)}</div></details>}
      {error && <div className="mt-3 flex flex-wrap items-center gap-2"><p role="alert" className="text-[13px] text-destructive">{error}</p><Button type="button" size="sm" variant="outline" className="min-h-11 md:min-h-8" disabled={!!busy} onClick={comments.retry}>Tentar novamente</Button></div>}
    </div>
    <div className="border-t p-3">
      <Button type="button" className="min-h-11 w-full md:min-h-9" disabled={disabled || replied === 0} onClick={() => void comments.send()}>
        {busy === 'send' && <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
        {replied > 0 ? `Enviar ${replied === 1 ? 'resposta' : `${replied} respostas`} ao Lume` : 'Enviar respostas ao Lume'}
      </Button>
      <p className="mt-2 text-xs text-muted-foreground">Responda cada comentário e envie todas as respostas de uma vez. O Lume ajusta o documento numa nova versão.</p>
    </div>
  </section>;
}

function CommentCard({ item, active, disabled, saving, onActivate, onDecide }: {
  item: HumanReviewItem; active: boolean; disabled: boolean; saving: boolean;
  onActivate(): void; onDecide(decision: Decision, note: string): Promise<boolean>;
}) {
  const [editing, setEditing] = useState(!item.note.trim());
  const [note, setNote] = useState(item.note);
  const href = item.source?.url ? sourceHref(item.source.url) : null;
  const status = item.decision === 'needs_adjustment' ? 'Enviado ao Lume' : isReplied(item) ? 'Respondido' : null;
  useEffect(() => { if (active) document.getElementById(`comment-${item.key}`)?.scrollIntoView({ block: 'nearest' }); }, [active, item.key]);
  async function reply() {
    if (await onDecide(note.trim() ? 'in_review' : 'pending', note.trim())) setEditing(!note.trim());
  }
  return <article id={`comment-${item.key}`} aria-label={item.label}
    className={cn('rounded-lg border bg-card text-sm transition-colors', active ? 'border-brand' : 'hover:border-border-strong')}>
    <button type="button" onClick={onActivate} aria-pressed={active} title={item.quote ? 'Mostrar no texto' : undefined}
      className="block w-full rounded-t-lg p-3 pb-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1 break-words font-medium">{item.label}</span>
        {status && <span className="shrink-0 text-xs text-muted-foreground">{status}</span>}
      </span>
      {item.quote && <span className="mt-1.5 line-clamp-2 border-l-2 border-brand/60 pl-2 text-xs text-muted-foreground">{item.quote}</span>}
      <span className="mt-1.5 block break-words text-[13px]">{item.automaticStatus}</span>
    </button>
    <div className="flex flex-col gap-2 px-3 pb-3">
      {item.excerpt && <details className="text-xs text-muted-foreground"><summary className="cursor-pointer py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring">Detalhes</summary><div className="mt-1 break-words"><Markdown text={item.excerpt} /></div></details>}
      {item.source && <p className="text-xs">{href ? <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{item.source.title || 'Abrir fonte'}<span className="sr-only"> (abre em nova aba)</span></a> : item.source.title}</p>}
      {editing ? <form className="flex flex-col gap-2" onSubmit={event => { event.preventDefault(); void reply(); }}>
        <label className="sr-only" htmlFor={`reply-${item.key}`}>Resposta ao comentário</label>
        <textarea id={`reply-${item.key}`} value={note} maxLength={2000} disabled={disabled} rows={2} placeholder="Responder: o que o Lume deve fazer aqui?"
          onChange={event => setNote(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void reply(); } }}
          className="min-h-11 w-full resize-y rounded-md border bg-background px-2.5 py-2 text-[13px] outline-none placeholder:text-subtle-foreground focus-visible:ring-2 focus-visible:ring-ring" />
        <div className="flex items-center justify-end gap-1">
          {item.note.trim() && <Button type="button" size="sm" variant="ghost" className="min-h-11 md:min-h-7" disabled={disabled} onClick={() => { setNote(item.note); setEditing(false); }}>Cancelar</Button>}
          <Button type="submit" size="sm" variant="outline" className="min-h-11 md:min-h-7" disabled={disabled || note.trim() === item.note.trim()}>{saving ? 'Salvando…' : 'Responder'}</Button>
        </div>
      </form> : <div className="rounded-md bg-muted px-2.5 py-2 text-[13px]">
        <p className="whitespace-pre-wrap break-words">{item.note}</p>
        {item.decision !== 'needs_adjustment' && <button type="button" disabled={disabled} onClick={() => setEditing(true)} className="mt-1 text-xs text-muted-foreground underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">Editar resposta</button>}
      </div>}
      <Button type="button" size="sm" variant="ghost" className="min-h-11 self-start md:min-h-7" disabled={disabled} onClick={() => void onDecide('confirmed', item.note)}>
        <Check aria-hidden="true" />Resolver
      </Button>
    </div>
  </article>;
}
