'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Hint } from '@/components/ui/tooltip';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import {
  issueTagLabels, issueTagValues, saveResponseSchema, scoreFields, verdictLabels,
  type DatasetExample, type SavedReview, type SaveReviewInput,
} from '@/lib/dataset-review/contracts';
import {
  approveVerdict, editStats, exampleTitle, initialReviewForm, shortcutFor, splitThink, taskLabels,
} from '@/lib/dataset-review/queue';
import { isTypingTarget, json, message, request } from './api';
import { StatusMark } from './review-queue';

type Mode = 'view' | 'edit' | 'reject';
export type Draft = { form: SaveReviewInput; mode: Mode; detailsOpen: boolean };

/** Uma tecla de atalho, só no computador. */
function Key({ children, onPrimary = false }: { children: ReactNode; onPrimary?: boolean }) {
  return <kbd aria-hidden="true" className={cn('ml-1 hidden rounded-sm px-1.5 py-px font-mono text-[11px] font-normal md:inline',
    onPrimary ? 'bg-primary-foreground/15 text-primary-foreground' : 'bg-muted text-muted-foreground')}>{children}</kbd>;
}

function Block({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return <section className="grid gap-2">
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-[13px] font-medium text-muted-foreground">{title}</h3>{action}</div>
    {children}
  </section>;
}

const quietButton = 'inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring max-md:min-h-11';

export function ReviewPanel({ example, existing, drafts, focusOnMount, onSaved }: {
  example: DatasetExample;
  existing?: SavedReview;
  /** Rascunhos não salvos por exemplo: sobrevivem a trocar de exemplo e voltar. */
  drafts: Map<string, Draft>;
  focusOnMount: boolean;
  onSaved: (review: SavedReview) => void;
}) {
  const draft = drafts.get(example.id);
  const [form, setForm] = useState<SaveReviewInput>(() => draft?.form ?? initialReviewForm(example, existing));
  const [mode, setMode] = useState<Mode>(() => draft?.mode ?? 'view');
  const [detailsOpen, setDetailsOpen] = useState(() => draft?.detailsOpen ?? false);
  const [promptOpen, setPromptOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const savedRef = useRef(false);
  const latest = useRef<Draft>({ form, mode, detailsOpen });
  const set = (patch: Partial<SaveReviewInput>) => setForm(prev => ({ ...prev, ...patch }));

  const { think } = splitThink(example.assistant);
  const edited = editStats(example.assistant, form.correctedAssistant);
  const promptLong = example.user.length > 360 || example.user.split('\n').length > 5;
  const title = exampleTitle(example);

  useEffect(() => { latest.current = { form, mode, detailsOpen }; });

  // Trocar de exemplo guarda o que está pela metade; salvar descarta o rascunho.
  useEffect(() => () => {
    const baseline = JSON.stringify(initialReviewForm(example, existing));
    const now = latest.current;
    if (!savedRef.current && (now.mode !== 'view' || JSON.stringify(now.form) !== baseline)) drafts.set(example.id, now);
    else drafts.delete(example.id);
  }, [drafts, example, existing]);

  useEffect(() => {
    const element = heading.current;
    if (!element) return;
    if (focusOnMount) element.focus({ preventScroll: true });
    if (element.getBoundingClientRect().top < 0) element.scrollIntoView({ block: 'start' });
  }, [focusOnMount]);

  async function save(verdict: SaveReviewInput['verdict']) {
    if (saving) return;
    setSaving(true); setSaveError('');
    try {
      const result = await request('/api/dataset-review', saveResponseSchema,
        json({ ...form, verdict, exampleId: example.id }));
      savedRef.current = true;
      onSaved(result.review);
    } catch (cause) { setSaveError(message(cause)); }
    finally { setSaving(false); }
  }

  const approve = () => void save(approveVerdict(example.assistant, form.correctedAssistant));
  const confirmReject = () => void save('rejected');
  const startReject = () => { setMode('reject'); setDetailsOpen(true); };
  const toggleEdit = () => {
    if (mode === 'edit') { setMode('view'); return; }
    setMode('edit');
  };
  const cancelMode = () => { setMode('view'); };

  const actions = { approve, confirmReject, startReject, toggleEdit, cancelMode };
  const actionsRef = useRef(actions);
  const modeRef = useRef(mode);
  useEffect(() => { actionsRef.current = actions; modeRef.current = mode; });
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const action = shortcutFor({ key: event.key, ctrlKey: event.ctrlKey, metaKey: event.metaKey, altKey: event.altKey, typing: isTypingTarget(event.target) });
      if (!action || event.repeat) return;
      const current = actionsRef.current;
      const currentMode = modeRef.current;
      if (action === 'save') { event.preventDefault(); if (currentMode === 'reject') current.confirmReject(); else current.approve(); }
      else if (action === 'approve' && currentMode !== 'reject') current.approve();
      else if (action === 'correct' && currentMode !== 'reject') current.toggleEdit();
      else if (action === 'reject' && currentMode !== 'reject') current.startReject();
      else if (action === 'details') setDetailsOpen(open => !open);
      else if (action === 'prompt') setPromptOpen(open => !open);
      else if (action === 'cancel' && currentMode !== 'view') current.cancelMode();
      else return;
      if (action !== 'save') event.preventDefault();
    }
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); };
  }, []);

  const status = existing ? verdictLabels[existing.verdict] : 'Pendente';
  const originalCard = <div className="max-h-[70dvh] overflow-auto rounded-lg border border-border bg-muted/40 p-4 font-serif text-[15px] leading-[1.75] whitespace-pre-wrap">{example.assistant}</div>;

  return <div className="grid min-w-0 gap-5">
    <header className="grid gap-1">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 ref={heading} tabIndex={-1} className="min-w-0 text-[22px] leading-tight tracking-[-0.015em] outline-none">{title}</h2>
        <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <StatusMark verdict={existing?.verdict} /><span aria-hidden="true">{status}</span>
        </span>
      </div>
      <p className="text-[13px] text-muted-foreground">{taskLabels[example.task]} · <span className="font-mono text-[12px]">{example.id}</span></p>
    </header>

    <Block title="Pedido ao modelo" action={promptLong && <button type="button" className={quietButton} aria-expanded={promptOpen}
      onClick={() => setPromptOpen(open => !open)}>
      {promptOpen ? <>Recolher<ChevronUp aria-hidden="true" className="size-3.5" /></> : <>Ver completo<ChevronDown aria-hidden="true" className="size-3.5" /></>}
    </button>}>
      <div className={cn('rounded-lg border border-border bg-card px-4 py-3 text-[13.5px] leading-relaxed whitespace-pre-wrap text-muted-foreground',
        promptLong && !promptOpen && 'line-clamp-4')}>{example.user}</div>
    </Block>

    {mode === 'edit' ? <Block title="Corrija a resposta"
      action={edited.changed && <button type="button" className={quietButton} onClick={() => set({ correctedAssistant: example.assistant })}>Restaurar original</button>}>
      <div className="grid gap-3 lg:grid-cols-2">
        <details className="rounded-lg border border-border lg:hidden">
          <summary className="min-h-11 cursor-pointer px-4 py-3 text-[13px] text-muted-foreground">Ver resposta original</summary>
          <div className="px-1 pb-1">{originalCard}</div>
        </details>
        <div className="hidden min-w-0 gap-1.5 lg:grid"><p className="text-xs text-muted-foreground">Original do modelo</p>{originalCard}</div>
        <div className="grid min-w-0 content-start gap-1.5">
          <Label htmlFor="dr-corrected" className="text-xs text-muted-foreground">Sua versão</Label>
          <Textarea id="dr-corrected" rows={18} value={form.correctedAssistant} className="min-h-[24rem] font-serif text-[15px] leading-[1.75] md:text-[15px]"
            onChange={event => set({ correctedAssistant: event.target.value })} />
          <p role="status" className="text-xs text-muted-foreground">
            {edited.changed ? `Alterado: cerca de ${edited.changedChars} caracteres.` : 'Nenhuma alteração ainda.'}
            {think && ' O planejamento entre <think> e </think> faz parte do texto.'}
          </p>
        </div>
      </div>
    </Block> : <>
      {think && <details className="rounded-lg border border-border bg-muted/40">
        <summary className="min-h-11 cursor-pointer px-4 py-3 text-[13px] text-muted-foreground">Planejamento do modelo</summary>
        <p className="px-4 pb-4 text-sm leading-relaxed whitespace-pre-wrap">{think}</p>
      </details>}
      <Block title={edited.changed ? 'Sua versão corrigida' : 'Resposta do modelo'}>
        <div className="rounded-lg border border-border bg-card p-4 font-serif text-[15px] leading-[1.75] whitespace-pre-wrap md:p-5">
          {splitThink(form.correctedAssistant).body}</div>
        {edited.changed && <details className="rounded-lg border border-border">
          <summary className="min-h-11 cursor-pointer px-4 py-3 text-[13px] text-muted-foreground">Ver resposta original do modelo</summary>
          <div className="px-1 pb-1">{originalCard}</div>
        </details>}
      </Block>
    </>}

    <section className="grid gap-3">
      <button type="button" className={cn(quietButton, 'justify-self-start')} aria-expanded={detailsOpen}
        onClick={() => setDetailsOpen(open => !open)}>
        {mode === 'reject' ? 'Motivo da reprovação' : 'Detalhes da avaliação (opcional)'}
        {detailsOpen ? <ChevronUp aria-hidden="true" className="size-3.5" /> : <ChevronDown aria-hidden="true" className="size-3.5" />}
        <Key>D</Key>
      </button>
      {detailsOpen && <div className="grid gap-5 rounded-lg border border-border bg-card p-4">
        <fieldset className="grid gap-2">
          <legend className="text-[13px] font-medium">O que estava errado?</legend>
          <div className="grid gap-1 sm:grid-cols-2">
            {issueTagValues.map(tag => <label key={tag} className="flex min-h-9 items-center gap-2 text-sm max-md:min-h-11">
              <input type="checkbox" className="size-4 accent-foreground" checked={form.issueTags.includes(tag)}
                onChange={event => set({ issueTags: event.target.checked
                  ? [...form.issueTags, tag] : form.issueTags.filter(item => item !== tag) })} />
              {issueTagLabels[tag]}</label>)}
          </div>
        </fieldset>
        <div className="grid gap-1.5">
          <Label htmlFor="dr-comments" className="text-xs text-muted-foreground">Comentário: o que mudou e por quê</Label>
          <Textarea id="dr-comments" rows={3} value={form.comments} placeholder="Ex.: faltou pedido de tutela; artigo citado não consta do enunciado…"
            onChange={event => set({ comments: event.target.value })} />
        </div>
        <fieldset className="grid gap-3">
          <legend className="text-[13px] font-medium">Notas de 1 a 5</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {scoreFields.map(field => <div key={field.key} className="grid gap-1.5">
              <Label htmlFor={`dr-score-${field.key}`} className="text-xs text-muted-foreground">{field.label}: {form.scores[field.key]}/5</Label>
              <input id={`dr-score-${field.key}`} type="range" min={1} max={5} step={1} className="h-6 w-full accent-foreground"
                value={form.scores[field.key]}
                onChange={event => set({ scores: { ...form.scores, [field.key]: Number(event.target.value) } })} />
            </div>)}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          {think && <div className="grid gap-1.5"><Label htmlFor="dr-think" className="text-xs text-muted-foreground">O planejamento do modelo está adequado?</Label>
            <Select value={form.thinkRating} onValueChange={value => set({ thinkRating: value as SaveReviewInput['thinkRating'] })}>
              <SelectTrigger id="dr-think" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="adequate">Adequado</SelectItem>
                <SelectItem value="inadequate">Inadequado</SelectItem>
                <SelectItem value="not_applicable">Não se aplica</SelectItem>
              </SelectContent></Select></div>}
          <div className="grid gap-1.5"><Label htmlFor="dr-confidence" className="text-xs text-muted-foreground">Sua confiança nesta avaliação</Label>
            <Select value={form.confidence} onValueChange={value => set({ confidence: value as SaveReviewInput['confidence'] })}>
              <SelectTrigger id="dr-confidence" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="high">Alta</SelectItem>
                <SelectItem value="medium">Média</SelectItem>
                <SelectItem value="low">Baixa</SelectItem>
              </SelectContent></Select></div>
        </div>
      </div>}
    </section>

    <div role="group" aria-label="Decisão" className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-10 grid gap-2 rounded-xl border border-border-strong bg-card p-2.5 shadow-[var(--shadow-float)] md:bottom-4">
      {saveError && <p role="alert" className="px-1.5 text-[13px] text-destructive">{saveError}</p>}
      <div className="flex items-center gap-3">
        <p className="hidden min-w-0 flex-1 truncate px-1.5 text-[12.5px] text-muted-foreground md:block">
          {mode === 'edit' ? (edited.changed ? `Correção: cerca de ${edited.changedChars} caracteres alterados.` : 'Edite a resposta ao lado e aprove.')
            : mode === 'reject' ? 'Marque o que estava errado e comente, se quiser.'
            : 'J e K trocam de exemplo. Cada decisão salva e abre o próximo pendente.'}
        </p>
        <div className="flex flex-1 gap-2 md:flex-none">
          {mode === 'reject' ? <>
            <Button type="button" variant="outline" disabled={saving} className="max-md:h-11 max-md:flex-1" onClick={cancelMode}>Voltar<Key>Esc</Key></Button>
            <Button type="button" variant="destructive" disabled={saving} className="max-md:h-11 max-md:flex-[2]" onClick={confirmReject}>
              {saving ? 'Salvando…' : 'Confirmar reprovação'}</Button>
          </> : <>
            <Button type="button" variant="destructive" disabled={saving} className="max-md:h-11 max-md:flex-1" onClick={startReject}>Reprovar<Key>R</Key></Button>
            <Hint label={mode === 'edit' ? 'Volta à resposta do modelo, sem perder o que você escreveu.' : 'Edite a resposta até virar a versão que você assinaria.'}>
              <Button type="button" variant="outline" disabled={saving} aria-pressed={mode === 'edit'} className="max-md:h-11 max-md:flex-1" onClick={toggleEdit}>
                {mode === 'edit' ? 'Ver texto' : 'Corrigir'}<Key>C</Key></Button>
            </Hint>
            <Button type="button" disabled={saving} className="max-md:h-11 max-md:flex-[1.5]" onClick={approve}>
              {saving ? 'Salvando…' : edited.changed ? 'Aprovar com correções' : 'Aprovar'}<Key onPrimary>A</Key></Button>
          </>}
        </div>
      </div>
    </div>
  </div>;
}
