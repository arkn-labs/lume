'use client';

import { useState } from 'react';
import type { OfficeSearchHit } from '@/lib/office-search-contract';
import { useWorkspaceQuery } from '@/lib/query/workspace-query';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { FolderIcon, QuestionIcon } from '@/components/ui/icons';
import { useTutorial } from '@/components/onboarding-tour';
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import type { LauncherAccess } from './launcher';
import { adminEntry, caseHref, moduleEntries, profileEntry, useOfficeCases, type ShellEntry } from './modules';
import { placeOf, type PlaceIcon } from './places';
import { useShell } from './shell-context';

function Item({ value, icon: Icon, label, onSelect }: { value: string; icon: PlaceIcon; label: string; onSelect(): void }) {
  return (
    <CommandItem value={value} onSelect={onSelect} className="min-h-11 gap-2.5 px-2.5 text-[13.5px] md:min-h-9">
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 truncate">{label}</span>
    </CommandItem>
  );
}

/**
 * Ctrl K: finds a place still open in the canvas (the latest of each module and the few before it), a
 * case, a module or the person's pages, and opens it.
 */
export function SearchDialog({ open, onOpenChange, access, places }: { open: boolean; onOpenChange(open: boolean): void; access: LauncherAccess; places: readonly { href: string; title: string }[] }) {
  const shell = useShell();
  const openTutorial = useTutorial();
  const cases = useOfficeCases(open);
  const [query, setQuery] = useState('');
  const [opened,setOpened] = useState(open);
  if (opened !== open) { setOpened(open); setQuery(''); }
  // A search answers from the cache when the same words come back, within the session.
  const settled = useDebouncedValue(query.trim(), 250);
  const search = useWorkspaceQuery<{ hits: OfficeSearchHit[] }>(['search', settled], open && settled.length >= 2 ? '/api/search?q=' + encodeURIComponent(settled) : null, { keepPrevious: false });
  const results = settled === query.trim() && (search.data || search.error) ? { query, hits: search.data?.hits ?? [], error: Boolean(search.error) } : null;
  const go = (href: string, title?: string) => { onOpenChange(false); shell?.open(href, title); };
  const entries: ShellEntry[] = [...moduleEntries(access), profileEntry, ...(access.platformAdmin ? [adminEntry] : [])];
  const modules = entries.filter((item) => !item.beta);
  const beta = entries.filter((item) => item.beta);

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Buscar no escritório" description="Casos, módulos e abas abertas"
      className="top-16 max-w-[calc(100%-2rem)] gap-0 rounded-xl! border-border sm:max-w-[560px] md:top-24">
      <Command className="rounded-none! p-0">
      <CommandInput value={query} onValueChange={setQuery} placeholder="Buscar casos, módulos e abas" aria-label="Buscar casos, módulos e abas" />
      <CommandList className="max-h-[min(26rem,calc(100dvh-12rem))] p-1">
        <CommandEmpty className="py-8 text-[13.5px] text-muted-foreground">
          {cases.status === 'loading' ? 'Carregando casos…' : 'Nada encontrado.'}
        </CommandEmpty>
        {query.trim().length >= 2 && <>
          {!results && <p role="status" className="px-3 py-2 text-xs text-muted-foreground">Buscando…</p>}
          {results?.error && <p role="status" className="px-3 py-2 text-xs text-muted-foreground">Não foi possível buscar. Tente novamente.</p>}
          <CommandGroup heading="Resultados do escritório">
          {results?.hits.map(hit => <Item key={hit.kind + hit.id} value={query + ' ' + hit.kind + ' ' + hit.id} icon={placeOf(hit.href).icon} label={hit.label} onSelect={() => go(hit.href,hit.label)} />)}
          </CommandGroup>
          {results && !results.error && !results.hits.length && <p role="status" className="px-3 py-2 text-xs text-muted-foreground">Nenhum resultado no escritório.</p>}
        </>}
        <CommandGroup heading="Abas abertas">
          {places.map((place) => <Item key={place.href} value={`aba ${place.title} ${place.href}`} icon={placeOf(place.href).icon} label={place.title} onSelect={() => go(place.href)} />)}
        </CommandGroup>
        {cases.status === 'ready' && cases.cases.length > 0 && (
          <CommandGroup heading="Casos">
            {cases.cases.filter(item => !results?.hits.some(hit => hit.kind === 'case' && hit.id === item.id)).map((item) => <Item key={item.id} value={`caso ${item.name} ${item.id}`} icon={FolderIcon} label={item.name} onSelect={() => go(caseHref(item.id), item.name)} />)}
          </CommandGroup>
        )}
        {cases.status === 'error' && <p role="status" className="px-3 py-2 text-[13px] text-muted-foreground">Não foi possível carregar os casos.</p>}
        <CommandGroup heading="Módulos e conta">
          {modules.map((item) => <Item key={item.href} value={`modulo ${item.label}`} icon={item.icon} label={item.label} onSelect={() => go(item.href, item.label)} />)}
          <Item value="modulo Tutorial do Lume" icon={QuestionIcon} label="Tutorial" onSelect={() => { onOpenChange(false); openTutorial(); }} />
        </CommandGroup>
        {beta.length > 0 && <CommandGroup heading="BETA">
          {beta.map((item) => <Item key={item.href} value={`beta ${item.label}`} icon={item.icon} label={item.label} onSelect={() => go(item.href, item.label)} />)}
        </CommandGroup>}
      </CommandList>
      </Command>
    </CommandDialog>
  );
}
