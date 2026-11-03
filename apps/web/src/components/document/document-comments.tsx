"use client";

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ArrowCounterClockwiseIcon, CheckIcon, CircleNotchIcon, PencilSimpleIcon, TrashIcon } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Hint } from '@/components/ui/tooltip';
import { Markdown } from '@/components/markdown';
import { sourceHref } from '@k5/contracts/citations/labels';
import type { CitationReview } from '@k5/contracts/citations/types';
import { humanReviewResponse, type HumanReviewItem } from '@/lib/document-human-review-contract';
import { isOpen, isReplied, repliesMessage, sendState } from '@/lib/review-replies';
import { cn } from '@/lib/utils';

export type StoredCitations = { review: (CitationReview & { artifactVersion: number }) | null; version: number };
export type ArtifactReference = { id?: string; sourceLabel?: string; label?: string; locator?: string; excerpt?: string };
export type ValidationIssue = string | { title?: string; reason?: string; details?: string; message?: string; text?: string; quote?: string };

type Decision = HumanReviewItem['decision'];
export type ReviewComments = {
  items: HumanReviewItem[] | null;
  error: string;
  busy: string;
  open: HumanReviewItem[];
  retry(): void;
  decide(item: HumanReviewItem, decision: Decision, note: string): Promise<boolean>;
  /** The person's own comments on a passage. */
  add(quote: string, body: string): Promise<void>;
  edit(item: HumanReviewItem, body: string): Promise<boolean>;
  remove(item: HumanReviewItem): Promise<boolean>;
  send(): Promise<void>;
};

async function reviewBody(response: Response, fallback: string) {
  const body: unknown = await response.json();
  if (!response.ok) throw new Error(body && typeof body === 'object' && 'error' in body && typeof body.error === 'string' ? body.error : fallback);
  return humanReviewResponse.parse(body);
}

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
    const data = await reviewBody(response, 'Não foi possível salvar o comentário.');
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

  // A person's comment belongs to the document, not to a version, so a newer version answering is fine.
  const comment = useCallback(async (busyKey: string, path: string, init: RequestInit, fallback: string) => {
    setBusy(busyKey); setError('');
    try {
      const data = await reviewBody(await fetch(`/api/artifacts/${artifactId}/comments${path}`, { ...init, headers: { 'content-type': 'application/json' } }), fallback);
      if (data.version === version) setItems(data.items); else setAttempt(value => value + 1);
      return true;
    } catch (failure) { setError(failure instanceof Error ? failure.message : fallback); return false; }
    finally { setBusy(''); }
  }, [artifactId, version]);
  const add = useCallback(async (quote: string, body: string) => {
    const saved = await comment('add', '', { method: 'POST', body: JSON.stringify({ quote, body }) }, 'Não foi possível comentar.');
    if (!saved) throw new Error('Não foi possível comentar.');
  }, [comment]);
  const edit = useCallback((item: HumanReviewItem, body: string) =>
    comment(item.key, `/${encodeURIComponent(item.commentId ?? '')}`, { method: 'PATCH', body: JSON.stringify({ body }) }, 'Não foi possível salvar o comentário.'), [comment]);
  const remove = useCallback((item: HumanReviewItem) =>
    comment(item.key, `/${encodeURIComponent(item.commentId ?? '')}`, { method: 'DELETE' }, 'Não foi possível excluir o comentário.'), [comment]);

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

  return { items, error, busy, open: items?.filter(isOpen) ?? [], retry: () => setAttempt(value => value + 1), decide, add, edit, remove, send };
}

