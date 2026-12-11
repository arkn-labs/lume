'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { keepPreviousData, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Chip } from '@/components/canvas/canvas-controls';
import { FilterMenu, type FilterOption } from '@/components/agenda-filters';
import { RowsLoading } from '@/components/agenda-rows';
import { FileTypeTile } from '@/components/casos/file-thumbnail';
import { fileSize } from '@/components/casos/labels';
import type { PortalCase } from '@/components/client-portal/office-vault';
import { Button } from '@/components/ui/button';
import { CheckIcon, CircleNotchIcon, MagnifyingGlassIcon, UploadSimpleIcon, WarningCircleIcon } from '@/components/ui/icons';
import { MAX_PDF_BYTES } from '@/lib/pdf-limits';
import { WORKSPACE_KEY } from '@/lib/query/workspace-query';
import { foldSearchText } from '@/lib/search-fold';
import { cn } from '@/lib/utils';
import { envelopeCall, EnvelopeRequestError } from './office-envelope';

/*
 * The document of a new envelope: one source at a time (Cofre, a Justisia document, a PDF already in
 * the portal, a fee proposal), searched by name on the server with accents and case aside, newest
 * first, a page at a time. "Enviar do computador" stores a PDF in the Cofre and chooses it. The search
 * field drives the list as a combobox: ↑ and ↓ move, Enter chooses.
 */

export type SourceKind = 'vault' | 'artifact' | 'portal' | 'proposal';
export const sourceKinds: [SourceKind, string][] = [['vault', 'Cofre'], ['artifact', 'Documento da Justisia'], ['portal', 'PDF do portal'], ['proposal', 'Proposta de honorários']];
/** What the envelope starts from; `version` for a Justisia document or a proposal, `note` says where an upload went. */
export type ChosenSource = { kind: SourceKind; id: string; name: string; title: string; version?: number; note?: string };

const itemDto = z.object({
  id: z.string(), name: z.string(), caseId: z.string().nullable(), caseName: z.string().nullable(), at: z.string(),
  byteSize: z.number().nullable(), version: z.number().int().nullable(),
});
const pageDto = z.object({ items: z.array(itemDto), nextOffset: z.number().int().nullable() });
const uploadDto = z.object({ id: z.string(), name: z.string(), caseId: z.string().nullable(), byteSize: z.number() });
type Item = z.infer<typeof itemDto>;

export const stripPdf = (name: string) => name.replace(/\.pdf$/i, '');
const day = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');
const empty: Record<SourceKind, string> = {
  vault: 'Nenhum PDF no Cofre com estes filtros.', artifact: 'Nenhum documento salvo da Justisia.',
  portal: 'Nenhum PDF publicado no portal deste cliente.', proposal: 'Nenhuma proposta de honorários para este cliente.',
};

function useDebounced(value: string, ms: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => { const timer = window.setTimeout(() => setSettled(value), ms); return () => window.clearTimeout(timer); }, [value, ms]);
  return settled;
}

