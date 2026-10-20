'use client';

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import { Copy, FileText, Plus, Search } from 'lucide-react';
import { CanvasHeader, CanvasPage, CanvasRow } from '@/components/canvas/canvas-page';
import { CanvasMeta, useShell } from '@/components/shell/shell-context';
import { useCanvasActive, useCanvasRevision } from '@/components/lume/canvas-host';
import { BetaLabel } from '@/components/ads/beta-label';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  areaSchema, categorySchema, instanceResultSchema, modelResultSchema, modelsListSchema,
  petitionAreas, petitionCategories, type ModelRef, type ModelText, type ModelsList, type PetitionModel,
} from '@/lib/petition-models/contracts';

const areaOptions = Object.entries(petitionAreas).map(([value, label]) => ({ value, label }));
const categoryOptions = Object.entries(petitionCategories).map(([value, label]) => ({ value, label }));
const errorSchema = z.object({ error: z.string() });
const casesSchema = z.object({ cases: z.array(z.object({ id: z.string(), name: z.string() })) });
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

function ModelSelect({ id, label, value, options, onChange, disabled = false }: {
  id: string; label: string; value: string; options: readonly { value: string; label: string }[];
  onChange: (value: string) => void; disabled?: boolean;
}) {
  return <div className="grid min-w-0 gap-1.5">
    <Label htmlFor={id}>{label}</Label>
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
      <SelectContent>{options.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
    </Select>
  </div>;
}

type ListState = { kind: 'loading' } | { kind: 'error'; error: string } | { kind: 'ready'; data: ModelsList };

export function PetitionModelsLibrary() {
  const id = useId();
  const active = useCanvasActive();
  const canvasRevision = useCanvasRevision();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [source, setSource] = useState('all');
  const [area, setArea] = useState('all');
  const [category, setCategory] = useState('all');
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; value: ListState } | null>(null);
  const [more, setMore] = useState(false);
  const [moreError, setMoreError] = useState('');
  const [selected, setSelected] = useState<ModelRef | null>(null);
  const [editor, setEditor] = useState<{ kind: 'new' } | { kind: 'edit'; model: PetitionModel } | null>(null);
  const generation = useRef(0);
  const params = new URLSearchParams({ query: search, source });
  if (area !== 'all') params.set('area', area);
  if (category !== 'all') params.set('category', category);
  const queryString = params.toString();
  const listKey = JSON.stringify([queryString, revision, canvasRevision]);
  const state: ListState = loaded?.key === listKey ? loaded.value : { kind: 'loading' };

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    generation.current += 1;
    void request(`/api/petition-models?${queryString}`, modelsListSchema, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) { setLoaded({ key: listKey, value: { kind: 'ready', data } }); setMore(false); setMoreError(''); } })
      .catch(error => { if (!controller.signal.aborted) { setLoaded({ key: listKey, value: { kind: 'error', error: message(error) } }); setMore(false); } });
    return () => { controller.abort(); generation.current += 1; };
  }, [active, queryString, listKey]);

  async function loadMore() {
    if (state.kind !== 'ready' || !state.data.nextCursor || more) return;
    const current = generation.current;
    setMore(true);
    setMoreError('');
    try {
      const next = await request(`/api/petition-models?${queryString}&cursor=${encodeURIComponent(state.data.nextCursor)}`, modelsListSchema);
      if (generation.current === current) setLoaded(previous => previous?.key === listKey && previous.value.kind === 'ready'
        ? { key: listKey, value: { kind: 'ready', data: { items: [...previous.value.data.items, ...next.items], nextCursor: next.nextCursor } } } : previous);
    } catch (error) { if (generation.current === current) setMoreError(message(error)); }
    finally { if (generation.current === current) setMore(false); }
  }

  const changed = useCallback((model: PetitionModel) => {
    setEditor(null);
    setSelected({ kind: model.kind, id: model.id, version: model.version });
    setRevision(value => value + 1);
  }, []);

  return <CanvasPage className="md:gap-6">
    <CanvasMeta title="Modelos de petição" subject={{ kind: 'module', slug: 'petition-models', title: 'Modelos de petição' }} />
    <CanvasHeader eyebrow="Redação" title={<span className="inline-flex flex-wrap items-center gap-3">Modelos de petição<BetaLabel /></span>} actions={
      <Button className="min-h-11 md:min-h-8" onClick={() => setEditor({ kind: 'new' })}><Plus />Novo modelo</Button>
    } />
    <p className="text-[13.5px] text-muted-foreground">Bases originais para adaptação e seus próprios textos. Confira fatos, fundamentos e pedidos antes de usar. Seus modelos são pessoais.</p>
    <form className="grid gap-3" onSubmit={event => { event.preventDefault(); setSearch(query.trim()); setRevision(value => value + 1); }}>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-search`}>Buscar modelos</Label>
        <div className="flex min-w-0 gap-2">
          <Input id={`${id}-search`} type="search" value={query} onChange={event => setQuery(event.target.value)} maxLength={200} placeholder="Título ou descrição" className="h-11 min-w-0 flex-1 md:h-9" />
          <Button type="submit" variant="outline" className="min-h-11 md:min-h-9"><Search />Buscar</Button>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <ModelSelect id={`${id}-source`} label="Origem" value={source} onChange={setSource} options={[
          { value: 'all', label: 'Todos os modelos' }, { value: 'base', label: 'Bases para adaptação' }, { value: 'own', label: 'Meus modelos' },
        ]} />
        <ModelSelect id={`${id}-area`} label="Área" value={area} onChange={setArea} options={[{ value: 'all', label: 'Todas as áreas' }, ...areaOptions]} />
        <ModelSelect id={`${id}-category`} label="Tipo" value={category} onChange={setCategory} options={[{ value: 'all', label: 'Todos os tipos' }, ...categoryOptions]} />
      </div>
    </form>
    {state.kind === 'loading' && <div role="status" aria-label="Carregando modelos" className="grid gap-3">{[0, 1, 2].map(row => <div key={row} className="h-14 rounded-md bg-muted" />)}</div>}
    {state.kind === 'error' && <div className="grid justify-items-start gap-2"><p role="alert" className="text-sm text-muted-foreground">{state.error}</p><Button variant="outline" onClick={() => setRevision(value => value + 1)}>Tentar novamente</Button></div>}
    {state.kind === 'ready' && <>
      {state.data.items.length ? <div role="list" aria-label="Modelos de petição" className="grid gap-1">
        {state.data.items.map(model => <div role="listitem" key={`${model.kind}:${model.id}`}>
          <CanvasRow stacked icon={<FileText />} title={model.title} label={`Abrir modelo ${model.title}`}
            detail={`${model.kind === 'base' ? 'Base para adaptação' : 'Meu modelo'} · ${petitionAreas[model.area]} · ${petitionCategories[model.category]}`}
            onClick={() => setSelected({ kind: model.kind, id: model.id, version: model.version })} />
        </div>)}
      </div> : <p className="text-sm text-muted-foreground">Nenhum modelo para estes filtros.</p>}
      {moreError && <p role="alert" className="text-sm text-muted-foreground">{moreError}</p>}
      {state.data.nextCursor && <Button variant="outline" disabled={more} onClick={() => void loadMore()} className="min-h-11 self-start md:min-h-8">{more ? 'Carregando…' : moreError ? 'Tentar novamente' : 'Carregar mais modelos'}</Button>}
    </>}
    {selected && <ModelPreview key={`${selected.kind}:${selected.id}:${selected.version}`} modelRef={selected} onClose={() => setSelected(null)} onCopy={changed} onEdit={model => { setSelected(null); setEditor({ kind: 'edit', model }); }} />}
    {editor && <ModelEditor key={editor.kind === 'new' ? 'new' : editor.model.id} initial={editor.kind === 'edit' ? editor.model : undefined} onClose={() => setEditor(null)} onSaved={changed} />}
  </CanvasPage>;
}

function ModelPreview({ modelRef, onClose, onCopy, onEdit }: { modelRef: ModelRef; onClose: () => void; onCopy: (model: PetitionModel) => void; onEdit: (model: PetitionModel) => void }) {
  const id = useId();
  const shell = useShell();
  const router = useRouter();
  const [model, setModel] = useState<PetitionModel | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [caseId, setCaseId] = useState('none');
  const [cases, setCases] = useState<z.infer<typeof casesSchema>['cases']>([]);
  const [casesError, setCasesError] = useState('');
  const [casesLoading, setCasesLoading] = useState(true);
  const instance = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void request(`/api/petition-models/${modelRef.kind}/${encodeURIComponent(modelRef.id)}?version=${modelRef.version}`, modelResultSchema, { signal: controller.signal })
      .then(({ model: next }) => { if (!controller.signal.aborted) { setModel(next); setTitle(next.title); } })
      .catch(cause => { if (!controller.signal.aborted) setError(message(cause)); });
    return () => controller.abort();
  }, [modelRef.id, modelRef.kind, modelRef.version, revision]);

  useEffect(() => {
    const controller = new AbortController();
    void request('/api/vault/cases', casesSchema, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setCases(result.cases); })
      .catch(cause => { if (!controller.signal.aborted) setCasesError(message(cause)); })
      .finally(() => { if (!controller.signal.aborted) setCasesLoading(false); });
    return () => controller.abort();
  }, []);

  async function duplicate() {
    setBusy(true); setError('');
    try { onCopy((await request('/api/petition-models', modelResultSchema, json({ kind: 'copy', source: modelRef }))).model); }
    catch (cause) { setError(message(cause)); }
    finally { setBusy(false); }
  }

  async function instantiate(event: FormEvent) {
    event.preventDefault();
    if (!model) return;
    setBusy(true); setError('');
    const input = { model: modelRef, title: title.trim(), ...(caseId !== 'none' ? { caseId } : {}) };
    const signature = JSON.stringify(input);
    if (!instance.current || instance.current.signature !== signature) instance.current = { signature, key: crypto.randomUUID() };
    try {
      const result = await request('/api/petition-models/instantiate', instanceResultSchema, json({ ...input, requestKey: instance.current.key }));
      onClose();
      if (shell) shell.open(result.href, title.trim());
      else router.push(result.href);
    } catch (cause) { setError(message(cause)); }
    finally { setBusy(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
      <DialogHeader><DialogTitle>{model?.title ?? 'Modelo de petição'}</DialogTitle><DialogDescription>{model?.kind === 'base' ? 'Base original para adaptação. Revise o texto conforme o caso e as regras aplicáveis.' : 'Modelo pessoal. Cada documento criado recebe uma cópia independente.'}</DialogDescription></DialogHeader>
      {!model && !error && <div role="status" aria-label="Carregando modelo" className="h-48 rounded-md bg-muted" />}
      {error && <p role="alert" className="text-sm text-muted-foreground">{error}</p>}
      {!model && error && <Button variant="outline" onClick={() => { setError(''); setRevision(value => value + 1); }}>Tentar novamente</Button>}
      {model && <>
        <p className="text-sm text-muted-foreground">{model.description}</p>
        <div aria-label="Texto do modelo" className="max-h-[35dvh] overflow-y-auto whitespace-pre-wrap break-words rounded-md border p-4 text-sm leading-relaxed">{model.content}</div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy} onClick={() => void duplicate()} className="min-h-11 md:min-h-8"><Copy />Duplicar nos meus modelos</Button>
          {model.kind === 'own' && <Button variant="ghost" disabled={busy} onClick={() => onEdit(model)} className="min-h-11 md:min-h-8">Editar modelo</Button>}
        </div>
        <form onSubmit={event => void instantiate(event)} className="grid gap-4 border-t pt-4">
          <div className="grid gap-1.5"><Label htmlFor={`${id}-title`}>Título do documento</Label><Input id={`${id}-title`} value={title} onChange={event => setTitle(event.target.value)} required maxLength={200} disabled={busy} className="h-11 md:h-9" /></div>
          <ModelSelect id={`${id}-case`} label="Associar a um caso (opcional)" value={caseId} onChange={setCaseId} disabled={busy || casesLoading || !!casesError}
            options={[{ value: 'none', label: casesLoading ? 'Carregando casos…' : 'Sem associação' }, ...cases.map(item => ({ value: item.id, label: item.name }))]} />
          {casesError && <p className="text-sm text-muted-foreground">Não foi possível carregar os casos. Você pode criar um documento sem associação.</p>}
          <p className="text-xs text-muted-foreground">O documento será particular e abrirá no editor. O timbrado configurado será aplicado na exportação.</p>
          <DialogFooter><Button type="button" variant="outline" disabled={busy} onClick={onClose} className="min-h-11 md:min-h-8">Fechar</Button><Button type="submit" disabled={busy || !title.trim()} className="min-h-11 md:min-h-8">{busy ? 'Preparando…' : 'Criar documento'}</Button></DialogFooter>
        </form>
      </>}
    </DialogContent>
  </Dialog>;
}

function ModelEditor({ initial, onClose, onSaved }: { initial?: PetitionModel; onClose: () => void; onSaved: (model: PetitionModel) => void }) {
  const id = useId();
  const [text, setText] = useState<ModelText>(initial ?? { title: '', description: '', area: 'general', category: 'request', content: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const url = initial ? `/api/petition-models/own/${encodeURIComponent(initial.id)}` : '/api/petition-models';
      const input = initial ? { ...text, version: initial.version } : { kind: 'text', ...text };
      const result = await request(url, modelResultSchema, { ...json(input), method: initial ? 'PUT' : 'POST' });
      onSaved(result.model);
    } catch (cause) { setError(message(cause)); }
    finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
    <DialogHeader><DialogTitle>{initial ? 'Editar modelo' : 'Novo modelo'}</DialogTitle><DialogDescription>Escreva seu texto reutilizável e indique os campos a preencher entre colchetes. O conteúdo fica disponível apenas para você.</DialogDescription></DialogHeader>
    <form className="grid gap-4" onSubmit={event => void save(event)}>
      <fieldset disabled={busy} className="grid min-w-0 gap-4">
        <div className="grid gap-1.5"><Label htmlFor={`${id}-title`}>Título do modelo</Label><Input id={`${id}-title`} autoFocus value={text.title} required maxLength={200} onChange={event => setText(previous => ({ ...previous, title: event.target.value }))} className="h-11 md:h-9" /></div>
        <div className="grid gap-1.5"><Label htmlFor={`${id}-description`}>Descrição</Label><Input id={`${id}-description`} value={text.description} maxLength={1000} onChange={event => setText(previous => ({ ...previous, description: event.target.value }))} className="h-11 md:h-9" /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <ModelSelect id={`${id}-area`} label="Área do modelo" value={text.area} onChange={value => setText(previous => ({ ...previous, area: areaSchema.parse(value) }))} options={areaOptions} />
          <ModelSelect id={`${id}-category`} label="Tipo do modelo" value={text.category} onChange={value => setText(previous => ({ ...previous, category: categorySchema.parse(value) }))} options={categoryOptions} />
        </div>
        <div className="grid gap-1.5"><Label htmlFor={`${id}-content`}>Texto do modelo</Label><Textarea id={`${id}-content`} value={text.content} required maxLength={100_000} rows={12} className="min-h-56 text-sm leading-relaxed" placeholder="[Destinatário], [parte], [fatos]…" onChange={event => setText(previous => ({ ...previous, content: event.target.value }))} /></div>
      </fieldset>
      {error && <p role="alert" className="text-sm text-muted-foreground">{error}</p>}
      <DialogFooter><Button type="button" variant="outline" disabled={busy} onClick={onClose} className="min-h-11 md:min-h-8">Cancelar</Button><Button type="submit" disabled={busy || !text.title.trim() || !text.content.trim()} className="min-h-11 md:min-h-8">{busy ? 'Salvando…' : 'Salvar modelo'}</Button></DialogFooter>
    </form>
  </DialogContent></Dialog>;
}
