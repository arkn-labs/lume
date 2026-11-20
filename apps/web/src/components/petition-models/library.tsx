'use client';

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import { CopyIcon, FileTextIcon, ListBulletsIcon, NotePencilIcon, PlusIcon, SquaresFourIcon } from '@/components/ui/icons';
import { CanvasPage, CanvasRow, viewTitle } from '@/components/canvas/canvas-page';
import { FilterMenu, SearchField } from '@/components/agenda-filters';
import { sectionTab, sectionTabRow } from '@/components/section-tabs';
import { CanvasMeta, useShell } from '@/components/shell/shell-context';
import { useCanvasActive } from '@/components/lume/canvas-host';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { WORKSPACE_KEY } from '@/lib/query/workspace-query';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useViewPreference, type ItemView } from '@/components/ui/view-toggle';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  areaSchema, categorySchema, instanceResultSchema, modelResultSchema, modelsListSchema,
  petitionAreas, petitionCategories, type ModelRef, type ModelText, type ModelsList, type PetitionModel,
} from '@/lib/petition-models/contracts';
import { cn } from '@/lib/utils';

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
type Source = 'all' | 'base' | 'own';

const sourceTabs: readonly { value: Source; label: string }[] = [
  { value: 'all', label: 'Todos' }, { value: 'base', label: 'Bases' }, { value: 'own', label: 'Meus modelos' },
];
const modelState = (model: ModelsList['items'][number]) => model.kind === 'base' ? 'Base para adaptar' : 'Meu modelo';
const modelDetail = (model: ModelsList['items'][number]) => `${modelState(model)}, ${petitionAreas[model.area]}, ${petitionCategories[model.category]}`;
const modelGrid = 'grid grid-cols-2 gap-x-3.5 gap-y-[22px] sm:grid-cols-[repeat(auto-fill,minmax(160px,1fr))]';
const viewOptions = [
  { value: 'grid', label: 'Ver em cartões', Icon: SquaresFourIcon },
  { value: 'list', label: 'Ver em lista', Icon: ListBulletsIcon },
] as const;

