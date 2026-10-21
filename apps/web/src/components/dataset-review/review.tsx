'use client';

import { useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { CanvasHeader, CanvasPage } from '@/components/canvas/canvas-page';
import { CanvasMeta } from '@/components/shell/shell-context';
import { BetaLabel } from '@/components/ads/beta-label';
import { Button, buttonVariants } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  issueTagLabels, issueTagValues, listResponseSchema, saveResponseSchema,
  scoreFields, verdictLabels, verdictValues,
  type DatasetReviewList, type SavedReview, type SaveReviewInput,
} from '@/lib/dataset-review/contracts';

const errorSchema = z.object({ error: z.string() });
const message = (error: unknown) => error instanceof Error ? error.message : 'Não foi possível concluir. Tente novamente.';

async function request<T>(url: string, schema: z.ZodType<T>, init?: RequestInit) {
  const response = await fetch(url, { cache: 'no-store', ...init });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = errorSchema.safeParse(body);
    throw new Error(parsed.success ? parsed.data.error : 'Não foi possível concluir. Tente novamente.');
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new Error('Não foi possível carregar os dados. Tente novamente.');
  return parsed.data;
}
const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

function splitThink(text: string) {
  const trimmed = text.trim();
  if (trimmed.startsWith('<think>') && trimmed.includes('</think>')) {
    const [think, ...rest] = trimmed.slice('<think>'.length).split('</think>');
    return { think: think.trim(), body: rest.join('</think>').trim() };
  }
  return { think: '', body: text };
}

const emptyForm = (assistant: string): SaveReviewInput => ({
  exampleId: '', verdict: 'approved',
  scores: { legal: 3, fidelity: 3, structure: 3, writing: 3, usefulness: 3 },
  issueTags: [], thinkRating: 'adequate', confidence: 'high',
  correctedAssistant: assistant, comments: '',
});

