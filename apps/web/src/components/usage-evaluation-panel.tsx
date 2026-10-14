'use client';

import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';
import { Download, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { examplesResponse, kindLabels, reviewChoices, reviewSchema, type ExampleReview, type UsageExample } from '@/lib/usage-evaluation/contracts';

const filterSchema = z.enum(['all', 'memory', 'chronology', 'ranking']);
const errorResponse = z.object({ error: z.string() });
function date(value: string | null) {
  if (!value) return 'Data a confirmar';
  const parts = value.split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : parts.length === 2 ? `${parts[1]}/${parts[0]}` : value;
}
function reviewLabel(example: UsageExample) {
  const review = example.review;
  if (review.kind === 'pending') return '';
  return reviewChoices[example.kind].find(choice => choice.value === review.label)?.label ?? 'Exemplo fora do conjunto conferido.';
}

function Context({ example }: { example: UsageExample }) {
  switch (example.kind) {
    case 'memory': return <div className="space-y-2 text-sm"><p className="whitespace-pre-wrap break-words">{example.input.message}</p>
      <p className="text-muted-foreground">Isso é uma preferência para outras conversas ou vale só para este pedido?</p></div>;
    case 'chronology': return <div className="space-y-2 text-sm">
      <p>{example.input.event}</p><p className="font-medium">{date(example.observed.before)} → {date(example.observed.after)}</p>
      <blockquote className="break-words border-l-2 border-line pl-3 text-muted-foreground">{example.input.quote}</blockquote>
      <p className="break-words text-xs text-muted-foreground">Fonte: {example.input.sourceLabel}</p>
    </div>;
    case 'ranking': return <div className="space-y-2 text-sm">
      <p className="font-medium">{example.input.question}</p>
      {example.input.facts && <details><summary className="cursor-pointer text-muted-foreground">Fatos usados na pesquisa</summary><p className="mt-2 whitespace-pre-wrap break-words">{example.input.facts}</p></details>}
      <blockquote className="whitespace-pre-wrap break-words border-l-2 border-line pl-3 text-muted-foreground">{example.input.excerpt}</blockquote>
    </div>;
  }
}

export function UsageEvaluationPanel() {
  const [examples, setExamples] = useState<UsageExample[] | null>(null);
  const [filter, setFilter] = useState<z.infer<typeof filterSchema>>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try {
      const response = await fetch('/api/evaluation-examples', { cache: 'no-store' });
      if (!response.ok) throw new Error('Não foi possível carregar seus exemplos. Tente novamente.');
      setExamples(examplesResponse.parse(await response.json()).examples);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível carregar seus exemplos.'); }
  }, []);
  useEffect(() => { const controller = new AbortController();
    fetch('/api/evaluation-examples', { cache: 'no-store', signal: controller.signal })
      .then(async response => { if (!response.ok) throw new Error('Não foi possível carregar seus exemplos. Tente novamente.'); return examplesResponse.parse(await response.json()); })
      .then(data => setExamples(data.examples)).catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar seus exemplos. Tente novamente.'); });
    return () => controller.abort();
  }, []);

  async function review(example: UsageExample, label: ExampleReview['label']) {
    setBusy(example.id); setError('');
    try {
      const body = reviewSchema.parse({ id: example.id, kind: example.kind, inputDigest: example.inputDigest, version: example.review.version, label });
      const response = await fetch('/api/evaluation-examples', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!response.ok) { const message = errorResponse.safeParse(await response.json()); throw new Error(message.success ? message.data.error : 'Não foi possível salvar a conferência.'); }
      await load();
      setEditingId(null);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível salvar a conferência.'); }
    finally { setBusy(null); }
  }

  const visible = examples?.filter(example => filter === 'all' || example.kind === filter);
  return <div className="space-y-4">
    <p className="text-sm text-muted-foreground">Confira exemplos das suas conversas, documentos e pesquisas. Suas respostas formam um conjunto privado para avaliar o Lume neste escritório.</p>
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1 space-y-1"><Label htmlFor="evaluation-kind">Tipo de exemplo</Label>
        <select id="evaluation-kind" className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={filter}
          onChange={event => setFilter(filterSchema.parse(event.currentTarget.value))}>
          <option value="all">Todos</option>{Object.entries(kindLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <Button variant="outline" size="icon" className="size-11" aria-label="Atualizar exemplos" onClick={load} disabled={busy !== null}><RotateCw aria-hidden="true" /></Button>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {examples === null ? <p role="status" className="text-sm text-muted-foreground">Carregando seus exemplos…</p>
      : visible?.length === 0 ? <p className="text-sm text-muted-foreground">Seus exemplos aparecerão conforme você usar o Lume.</p>
        : <div className="divide-y border-y border-line">{visible?.map(example => <article key={example.id} data-evaluation-id={example.id} className="space-y-3 py-4">
          <div><p className="text-xs text-muted-foreground">{kindLabels[example.kind]} · {example.review.kind === 'pending' ? 'Para conferir' : example.review.label === 'skip' ? 'Sem conferência' : 'Conferido'}</p>
            <h3 className="mt-1 break-words text-sm font-medium">{example.title}</h3></div>
          <Context example={example} />
          {example.review.kind === 'pending' || editingId === example.id ? <div className="flex flex-wrap gap-2">
            {reviewChoices[example.kind].map(choice => <Button key={choice.value} data-review-label={choice.value} size="sm" className="h-11 md:h-8" variant="outline" disabled={busy !== null} onClick={() => review(example, choice.value)}>{choice.label}</Button>)}
            <Button size="sm" className="h-11 md:h-8" variant="ghost" disabled={busy !== null} onClick={() => review(example, 'skip')}>Não consigo conferir</Button>
          </div> : <div className="flex flex-wrap items-center gap-2"><p className="text-xs text-muted-foreground">{reviewLabel(example)}</p>
            <Button size="sm" className="h-11 md:h-8" variant="ghost" disabled={busy !== null} onClick={() => setEditingId(example.id)}>Alterar conferência</Button></div>}
        </article>)}</div>}
    <Button variant="outline" className="h-11 w-full" asChild><a href="/api/evaluation-examples?export=1" download><Download aria-hidden="true" />Baixar exemplos conferidos</a></Button>
  </div>;
}