export function PetitionModelsLibrary() {
  const active = useCanvasActive();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [source, setSource] = useState<Source>('all');
  const [area, setArea] = useState('all');
  const [category, setCategory] = useState('all');
  const [view, setView] = useViewPreference('petition-models', 'grid');
  const [selected, setSelected] = useState<ModelRef | null>(null);
  const [editor, setEditor] = useState<{ kind: 'new' } | { kind: 'edit'; model: PetitionModel } | null>(null);
  // The library searches as the person types, a moment after the last key.
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);
  const params = new URLSearchParams({ query: search, source });
  if (area !== 'all') params.set('area', area);
  if (category !== 'all') params.set('category', category);
  const queryString = params.toString();
  // Pages of the library by cursor, cached per filter: returning to a filter shows its models at once.
  const list = useInfiniteQuery({
    queryKey: [...WORKSPACE_KEY, 'petition-models', queryString],
    queryFn: ({ pageParam, signal }) => request(`/api/petition-models?${queryString}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`, modelsListSchema, { signal }),
    initialPageParam: null as string | null,
    getNextPageParam: last => last.nextCursor ?? undefined,
    enabled: active,
    placeholderData: keepPreviousData,
  });
  const state: ListState = list.data
    ? { kind: 'ready', data: { items: list.data.pages.flatMap(page => page.items), nextCursor: list.data.pages.at(-1)?.nextCursor ?? null } }
    : list.error ? { kind: 'error', error: message(list.error) } : { kind: 'loading' };
  const more = list.isFetchingNextPage;
  const moreError = list.isFetchNextPageError ? message(list.error) : '';
  async function loadMore() {
    if (state.kind !== 'ready' || !state.data.nextCursor || more) return;
    await list.fetchNextPage();
  }

  const changed = useCallback((model: PetitionModel) => {
    setEditor(null);
    setSelected({ kind: model.kind, id: model.id, version: model.version });
  }, []);
  const open = (model: ModelsList['items'][number]) => setSelected({ kind: model.kind, id: model.id, version: model.version });
  const filtered = search !== '' || area !== 'all' || category !== 'all';

  return <CanvasPage width="wide" className="md:gap-5 md:pt-9">
    <CanvasMeta title="Modelos de petição" subject={{ kind: 'module', slug: 'petition-models', title: 'Modelos de petição' }} />
    <header className="flex items-center gap-3">
      <h1 className={cn(viewTitle, 'min-w-0 flex-1')}>Modelos de petição</h1>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button aria-label="Novo" className="max-md:size-11 max-md:rounded-full max-md:p-0"><PlusIcon aria-hidden="true" className="size-3.5 max-md:size-4" /><span className="max-md:hidden">Novo</span></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setEditor({ kind: 'new' })}><NotePencilIcon aria-hidden="true" />Novo modelo</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>

    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 shadow-[inset_0_-1px_0_var(--border)] max-sm:flex-col-reverse max-sm:items-stretch max-sm:shadow-none">
        <div role="group" aria-label="Origem dos modelos" className={cn(sectionTabRow, 'min-w-0 flex-1 shadow-none max-sm:shadow-[inset_0_-1px_0_var(--border)]')}>
          {sourceTabs.map(tab => <button key={tab.value} type="button" aria-pressed={source === tab.value} onClick={() => setSource(tab.value)} className={sectionTab(source === tab.value)}>{tab.label}</button>)}
        </div>
        <div className="flex shrink-0 items-center justify-end gap-2 pb-1.5 max-sm:pb-0">
          <SearchField label="Procurar aqui" value={query} onChange={value => setQuery(value.slice(0, 200))} className="max-sm:flex-1 md:w-52" />
        </div>
      </div>
      <div className="-ml-2.5 flex flex-wrap items-center gap-1">
        <FilterMenu quiet label="Área" value={area} onChange={setArea} options={[{ value: 'all', label: 'Todas as áreas' }, ...areaOptions]} />
        <FilterMenu quiet label="Tipo" value={category} onChange={setCategory} options={[{ value: 'all', label: 'Todos os tipos' }, ...categoryOptions]} />
        <QuietViewToggle view={view} onChange={setView} />
      </div>
    </div>

    {state.kind === 'loading' && <div role="status" aria-label="Carregando modelos" className={view === 'grid' ? modelGrid : 'grid gap-3'}>
      {[0, 1, 2].map(row => <div key={row} className={view === 'grid' ? 'aspect-[4/5] rounded-[18px] bg-muted' : 'h-14 rounded-md bg-muted'} />)}
    </div>}
    {state.kind === 'error' && <div className="grid justify-items-start gap-2"><p role="alert" className="text-sm text-muted-foreground">{state.error}</p><Button variant="outline" onClick={() => void list.refetch()}>Tentar novamente</Button></div>}
    {state.kind === 'ready' && <>
      {!state.data.items.length ? <p className="text-sm text-muted-foreground">{filtered
        ? 'Nenhum modelo para estes filtros.'
        : source === 'own' ? 'Crie um modelo em Novo. Só você o vê.' : 'Nenhum modelo ainda.'}</p>
        : view === 'grid' ? <div role="list" aria-label="Modelos de petição" className={modelGrid}>
          {state.data.items.map(model => <ModelCard key={`${model.kind}:${model.id}`} title={model.title} state={modelState(model)} onOpen={() => open(model)} />)}
        </div>
        : <div role="list" aria-label="Modelos de petição" className="grid gap-1">
          {state.data.items.map(model => <div role="listitem" key={`${model.kind}:${model.id}`}>
            <CanvasRow stacked icon={<FileTextIcon />} title={model.title} label={`Abrir modelo ${model.title}`} detail={modelDetail(model)} onClick={() => open(model)} />
          </div>)}
        </div>}
      {moreError && <p role="alert" className="text-sm text-muted-foreground">{moreError}</p>}
      {state.data.nextCursor && <Button variant="outline" disabled={more} onClick={() => void loadMore()} className="self-start md:min-h-8">{more ? 'Carregando…' : moreError ? 'Tentar novamente' : 'Carregar mais modelos'}</Button>}
    </>}
    {selected && <ModelPreview key={`${selected.kind}:${selected.id}:${selected.version}`} modelRef={selected} onClose={() => setSelected(null)} onCopy={changed} onEdit={model => { setSelected(null); setEditor({ kind: 'edit', model }); }} />}
    {editor && <ModelEditor key={editor.kind === 'new' ? 'new' : editor.model.id} initial={editor.kind === 'edit' ? editor.model : undefined} onClose={() => setEditor(null)} onSaved={changed} />}
  </CanvasPage>;
}

/** The cards or rows switch, quiet at the end of the filter line: the chosen one in the ink, on the selected fill. */
function QuietViewToggle({ view, onChange }: { view: ItemView; onChange: (view: ItemView) => void }) {
  return <div role="group" aria-label="Modo de exibição" className="ml-auto flex items-center gap-0.5">
    {viewOptions.map(({ value, label, Icon }) => <button key={value} type="button" aria-label={label} aria-pressed={view === value} onClick={() => onChange(value)}
      className={cn('grid size-[30px] place-items-center rounded-full outline-none transition-colors duration-150 ease-(--ease) focus-visible:ring-2 focus-visible:ring-ring max-md:size-11 [&_svg]:size-3.5',
        view === value ? 'bg-selected text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground')}><Icon aria-hidden="true" /></button>)}
  </div>;
}