export function DatasetReview() {
  const [data, setData] = useState<DatasetReviewList | null>(null);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [taskFilter, setTaskFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  useEffect(() => {
    const controller = new AbortController();
    void request('/api/dataset-review', listResponseSchema, { signal: controller.signal })
      .then(next => {
        if (controller.signal.aborted) return;
        setData(next);
        const reviewed = new Set(next.reviews.map(r => r.exampleId));
        const firstPending = next.examples.find(e => !reviewed.has(e.id)) ?? next.examples[0];
        if (firstPending) setSelectedId(firstPending.id);
      })
      .catch(cause => { if (!controller.signal.aborted) setError(message(cause)); });
    return () => { controller.abort(); };
  }, []);

  const reviewsById = useMemo(() => new Map((data?.reviews ?? []).map(r => [r.exampleId, r])), [data]);
  const selected = data?.examples.find(e => e.id === selectedId) ?? data?.examples[0];
  const existing: SavedReview | undefined = selected ? reviewsById.get(selected.id) : undefined;


  if (error) return <CanvasPage><CanvasMeta title="Revisão de exemplos" subject={{ kind: 'module', slug: 'dataset-review', title: 'Revisão de exemplos' }} />
    <p role="alert" className="text-sm text-muted-foreground">{error}</p></CanvasPage>;
  if (!data || !selected) return <CanvasPage><CanvasMeta title="Revisão de exemplos" subject={{ kind: 'module', slug: 'dataset-review', title: 'Revisão de exemplos' }} />
    <div role="status" aria-label="Carregando exemplos" className="grid gap-3">{[0, 1, 2].map(row => <div key={row} className="h-14 rounded-md bg-muted" />)}</div></CanvasPage>;

  const reviewedCount = data.reviews.length;
  const visible = data.examples.filter(e =>
    (taskFilter === 'all' || e.task === taskFilter) &&
    (statusFilter === 'all' || (statusFilter === 'pending' ? !reviewsById.has(e.id) : reviewsById.has(e.id))));
  const { think, body } = splitThink(selected.assistant);

  const allExamples = data.examples;
  const selectedIdNow = selected.id;
  function onSaved(review: SavedReview) {
    setData(prev => prev ? {
      ...prev,
      reviews: [...prev.reviews.filter(r => r.exampleId !== review.exampleId), review],
    } : prev);
    const pending = allExamples.find(e => e.id !== selectedIdNow && e.id !== review.exampleId && !reviewsById.has(e.id));
    if (pending) setSelectedId(pending.id);
  }

  return <CanvasPage className="md:gap-6">
    <CanvasMeta title="Revisão de exemplos" subject={{ kind: 'module', slug: 'dataset-review', title: 'Revisão de exemplos' }} />
    <CanvasHeader eyebrow="Qualidade do modelo" title={<span className="inline-flex flex-wrap items-center gap-3">Revisão de exemplos<BetaLabel /></span>} actions={
      <a className={buttonVariants({ variant: 'outline' })} href="/api/dataset-review?export=1">Baixar dataset corrigido</a>
    } />
    <p className="text-[13.5px] text-muted-foreground">
      Revisando como <strong>{data.reviewer.name}</strong> ({data.reviewer.email}){data.reviewer.officeName ? <> · {data.reviewer.officeName}</> : null}.
      {' '}{reviewedCount} de {data.examples.length} exemplos revisados por você. Sua identidade sai da sua sessão; nada disso é digitado aqui.
    </p>

    <div className="grid items-start gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
      <aside className="grid gap-3 lg:sticky lg:top-4">
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1.5"><Label htmlFor="dr-task">Tarefa</Label>
            <Select value={taskFilter} onValueChange={setTaskFilter}><SelectTrigger id="dr-task" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">Todas</SelectItem>{['GERAR', 'REVISAR', 'RESUMIR'].map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent></Select></div>
          <div className="grid gap-1.5"><Label htmlFor="dr-status">Status</Label>
            <Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger id="dr-status" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">Todos</SelectItem><SelectItem value="pending">Pendentes</SelectItem><SelectItem value="done">Revisados por mim</SelectItem></SelectContent></Select></div>
        </div>
        <div role="list" aria-label="Exemplos" className="grid max-h-[60vh] gap-1 overflow-auto pr-1">
          {visible.map(e => <button key={e.id} type="button" role="listitem" onClick={() => setSelectedId(e.id)}
            className={`rounded-md border px-3 py-2 text-left text-[13px] ${e.id === selected.id ? 'border-border-strong bg-selected' : 'border-border hover:bg-accent'}`}>
            <span className="font-medium">{reviewsById.has(e.id) ? '✓ ' : ''}{e.id}</span> · {e.task}
            <span className="block text-muted-foreground">{e.area} · {e.tipoPeca}</span>
          </button>)}
          {!visible.length && <p className="text-sm text-muted-foreground">Nenhum exemplo neste filtro.</p>}
        </div>
      </aside>

      <section className="grid min-w-0 gap-5">
        <div className="grid gap-1">
          <h2 className="text-[17px]">{selected.id} — {selected.tipoPeca}</h2>
          <p className="text-[13px] text-muted-foreground">Tarefa: {selected.task} · Área: {selected.area}{existing ? <> · Revisado por você ({verdictLabels[existing.verdict]})</> : ' · Pendente'}</p>
        </div>
        <div className="grid gap-2"><h3 className="text-[13px] font-medium">Prompt (user)</h3>
          <div className="rounded-md border border-border bg-card p-4 text-sm leading-relaxed whitespace-pre-wrap">{selected.user}</div></div>
        {think && <details className="rounded-md border border-border bg-muted/50 p-4">
          <summary className="cursor-pointer text-[13px] font-medium">Think (planejamento do modelo)</summary>
          <p className="pt-2 text-sm leading-relaxed whitespace-pre-wrap">{think}</p></details>}
        <div className="grid gap-2"><h3 className="text-[13px] font-medium">Saída esperada (assistant)</h3>
          <div className="rounded-md border border-border bg-card p-4 font-serif text-[15px] leading-[1.75] whitespace-pre-wrap">{body}</div></div>

        <ReviewForm key={`${selected.id}:${existing?.version ?? 0}`} example={selected} existing={existing} onSaved={onSaved} />
      </section>
    </div>
  </CanvasPage>;
}


function ReviewForm({ example, existing, onSaved }: {
  example: DatasetReviewList['examples'][number];
  existing?: SavedReview;
  onSaved: (review: SavedReview) => void;
}) {
  const [form, setForm] = useState<SaveReviewInput>(() => existing ? {
    exampleId: example.id, verdict: existing.verdict, scores: existing.scores,
    issueTags: existing.issueTags, thinkRating: existing.thinkRating, confidence: existing.confidence,
    correctedAssistant: existing.correctedAssistant || example.assistant, comments: existing.comments,
  } : { ...emptyForm(example.assistant), exampleId: example.id });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const set = (patch: Partial<SaveReviewInput>) => setForm(prev => ({ ...prev, ...patch }));

  async function save() {
    setSaving(true); setSaveError('');
    try {
      const result = await request('/api/dataset-review', saveResponseSchema, json({ ...form, exampleId: example.id }));
      onSaved(result.review);
    } catch (cause) { setSaveError(message(cause)); }
    finally { setSaving(false); }
  }

  return <form className="grid gap-4 border-t border-border pt-5" onSubmit={event => { event.preventDefault(); void save(); }}>
          <h3 className="text-[17px]">Sua avaliação</h3>
          <div className="grid gap-1.5"><Label htmlFor="dr-verdict">Veredito</Label>
            <Select value={form.verdict} onValueChange={value => set({ verdict: value as SaveReviewInput['verdict'] })}>
              <SelectTrigger id="dr-verdict" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{verdictValues.map(v => <SelectItem key={v} value={v}>{verdictLabels[v]}</SelectItem>)}</SelectContent></Select></div>

          <div className="grid gap-3 sm:grid-cols-2">
            {scoreFields.map(field => <div key={field.key} className="grid gap-1.5">
              <Label htmlFor={`dr-score-${field.key}`}>{field.label}: {form.scores[field.key]}/5</Label>
              <input id={`dr-score-${field.key}`} type="range" min={1} max={5} step={1} className="w-full accent-foreground"
                value={form.scores[field.key]}
                onChange={event => set({ scores: { ...form.scores, [field.key]: Number(event.target.value) } })} />
            </div>)}
          </div>

          <fieldset className="grid gap-2">
            <legend className="text-[13px] font-medium">Problemas encontrados</legend>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {issueTagValues.map(tag => <label key={tag} className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-4 accent-foreground" checked={form.issueTags.includes(tag)}
                  onChange={event => set({ issueTags: event.target.checked
                    ? [...form.issueTags, tag] : form.issueTags.filter(item => item !== tag) })} />
                {issueTagLabels[tag]}</label>)}
            </div>
          </fieldset>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5"><Label htmlFor="dr-think">O &lt;think&gt; está adequado?</Label>
              <Select value={form.thinkRating} onValueChange={value => set({ thinkRating: value as SaveReviewInput['thinkRating'] })}>
                <SelectTrigger id="dr-think" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="adequate">Adequado</SelectItem>
                  <SelectItem value="inadequate">Inadequado</SelectItem>
                  <SelectItem value="not_applicable">Não se aplica</SelectItem>
                </SelectContent></Select></div>
            <div className="grid gap-1.5"><Label htmlFor="dr-confidence">Sua confiança nesta avaliação</Label>
              <Select value={form.confidence} onValueChange={value => set({ confidence: value as SaveReviewInput['confidence'] })}>
                <SelectTrigger id="dr-confidence" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="high">Alta</SelectItem>
                  <SelectItem value="medium">Média</SelectItem>
                  <SelectItem value="low">Baixa</SelectItem>
                </SelectContent></Select></div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="dr-corrected">Saída corrigida (edite até virar a versão que você assinaria)</Label>
            <Textarea id="dr-corrected" rows={16} value={form.correctedAssistant}
              onChange={event => set({ correctedAssistant: event.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="dr-comments">Comentários (o que estava errado, o que mudou e por quê)</Label>
            <Textarea id="dr-comments" rows={4} value={form.comments} placeholder="Ex.: faltou pedido de tutela; artigo citado não consta do enunciado…"
              onChange={event => set({ comments: event.target.value })} />
          </div>

          {saveError && <p role="alert" className="text-sm text-destructive">{saveError}</p>}
          <div><Button type="submit" disabled={saving} className="min-h-11 md:min-h-9">{saving ? 'Salvando…' : 'Salvar revisão'}</Button></div>
        </form>;
}