/** The comments beside the text: one card per open point, the resolved ones folded below. */
export function DocumentComments({ comments, dirty, rechecking, onRecheck, active, onActivate, references, citations }: {
  comments: ReviewComments; dirty: boolean; rechecking: boolean; onRecheck(): void;
  active: string | null; onActivate(key: string): void; references: ArtifactReference[];
  /** The checked citations, shown at the top of the column. */
  citations?: ReactNode;
}) {
  const { items, error, busy, open } = comments;
  const resolved = items?.filter(item => !isOpen(item)) ?? [];
  const send = sendState(items);
  const disabled = dirty || !!busy || rechecking;
  return <section aria-label="Comentários" className="flex min-h-0 flex-1 flex-col">
    <div className="px-4 pt-4 pb-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium">Comentários{open.length > 0 && <span className="ml-1.5 font-mono text-xs font-normal text-muted-foreground">{open.length}</span>}</h2>
        <Button type="button" size="sm" className="md:min-h-8" disabled={disabled || send.count === 0} aria-describedby="document-comments-send" onClick={() => void comments.send()}>
          {busy === 'send' && <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          {send.count > 0 ? `Enviar ${send.count} ao Lume` : 'Enviar ao Lume'}
        </Button>
      </div>
      <p id="document-comments-send" className="mt-1.5 text-xs text-muted-foreground">{send.reason ?? 'O Lume ajusta o documento numa nova versão, comentário por comentário.'}</p>
    </div>
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
      {citations}
      {dirty && <p role="status" className="mb-3 text-xs text-muted-foreground">Salvando o documento antes de responder…</p>}
      {!items && !error && <div role="status" aria-label="Carregando comentários" className="flex flex-col gap-2">{[0, 1, 2].map(index => <div key={index} className="h-24 rounded-lg bg-muted" />)}</div>}
      {items && open.length === 0 && <p className="py-6 text-[13px] text-muted-foreground">Nenhum comentário aberto. Selecione um trecho do texto e escolha “Comentar”. O Lume também comenta aqui os pontos que pedem conferência e as citações que a fonte não sustenta.</p>}
      <div className="flex flex-col gap-2">
        {open.map(item => <CommentCard key={item.key} item={item} active={item.key === active} disabled={disabled} saving={busy === item.key} onActivate={() => onActivate(item.key)} onDecide={(decision, note) => comments.decide(item, decision, note)}
          onEdit={(body) => comments.edit(item, body)} onRemove={() => comments.remove(item)} />)}
      </div>
      {resolved.length > 0 && <details className="mt-4 text-sm">
        <summary className="min-h-11 cursor-pointer py-3 text-[13px] text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-8 md:py-1.5">Resolvidos ({resolved.length})</summary>
        <div className="mt-2 flex flex-col gap-2">
          {resolved.map(item => <div key={item.key} className="flex items-start gap-2 rounded-lg border p-3 text-[13px]">
            <span className="min-w-0 flex-1 break-words text-muted-foreground">{item.origin === 'person' ? item.note : item.label}</span>
            <Button type="button" size="sm" variant="ghost" className="md:min-h-7" disabled={disabled} onClick={() => void comments.decide(item, item.origin !== 'person' && item.note.trim() ? 'in_review' : 'pending', item.note)}><ArrowCounterClockwiseIcon aria-hidden="true" />Reabrir</Button>
          </div>)}
        </div>
      </details>}
      <details className="mt-4 text-sm">
        <summary className="min-h-11 cursor-pointer py-3 text-[13px] text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-8 md:py-1.5">Fontes e citações</summary>
        <div className="mt-2 space-y-3">
          <div className="flex flex-col items-start gap-1">
            <p className="text-xs text-muted-foreground">O Lume confere as citações a cada versão que escreve. Confira de novo depois de editar o texto.</p>
            <Hint label="Salva o documento e confere de novo se as fontes sustentam as citações. As que não sustentam viram comentários." side="bottom" align="start">
              <Button type="button" size="sm" variant="outline" className="md:min-h-8" disabled={disabled} onClick={onRecheck}>
                {rechecking && <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}Conferir citações
              </Button>
            </Hint>
          </div>
          {references.map((reference, index) => <div key={reference.id ?? index} className="text-[13px]">
            <p>{reference.sourceLabel ?? reference.label ?? `Fonte ${index + 1}`}</p>
            {reference.locator && <p className="text-xs text-muted-foreground">{reference.locator}</p>}
            {reference.excerpt && <p className="mt-1 text-xs text-muted-foreground">{reference.excerpt}</p>}
          </div>)}
        </div>
      </details>
      {error && <div className="mt-3 flex flex-wrap items-center gap-2"><p role="alert" className="text-[13px] text-destructive">{error}</p><Button type="button" size="sm" variant="outline" className="md:min-h-8" disabled={!!busy} onClick={comments.retry}>Tentar novamente</Button></div>}
    </div>
  </section>;
}

function CommentCard({ item, active, disabled, saving, onActivate, onDecide, onEdit, onRemove }: {
  item: HumanReviewItem; active: boolean; disabled: boolean; saving: boolean;
  onActivate(): void; onDecide(decision: Decision, note: string): Promise<boolean>;
  onEdit(body: string): Promise<boolean>; onRemove(): Promise<boolean>;
}) {
  useEffect(() => { if (active) document.getElementById(`comment-${item.key}`)?.scrollIntoView({ block: 'nearest' }); }, [active, item.key]);
  if (item.origin === 'person') return <OwnCommentCard item={item} active={active} disabled={disabled} saving={saving} onActivate={onActivate} onDecide={onDecide} onEdit={onEdit} onRemove={onRemove} />;
  return <ReviewCommentCard item={item} active={active} disabled={disabled} saving={saving} onActivate={onActivate} onDecide={onDecide} />;
}

const cardClass = (active: boolean) => cn('rounded-lg border bg-card text-sm transition-colors duration-150 ease-(--ease)', active ? 'border-brand' : 'hover:border-border-strong');
const RESOLVE_HINT = 'Marca o comentário como resolvido. Ele fica em “Resolvidos” e você pode reabrir.';
const headClass = 'block w-full rounded-t-lg p-3 pb-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset';
const fieldClass = 'min-h-11 w-full resize-y rounded-md border bg-background px-2.5 py-2 text-[13px] outline-none placeholder:text-subtle-foreground focus-visible:ring-2 focus-visible:ring-ring';

/** The person's own comment: what they want changed in the passage, theirs to edit or delete. */
function OwnCommentCard({ item, active, disabled, saving, onActivate, onDecide, onEdit, onRemove }: {
  item: HumanReviewItem; active: boolean; disabled: boolean; saving: boolean;
  onActivate(): void; onDecide(decision: Decision, note: string): Promise<boolean>;
  onEdit(body: string): Promise<boolean>; onRemove(): Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(item.note);
  const sent = item.decision === 'needs_adjustment';
  async function submit() { if (body.trim() && await onEdit(body.trim())) setEditing(false); }
  function cancel() { setBody(item.note); setEditing(false); }
  return <article id={`comment-${item.key}`} aria-label={`Seu comentário: ${item.note}`} className={cardClass(active)}>
    <Hint label="Mostrar no texto" side="left"><button type="button" onClick={onActivate} aria-pressed={active} className={headClass}>
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1 font-medium">Seu comentário</span>
        {sent && <span className="shrink-0 text-xs text-muted-foreground">Enviado ao Lume</span>}
      </span>
      {item.quote && <span className="mt-1.5 line-clamp-2 border-l-2 border-brand/60 pl-2 text-xs text-muted-foreground">{item.quote}</span>}
      {!editing && <span className="mt-1.5 block whitespace-pre-wrap break-words text-[13px]">{item.note}</span>}
    </button></Hint>
    <div className="flex flex-col gap-2 px-3 pb-3">
      {editing && <form className="flex flex-col gap-2" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <label className="sr-only" htmlFor={`own-${item.key}`}>Comentário</label>
        <textarea id={`own-${item.key}`} autoFocus value={body} maxLength={2000} disabled={disabled} rows={2} className={fieldClass}
          onChange={event => setBody(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void submit(); }
            if (event.key === 'Escape') { event.preventDefault(); cancel(); }
          }} />
        <div className="flex items-center justify-end gap-1">
          <Button type="button" size="sm" variant="ghost" className="md:min-h-7" disabled={disabled} onClick={cancel}>Cancelar</Button>
          <Button type="submit" size="sm" variant="outline" className="md:min-h-7" disabled={disabled || !body.trim() || body.trim() === item.note}>{saving ? 'Salvando…' : 'Salvar'}</Button>
        </div>
      </form>}
      {!editing && <div className="flex flex-wrap items-center gap-1">
        <Hint label={RESOLVE_HINT}><Button type="button" size="sm" variant="ghost" className="md:min-h-7" disabled={disabled} onClick={() => void onDecide('confirmed', item.note)}><CheckIcon aria-hidden="true" />Resolver</Button></Hint>
        {!sent && <Button type="button" size="sm" variant="ghost" className="md:min-h-7" disabled={disabled} onClick={() => setEditing(true)}><PencilSimpleIcon aria-hidden="true" />Editar</Button>}
        <Button type="button" size="sm" variant="ghost" className="text-muted-foreground md:min-h-7" disabled={disabled} onClick={() => void onRemove()}><TrashIcon aria-hidden="true" />Excluir</Button>
      </div>}
    </div>
  </article>;
}

/** A point the Lume or the citation check raised, which the person answers. */
function ReviewCommentCard({ item, active, disabled, saving, onActivate, onDecide }: {
  item: HumanReviewItem; active: boolean; disabled: boolean; saving: boolean;
  onActivate(): void; onDecide(decision: Decision, note: string): Promise<boolean>;
}) {
  const [editing, setEditing] = useState(!item.note.trim());
  const [note, setNote] = useState(item.note);
  const href = item.source?.url ? sourceHref(item.source.url) : null;
  const status = item.decision === 'needs_adjustment' ? 'Enviado ao Lume' : isReplied(item) ? 'Respondido' : null;
  async function reply() {
    if (await onDecide(note.trim() ? 'in_review' : 'pending', note.trim())) setEditing(!note.trim());
  }
  return <article id={`comment-${item.key}`} aria-label={item.label} className={cardClass(active)}>
    <Hint label={item.quote ? 'Mostrar no texto' : undefined} side="left"><button type="button" onClick={onActivate} aria-pressed={active} className={headClass}>
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1 break-words font-medium">{item.label}</span>
        {status && <span className="shrink-0 text-xs text-muted-foreground">{status}</span>}
      </span>
      {item.quote && <span className="mt-1.5 line-clamp-2 border-l-2 border-brand/60 pl-2 text-xs text-muted-foreground">{item.quote}</span>}
      <span className="mt-1.5 block break-words text-[13px]">{item.automaticStatus}</span>
    </button></Hint>
    <div className="flex flex-col gap-2 px-3 pb-3">
      {item.excerpt && <details className="text-xs text-muted-foreground"><summary className="cursor-pointer py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring">Detalhes</summary><div className="mt-1 break-words"><Markdown text={item.excerpt} /></div></details>}
      {item.source && <p className="text-xs">{href ? <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{item.source.title || 'Abrir fonte'}<span className="sr-only"> (abre em nova aba)</span></a> : item.source.title}</p>}
      {editing ? <form className="flex flex-col gap-2" onSubmit={event => { event.preventDefault(); void reply(); }}>
        <label className="sr-only" htmlFor={`reply-${item.key}`}>Resposta ao comentário</label>
        <textarea id={`reply-${item.key}`} value={note} maxLength={2000} disabled={disabled} rows={2} placeholder="Responder: o que o Lume deve fazer aqui?"
          onChange={event => setNote(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void reply(); } }}
          className={fieldClass} />
        <div className="flex items-center justify-end gap-1">
          {item.note.trim() && <Button type="button" size="sm" variant="ghost" className="md:min-h-7" disabled={disabled} onClick={() => { setNote(item.note); setEditing(false); }}>Cancelar</Button>}
          <Button type="submit" size="sm" variant="outline" className="md:min-h-7" disabled={disabled || note.trim() === item.note.trim()}>{saving ? 'Salvando…' : 'Responder'}</Button>
        </div>
      </form> : <div className="rounded-md bg-muted px-2.5 py-2 text-[13px]">
        <p className="whitespace-pre-wrap break-words">{item.note}</p>
        {item.decision !== 'needs_adjustment' && <button type="button" disabled={disabled} onClick={() => setEditing(true)} className="mt-1 text-xs text-muted-foreground underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">Editar resposta</button>}
      </div>}
      <Hint label={RESOLVE_HINT} align="start">
        <Button type="button" size="sm" variant="ghost" className="self-start md:min-h-7" disabled={disabled} onClick={() => void onDecide('confirmed', item.note)}>
          <CheckIcon aria-hidden="true" />Resolver
        </Button>
      </Hint>
    </div>
  </article>;
}