/** A model as a card: a small paper sheet with its title, the name and its state. It opens the preview. */
function ModelCard({ title, state, onOpen }: { title: string; state: string; onOpen: () => void }) {
  return <div role="listitem" className="group/card relative flex min-w-0 flex-col rounded-[18px] has-[button:focus-visible]:outline-2 has-[button:focus-visible]:outline-offset-2 has-[button:focus-visible]:outline-ring">
    <span aria-hidden="true" className="flex aspect-[4/5] w-full items-end overflow-hidden rounded-[18px] bg-muted px-2.5 pt-2.5 transition-opacity duration-150 ease-(--ease) group-hover/card:opacity-85">
      <span className="flex h-[92%] w-full flex-col overflow-hidden rounded-t-[8px] bg-card px-[9px] py-2.5">
        <span className="line-clamp-3 shrink-0 font-heading text-[12.5px] leading-[1.3] text-foreground">{title}</span>
        <span className="mt-1.5 h-1 shrink-0 rounded-full bg-muted" />
        <span className="mt-1.5 h-1 shrink-0 rounded-full bg-muted" />
        <span className="mt-1.5 h-1 shrink-0 rounded-full bg-muted" />
      </span>
    </span>
    <button type="button" aria-label={`Abrir modelo ${title}`} onClick={onOpen} className="mt-[9px] min-w-0 truncate text-left text-[13.5px] leading-[1.3] font-medium outline-none after:absolute after:inset-0">{title}</button>
    <span className="truncate text-[12.5px] text-muted-foreground">{state}</span>
  </div>;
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
      <DialogHeader><DialogTitle>{model?.title ?? 'Modelo de petição'}</DialogTitle><DialogDescription>{model?.kind === 'base' ? 'Base para adaptar. Revise o texto para cada caso.' : 'Modelo pessoal. Cada documento criado recebe uma cópia independente.'}</DialogDescription></DialogHeader>
      {!model && !error && <div role="status" aria-label="Carregando modelo" className="h-48 rounded-md bg-muted" />}
      {error && <p role="alert" className="text-sm text-muted-foreground">{error}</p>}
      {!model && error && <Button variant="outline" onClick={() => { setError(''); setRevision(value => value + 1); }}>Tentar novamente</Button>}
      {model && <>
        <p className="text-sm text-muted-foreground">{model.description}</p>
        <div aria-label="Texto do modelo" className="max-h-[35dvh] overflow-y-auto font-serif whitespace-pre-wrap break-words rounded-md bg-muted p-4 text-sm leading-relaxed">{model.content}</div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy} onClick={() => void duplicate()} className="md:min-h-8"><CopyIcon />Duplicar nos meus modelos</Button>
          {model.kind === 'own' && <Button variant="ghost" disabled={busy} onClick={() => onEdit(model)} className="md:min-h-8">Editar modelo</Button>}
        </div>
        <form onSubmit={event => void instantiate(event)} className="grid gap-4 border-t pt-4">
          <div className="grid gap-1.5"><Label htmlFor={`${id}-title`}>Título do documento</Label><Input id={`${id}-title`} value={title} onChange={event => setTitle(event.target.value)} required maxLength={200} disabled={busy} className="h-11 md:h-9" /></div>
          <ModelSelect id={`${id}-case`} label="Associar a um caso (opcional)" value={caseId} onChange={setCaseId} disabled={busy || casesLoading || !!casesError}
            options={[{ value: 'none', label: casesLoading ? 'Carregando casos…' : 'Sem associação' }, ...cases.map(item => ({ value: item.id, label: item.name }))]} />
          {casesError && <p className="text-sm text-muted-foreground">Não foi possível carregar os casos. Você pode criar um documento sem associação.</p>}
          <p className="text-xs text-muted-foreground">O documento será particular e abrirá no editor. O timbrado configurado será aplicado na exportação.</p>
          <DialogFooter><Button type="button" variant="outline" disabled={busy} onClick={onClose} className="md:min-h-8">Fechar</Button><Button type="submit" disabled={busy || !title.trim()} className="md:min-h-8">{busy ? 'Preparando…' : 'Criar documento'}</Button></DialogFooter>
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
      <DialogFooter><Button type="button" variant="outline" disabled={busy} onClick={onClose} className="md:min-h-8">Cancelar</Button><Button type="submit" disabled={busy || !text.title.trim() || !text.content.trim()} className="md:min-h-8">{busy ? 'Salvando…' : 'Salvar modelo'}</Button></DialogFooter>
    </form>
  </DialogContent></Dialog>;
}