export function SourcePicker({ clientId, cases, uploadCaseId, chosen, onChoose, disabled, initialKind = 'vault' }: {
  clientId: string; cases: PortalCase[]; uploadCaseId: string; chosen: ChosenSource | null;
  onChoose: (source: ChosenSource) => void; disabled?: boolean; initialKind?: SourceKind;
}) {
  const id = useId();
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<SourceKind>(initialKind);
  const [text, setText] = useState('');
  const q = useDebounced(text.trim(), 250);
  const defaultFilter = (next: SourceKind) => next === 'vault' && cases.length ? 'client' : 'all';
  const [filter, setFilter] = useState(() => defaultFilter(initialKind));
  // The option under the keyboard, for the list it was moved in: a new search or source starts with none.
  const [cursor, setCursor] = useState({ list: '', index: -1 });
  const [uploading, setUploading] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const caseId = filter.startsWith('case:') ? filter.slice('case:'.length) : undefined;
  const scope = filter === 'client' ? 'client' : 'all';
  // The key folds the words as the server does, so "contestação" and "contestacao" are one search.
  const list = useInfiniteQuery({
    queryKey: [...WORKSPACE_KEY, 'sign-sources', clientId, kind, foldSearchText(q), scope, caseId ?? null],
    queryFn: ({ pageParam, signal }) => envelopeCall(`/api/sign/sources?${new URLSearchParams({
      clientId, kind, q, scope, offset: String(pageParam), limit: '20', ...(caseId ? { caseId } : {}),
    })}`, pageDto, { signal }),
    initialPageParam: 0,
    getNextPageParam: last => last.nextOffset ?? undefined,
    placeholderData: keepPreviousData,
  });
  const items = list.data?.pages.flatMap(page => page.items) ?? [];
  const listKey = `${kind}|${q}|${filter}`;
  const active = cursor.list === listKey ? cursor.index : -1;
  const setActive = (next: (index: number) => number) => setCursor({ list: listKey, index: next(active) });

  const filters: FilterOption[] = kind === 'artifact' ? [] : [
    ...(kind === 'vault' && cases.length ? [{ value: 'client', label: 'Casos do cliente' }] : []),
    { value: 'all', label: kind === 'vault' ? 'Todo o Cofre' : 'Todos os casos' },
    ...cases.map(item => ({ value: `case:${item.id}`, label: item.name })),
  ];

  function changeKind(next: SourceKind) { setKind(next); setFilter(defaultFilter(next)); }
  function choose(item: Item) {
    // While another source or search loads, the rows on screen belong to the previous one.
    if (list.isPlaceholderData) return;
    onChoose({ kind, id: item.id, name: item.name, title: kind === 'vault' || kind === 'portal' ? stripPdf(item.name) : item.name,
      version: item.version ?? undefined });
  }
  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!items.length) return;
    if (event.key === 'ArrowDown') { event.preventDefault(); setActive(index => Math.min(items.length - 1, index + 1)); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(index => Math.max(0, index - 1)); }
    else if (event.key === 'Enter' && active >= 0) { event.preventDefault(); choose(items[active]); }
  }
  useEffect(() => {
    if (active >= 0) document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, id]);

  async function upload(file: File) {
    setUploadError('');
    if (!/\.pdf$/i.test(file.name)) { setUploadError('Envie um arquivo PDF.'); return; }
    if (file.size > MAX_PDF_BYTES) { setUploadError(`O PDF excede o limite de ${MAX_PDF_BYTES / 1024 / 1024} MB.`); return; }
    setUploading(file.name);
    try {
      const query = new URLSearchParams({ clientId, ...(uploadCaseId ? { caseId: uploadCaseId } : {}) });
      const stored = await envelopeCall(`/api/sign/sources/upload?${query}`, uploadDto, {
        method: 'POST', body: file, headers: { 'x-k5-file-name': encodeURIComponent(file.name) },
      });
      const caseName = cases.find(item => item.id === stored.caseId)?.name;
      onChoose({ kind: 'vault', id: stored.id, name: stored.name, title: stripPdf(stored.name),
        note: caseName ? `Enviado agora, fica no Cofre em ${caseName}.` : 'Enviado agora, fica na Biblioteca do Cofre.' });
      void queryClient.invalidateQueries({ queryKey: [...WORKSPACE_KEY, 'sign-sources', clientId, 'vault'] });
      if (kind !== 'vault') changeKind('vault');
    } catch (cause) {
      setUploadError(cause instanceof EnvelopeRequestError ? cause.message : 'Não foi possível enviar o PDF.');
    } finally {
      setUploading(null);
    }
  }

  const listId = `${id}-list`;
  const showFilters = filters.length > 1;
  return <div className="flex min-w-0 flex-col gap-4">
    <div className="flex flex-wrap items-center gap-1.5">
      <div role="group" aria-label="De onde vem o PDF" className="flex min-w-0 flex-wrap gap-1.5">
        {sourceKinds.map(([value, label]) => <Chip key={value} pressed={kind === value} disabled={disabled} onClick={() => changeKind(value)}>{label}</Chip>)}
      </div>
      <Button type="button" variant="outline" className="md:ml-auto" disabled={disabled || uploading !== null} onClick={() => fileInput.current?.click()}>
        {uploading ? <CircleNotchIcon aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <UploadSimpleIcon aria-hidden="true" />}
        {uploading ? 'Enviando o PDF…' : 'Enviar do computador'}
      </Button>
      <input ref={fileInput} type="file" accept="application/pdf,.pdf" hidden tabIndex={-1}
        onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void upload(file); }} />
    </div>
    {uploadError && <p role="alert" className="flex items-start gap-2 text-[13px] text-destructive"><WarningCircleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{uploadError}</p>}

    <div className="flex flex-wrap items-center gap-2">
      <label className="flex h-11 min-w-0 flex-1 basis-60 items-center gap-2 rounded-full border border-input bg-background px-4 text-muted-foreground focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 md:h-9">
        <MagnifyingGlassIcon aria-hidden="true" className="size-4 shrink-0" />
        <input type="search" role="combobox" aria-expanded aria-controls={listId} aria-autocomplete="list" aria-label="Procurar pelo nome"
          aria-activedescendant={active >= 0 ? `${id}-option-${active}` : undefined} placeholder="Procurar pelo nome" value={text} disabled={disabled}
          onChange={event => setText(event.target.value)} onKeyDown={onKeyDown}
          className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-subtle-foreground md:text-[13.5px]" />
      </label>
      {showFilters && <FilterMenu label="Caso" quiet showChoice value={filter} options={filters} onChange={setFilter} />}
    </div>

    <div className="flex min-w-0 flex-col gap-2">
      {list.isPending ? <RowsLoading label="Carregando os documentos" rows={4} />
        : list.isError && !items.length ? <div role="alert" className="flex flex-wrap items-center gap-3">
          <p className="text-[13.5px] text-destructive">{list.error instanceof Error ? list.error.message : 'Não foi possível carregar os documentos.'}</p>
          <Button type="button" variant="outline" onClick={() => void list.refetch()}>Tentar novamente</Button>
        </div>
        : <ul id={listId} role="listbox" aria-label="Documentos" aria-busy={list.isFetching || undefined}
          className={cn('flex max-h-[400px] min-w-0 flex-col overflow-y-auto', list.isFetching && !list.isFetchingNextPage && 'opacity-60')}>
          {items.map((item, index) => {
            const selected = chosen?.kind === kind && chosen.id === item.id;
            const where = kind === 'artifact' ? `Versão ${item.version ?? 1}` : item.caseName ?? (kind === 'vault' ? 'Biblioteca do Cofre' : 'Sem caso');
            const extra = item.byteSize !== null ? fileSize(item.byteSize) : kind === 'proposal' && item.version ? `Versão ${item.version}` : '';
            return <li key={item.id} id={`${id}-option-${index}`} role="option" aria-selected={selected}
              onClick={() => { if (!disabled) { setActive(() => index); choose(item); } }}
              className={cn('flex min-h-14 cursor-pointer items-center gap-3 rounded-md px-2 py-2 transition-colors duration-150 ease-(--ease) hover:bg-accent',
                selected && 'bg-selected hover:bg-selected', index === active && 'outline-2 -outline-offset-2 outline-ring')}>
              <FileTypeTile kind={kind === 'artifact' ? 'lume' : 'pdf'} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[14px] font-medium">{item.name}</span>
                <span className="truncate text-[12.5px] text-muted-foreground">{where}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-0.5 text-[12.5px] text-muted-foreground tabular-nums">
                <span>{day(item.at)}</span>{extra && <span>{extra}</span>}
              </span>
              <CheckIcon aria-hidden="true" className={cn('size-4 shrink-0', selected ? 'text-foreground' : 'invisible')} />
            </li>;
          })}
          {!items.length && <li role="presentation" className="py-3 text-[13.5px] text-muted-foreground">{q ? 'Nada com esse nome.' : empty[kind]}</li>}
        </ul>}
      {list.hasNextPage && <Button type="button" variant="outline" className="w-fit" aria-disabled={list.isFetchingNextPage || undefined}
        onClick={() => { if (!list.isFetchingNextPage) void list.fetchNextPage(); }}>{list.isFetchingNextPage ? 'Carregando…' : 'Carregar mais'}</Button>}
      {list.isError && items.length > 0 && <p role="alert" className="text-[13px] text-destructive">Não foi possível carregar mais documentos.</p>}
    </div>

    {chosen && <p role="status" className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-[13.5px]">
      <span className="text-muted-foreground">Documento escolhido:</span><span className="min-w-0 truncate font-medium">{chosen.name}</span>
      {chosen.note && <span className="text-muted-foreground">{chosen.note}</span>}
    </p>}
    {kind === 'artifact' && <p className="text-[13px] text-muted-foreground">A Justisia gera o PDF da versão salva. O que mudar depois no documento não entra no envelope.</p>}
    {kind === 'proposal' && <p className="text-[13px] text-muted-foreground">A Justisia gera o PDF da proposta com a marca do escritório. O que mudar depois na proposta não entra no envelope.</p>}
  </div>;
}
