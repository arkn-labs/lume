"use client";

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Markdown } from '@/components/markdown';
import { sourceHref } from '@/lib/citations/labels';
import { humanReviewResponse, type HumanReviewItem } from '@/lib/document-human-review-contract';
import type { ArtifactReference } from './document-review';

const columns = [
  { decision: 'pending', label: 'Para revisão' },
  { decision: 'in_review', label: 'Em revisão' },
  { decision: 'confirmed', label: 'Revisado' },
] as const;
const columnFor = (item: HumanReviewItem) => item.decision === 'needs_adjustment' ? 'in_review' : item.decision;

export function HumanChecklist({ artifactId, version, dirty, refresh, references = [], onPendingChange }: {
  artifactId: string; version: number; dirty: boolean; refresh: boolean; references?: ArtifactReference[]; onPendingChange: (count: number) => void;
}) {
  const [items, setItems] = useState<HumanReviewItem[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/artifacts/${artifactId}/human-review`, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('Não foi possível carregar a revisão.');
      const data = humanReviewResponse.parse(await response.json());
      if (controller.signal.aborted) return;
      if (data.version !== version) throw new Error('O documento mudou. Reabra a versão atual.');
      setError(''); setItems(data.items); onPendingChange(data.items.filter(item => item.decision !== 'confirmed').length);
    }).catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Não foi possível carregar a revisão.'); });
    return () => controller.abort();
  }, [artifactId, version, refresh, onPendingChange, attempt]);

  async function save(item: HumanReviewItem, decision: HumanReviewItem['decision'], note: string) {
    setBusy(item.key); setError('');
    try {
      const response = await fetch(`/api/artifacts/${artifactId}/human-review`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ version, itemKey: item.key, decision, note, revision: item.revision }) });
      const body: unknown = await response.json();
      if (!response.ok) throw new Error(body && typeof body === 'object' && 'error' in body && typeof body.error === 'string' ? body.error : 'Não foi possível salvar a revisão.');
      const data = humanReviewResponse.parse(body);
      if (data.version !== version) throw new Error('O documento mudou. Reabra a versão atual.');
      setItems(data.items); onPendingChange(data.items.filter(row => row.decision !== 'confirmed').length);
      requestAnimationFrame(() => document.getElementById(`review-card-${item.key}`)?.focus());
      return true;
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível salvar.'); return false; }
    finally { setBusy(''); }
  }

  return <section aria-label="Quadro de revisão">
    {dirty && <p role="status" className="mb-4 text-sm text-muted-foreground">Salve as alterações para atualizar a revisão.</p>}
    {!items && !error && <div role="status" aria-label="Carregando revisão" className="grid gap-4 md:grid-cols-3">{columns.map(column => <div key={column.decision} className="h-44 rounded-lg bg-muted" />)}</div>}
    {items && <div className="grid gap-5 md:grid-cols-3">
      {columns.map(column => {
        const rows = items.filter(item => columnFor(item) === column.decision);
        return <section key={column.decision} aria-label={column.label} className="min-w-0">
          <h3 className="mb-3 flex items-center justify-between gap-2 text-sm font-medium">{column.label}<span className="text-xs font-normal text-muted-foreground">{rows.length}</span></h3>
          <div className="flex min-h-28 flex-col gap-2 rounded-lg bg-muted/50 p-2">
            {rows.map(item => <ReviewCard key={item.key} item={item} references={references} disabled={dirty || !!busy || refresh} saving={busy === item.key} error={error} onSave={(decision, note) => save(item, decision, note)} />)}
            {!rows.length && <p className="px-2 py-5 text-xs text-muted-foreground">Nenhum item.</p>}
          </div>
        </section>;
      })}
    </div>}
    {error && <div className="mt-3 flex flex-wrap items-center gap-3"><p role="alert" className="text-sm text-destructive">{error}</p><Button type="button" variant="outline" className="min-h-11" disabled={!!busy} onClick={() => setAttempt(value => value + 1)}>Tentar novamente</Button></div>}
  </section>;
}

function ReviewCard({ item, references, disabled, saving, error, onSave }: {
  item: HumanReviewItem; references: ArtifactReference[]; disabled: boolean; saving: boolean; error: string;
  onSave: (decision: HumanReviewItem['decision'], note: string) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const href = item.source?.url ? sourceHref(item.source.url) : null;
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><button id={`review-card-${item.key}`} type="button" className="min-h-11 w-full rounded-md border bg-card p-3 text-left text-sm transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span className="block break-words font-medium">{item.label}</span>
      <span className="mt-1 block line-clamp-2 text-xs text-muted-foreground">{item.automaticStatus}</span>
    </button></DialogTrigger>
    <DialogContent>
      <DialogHeader><DialogTitle>{item.label}</DialogTitle><DialogDescription>{item.automaticStatus}</DialogDescription></DialogHeader>
      {item.excerpt && <div className="break-words text-sm text-muted-foreground"><Markdown text={item.excerpt} /></div>}
      {item.source && <p className="text-sm">{href ? <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{item.source.title || 'Abrir fonte'}<span className="sr-only"> (abre em nova aba)</span></a> : item.source.title}</p>}
      {references.length > 0 && <details className="text-sm"><summary className="min-h-11 cursor-pointer py-3 focus-visible:ring-2 focus-visible:ring-ring">Fontes do documento</summary><div className="space-y-3">{references.map((reference, index) => <div key={reference.id ?? index}>
        <p>{reference.sourceLabel ?? reference.label ?? `Fonte ${index + 1}`}</p>
        {reference.locator && <p className="text-xs text-muted-foreground">{reference.locator}</p>}
        {reference.excerpt && <p className="mt-1 text-xs text-muted-foreground">{reference.excerpt}</p>}
      </div>)}</div></details>}
      <ReviewForm key={item.revision} item={item} disabled={disabled} saving={saving} onSave={async (decision, note) => { if (await onSave(decision, note)) setOpen(false); }} />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </DialogContent>
  </Dialog>;
}

function ReviewForm({ item, disabled, saving, onSave }: { item: HumanReviewItem; disabled: boolean; saving: boolean; onSave: (decision: HumanReviewItem['decision'], note: string) => Promise<void> }) {
  const [decision, setDecision] = useState(columnFor(item));
  const [note, setNote] = useState(item.note);
  return <form className="grid gap-4" onSubmit={event => { event.preventDefault(); void onSave(decision, note); }}>
    <label className="grid gap-1 text-sm">Status da revisão<select className="min-h-11 rounded-md border bg-background px-3" value={decision} disabled={disabled} onChange={event => setDecision(event.target.value === 'confirmed' ? 'confirmed' : event.target.value === 'in_review' ? 'in_review' : 'pending')}>
      {columns.map(column => <option key={column.decision} value={column.decision}>{column.label}</option>)}
    </select></label>
    <label className="grid gap-1 text-sm">Observações<textarea className="min-h-24 rounded-md border bg-background p-3" value={note} maxLength={2000} disabled={disabled} onChange={event => setNote(event.target.value)} /></label>
    <Button type="submit" className="min-h-11 justify-self-end" disabled={disabled || (decision === columnFor(item) && note === item.note)}>{saving ? 'Salvando…' : 'Salvar revisão'}</Button>
  </form>;
}
