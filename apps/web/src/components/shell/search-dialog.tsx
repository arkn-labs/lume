'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { OfficeSearchHit } from '@/lib/office-search-contract';
import { useWorkspaceQuery } from '@/lib/query/workspace-query';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { cn } from '@/lib/utils';
import {
  ChatCircleIcon, CheckSquareIcon, FileIcon, FileTextIcon, FolderIcon, FolderPlusIcon, GavelIcon, MagnifyingGlassIcon, NotebookIcon,
  NotePencilIcon, SparkleIcon, UserIcon, UsersIcon, XIcon, type AppIcon,
} from '@/components/ui/icons';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { CaseFormDialog } from '@/components/casos/case-form-dialog';
import { useConversationBridge, useConversationList } from '@/components/lume/conversation-bridge';
import { useLumeState } from '@/components/lume/workspace-context';
import { requestNewRequest } from '@/components/inicio/new-request';
import type { ShellAccess } from './modules';
import { adminEntry, caseHref, moduleEntries, profileEntry, useOfficeCases } from './modules';
import { HOME_HREF, recentConversations, sectionOf } from './sidebar-items';
import {
  kindLabel, matchConversations, matchesAllWords, moveActive, moveTab, rowDetail, rowKey, rowLabel, rowsForTab, SEARCH_TAB_LABELS, searchTabs,
  type SearchRow, type SearchTab,
} from './search-results';
import { useShell } from './shell-context';

/** A row of the list: what it shows and what Enter or a click does. `detail` follows the name, muted. */
type Option = { key: string; label: string; kind: string; icon: AppIcon; mono?: boolean; detail?: string | null; run(): void };
type Section = { heading?: string; options: Option[] };

const RECENT = 5;

function iconOf(row: SearchRow, modules: readonly { href: string; icon: AppIcon }[]): AppIcon {
  if (row.type === 'conversation') return ChatCircleIcon;
  if (row.type === 'module') return modules.find((item) => item.href === row.href)?.icon ?? FileIcon;
  const { hit } = row;
  switch (hit.kind) {
    case 'case': return FolderIcon;
    case 'process': return GavelIcon;
    case 'client': return UserIcon;
    case 'associate': return UsersIcon;
    case 'task': return CheckSquareIcon;
    case 'document': return hit.documentKind === 'file' ? FileIcon : hit.documentKind === 'page' ? NotebookIcon : FileTextIcon;
  }
}

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-sm bg-muted px-1.5 font-sans text-[11px] leading-[18px] text-muted-foreground">{children}</kbd>;
}

const DATA_NOTICE = 'Leia e aceite o aviso sobre os dados no painel da Justisia para começar.';

/**
 * Procurar (Ctrl K), after Claude's: one field over tabs (Todos, Casos, Documentos, Conversas, Pessoas,
 * and Processos or Tarefas while processes or tasks match). A process shows its CNJ number in mono
 * and its case's name. Office results come from `/api/search`; conversations are the
 * person's own list, matched here by title. With nothing typed it offers the recent conversations and
 * the actions to start a request or a case. Typed words can also go to the Lume as a new request.
 */
export function SearchDialog({ open, onOpenChange, access }: { open: boolean; onOpenChange(open: boolean): void; access: ShellAccess }) {
  const shell = useShell();
  const bridge = useConversationBridge();
  const { href: here } = useLumeState();
  const { conversations, loading: conversationsLoading } = useConversationList();
  const ids = useId();
  const input = useRef<HTMLInputElement>(null);
  const tabRefs = useRef(new Map<SearchTab, HTMLButtonElement>());

  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<SearchTab>('all');
  const [active, setActive] = useState(0);
  const [asking, setAsking] = useState(false);
  const [failure, setFailure] = useState('');
  const [creatingCase, setCreatingCase] = useState(false);
  const [opened, setOpened] = useState(open);
  if (opened !== open) { setOpened(open); setQuery(''); setTab('all'); setActive(0); setFailure(''); }

  const typed = query.trim();
  // A search answers from the cache when the same words come back, within the session.
  const settled = useDebouncedValue(typed, 250);
  const search = useWorkspaceQuery<{ hits: OfficeSearchHit[] }>(['search', settled], open && settled.length >= 2 ? '/api/search?q=' + encodeURIComponent(settled) : null, { keepPrevious: false });
  const results = typed.length >= 2 && settled === typed && (search.data || search.error) ? { hits: search.data?.hits ?? [], error: Boolean(search.error) } : null;
  const searching = typed.length >= 2 && !results;

  const modules = [...moduleEntries(access), profileEntry, ...(access.platformAdmin ? [adminEntry] : [])];
  const rows: SearchRow[] = typed ? [
    ...(results?.hits ?? []).map((hit): SearchRow => ({ type: 'hit', hit })),
    ...matchConversations(conversations, typed),
    ...modules.filter((item) => matchesAllWords(item.label, typed)).map((item): SearchRow => ({ type: 'module', href: item.href, label: item.label })),
  ] : [];
  const tabs = searchTabs(rows);
  const current = tabs.includes(tab) ? tab : 'all';
  const cases = useOfficeCases(open && !typed && current === 'cases');

  function close() { onOpenChange(false); }
  function openHref(target: string, title: string) { close(); shell?.open(target, title); }
  function openConversation(id: string) {
    close();
    bridge?.select(id);
    if (shell?.panel === 'collapsed') shell.setPanel('open');
  }
  function newRequest() {
    close();
    // Início with a clean, focused composer, as the sidebar's "Novo pedido" does.
    requestNewRequest();
    if (sectionOf(here) !== sectionOf(HOME_HREF)) shell?.open(HOME_HREF, 'Início');
  }
  function newCase() { close(); setCreatingCase(true); }
  async function ask() {
    const text = typed;
    if (!text || !bridge || asking) return;
    setFailure('');
    // Before the AI data notice is accepted the panel shows the notice, and the question stays here.
    if (!bridge.ready()) { shell?.setPanel('open'); setFailure(DATA_NOTICE); return; }
    // The conversation opens at once with the question in it, and a failure shows in the panel.
    setAsking(true);
    close();
    shell?.setPanel('open');
    try { await bridge.start({ text, mentions: [] }); }
    catch { /* The panel's error line says what failed. */ }
    finally { setAsking(false); }
  }

  const optionOf = (row: SearchRow): Option => ({
    key: rowKey(row), label: rowLabel(row), kind: kindLabel(row), icon: iconOf(row, modules), ...rowDetail(row),
    run: row.type === 'conversation' ? () => openConversation(row.id) : () => openHref(row.type === 'hit' ? row.hit.href : row.href, rowLabel(row)),
  });

  let sections: Section[] = [];
  let note = '';
  if (typed) {
    sections = [{ options: rowsForTab(rows, current, typed).map(optionOf) }];
    if (!sections[0]!.options.length && !(searching && current !== 'conversations')) {
      note = results?.error && current !== 'conversations' ? 'Não foi possível procurar. Tente novamente.'
        : typed.length < 2 && current !== 'conversations' ? 'Digite ao menos 2 letras.' : `Nada encontrado para “${typed}”.`;
    }
  } else if (current === 'all') {
    const recent = recentConversations(conversations, RECENT).map((item) => optionOf({ type: 'conversation', id: item.id, label: item.title || 'Nova conversa', updatedAt: item.updatedAt }));
    sections = [
      ...(recent.length ? [{ heading: 'Recentes', options: recent }] : []),
      { heading: 'Ações', options: [
        { key: 'action:new-request', label: 'Novo pedido', kind: 'Ação', icon: NotePencilIcon, run: newRequest },
        { key: 'action:new-case', label: 'Novo caso', kind: 'Ação', icon: FolderPlusIcon, run: newCase },
      ] },
    ];
  } else if (current === 'conversations') {
    sections = [{ options: matchConversations(conversations, '').map(optionOf) }];
    if (!sections[0]!.options.length) note = conversationsLoading ? 'Carregando conversas…' : 'Nenhuma conversa ainda.';
  } else if (current === 'cases') {
    if (cases.status === 'ready') sections = [{ options: cases.cases.map((item) => optionOf({ type: 'hit', hit: { kind: 'case', id: item.id, label: item.name, href: caseHref(item.id) } })) }];
    note = cases.status === 'error' ? 'Não foi possível carregar os casos.' : cases.status === 'ready' ? (cases.cases.length ? '' : 'Nenhum caso ainda.') : 'Carregando casos…';
  } else {
    note = current === 'people' ? 'Digite para procurar clientes e associados.' : current === 'documents' ? 'Digite para procurar arquivos, páginas e documentos.' : 'Digite para procurar tarefas.';
  }

  const options = sections.flatMap((section) => section.options);
  const index = options.length ? Math.min(Math.max(active, 0), options.length - 1) : -1;
  const optionId = (position: number) => `${ids}-option-${position}`;
  const listId = `${ids}-list`, tabId = (item: SearchTab) => `${ids}-tab-${item}`;

  useEffect(() => {
    if (index >= 0) document.getElementById(optionId(index))?.scrollIntoView({ block: 'nearest' });
  });

  function chooseTab(next: SearchTab, focusTab = false) {
    setTab(next); setActive(0);
    if (focusTab) tabRefs.current.get(next)?.focus();
  }

  function onInputKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(moveActive(index, event.key === 'ArrowDown' ? 1 : -1, options.length));
    } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !event.shiftKey) {
      event.preventDefault();
      chooseTab(moveTab(tabs, current, event.key === 'ArrowRight' ? 1 : -1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (index >= 0) options[index]!.run();
    } else if (event.key === 'Tab' && !event.shiftKey && typed && bridge) {
      event.preventDefault();
      void ask();
    }
  }

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); chooseTab(moveTab(tabs, current, event.key === 'ArrowRight' ? 1 : -1), true); }
    else if (event.key === 'Home' || event.key === 'End') { event.preventDefault(); chooseTab(event.key === 'Home' ? tabs[0]! : tabs[tabs.length - 1]!, true); }
  }

  let position = -1;
  const canAsk = Boolean(typed && bridge);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent showCloseButton={false} aria-describedby={`${ids}-description`}
          onOpenAutoFocus={(event) => { event.preventDefault(); input.current?.focus(); }}
          onCloseAutoFocus={(event) => { if (creatingCase) event.preventDefault(); }}
          className={cn('top-[12vh] flex h-[min(36rem,calc(100dvh-12vh-2rem))] translate-y-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-[760px]',
            'max-md:inset-0 max-md:h-dvh max-md:max-h-dvh max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:rounded-none max-md:border-0 max-md:pt-[env(safe-area-inset-top)]')}>
          <div className="flex h-12 shrink-0 items-center gap-2 pr-2 pl-5 max-md:h-14">
            <DialogTitle className="flex-1 text-[15px] font-medium">Procurar</DialogTitle>
            <DialogDescription id={`${ids}-description`} className="sr-only">Casos, documentos, conversas e pessoas do escritório. Setas mudam de linha e de tipo; Enter abre.</DialogDescription>
            <DialogClose className="grid size-8 place-items-center rounded-[6px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:size-11">
              <XIcon className="size-4" aria-hidden="true" /><span className="sr-only">Fechar</span>
            </DialogClose>
          </div>
          <div className="px-4 pb-2">
            <label className="flex h-11 items-center gap-2.5 rounded-md border border-border-strong px-3 text-muted-foreground focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
              <MagnifyingGlassIcon className="size-4 shrink-0" aria-hidden="true" />
              <input ref={input} type="text" value={query} onChange={(event) => { setQuery(event.target.value); setActive(0); setFailure(''); }} onKeyDown={onInputKey}
                role="combobox" aria-expanded="true" aria-controls={listId} aria-autocomplete="list" aria-label="Procurar no escritório"
                aria-activedescendant={index >= 0 ? optionId(index) : undefined} autoComplete="off" spellCheck={false} enterKeyHint="search"
                placeholder="Procurar casos, documentos, conversas e pessoas"
                className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-hidden placeholder:text-subtle-foreground md:text-[14.5px]" />
            </label>
          </div>
          <div role="tablist" aria-label="Tipo de resultado" className="flex shrink-0 gap-[18px] overflow-x-auto px-5 shadow-[inset_0_-1px_0_var(--border)] [scrollbar-width:none] md:gap-5">
            {tabs.map((item) => {
              const selected = item === current;
              return (
                <button key={item} ref={(node) => { if (node) tabRefs.current.set(item, node); else tabRefs.current.delete(item); }}
                  type="button" role="tab" id={tabId(item)} aria-selected={selected} aria-controls={`${ids}-panel`} tabIndex={selected ? 0 : -1}
                  onClick={() => { chooseTab(item); input.current?.focus(); }} onKeyDown={onTabKey}
                  className={cn('inline-flex h-10 shrink-0 items-center whitespace-nowrap text-sm outline-none transition-colors duration-150 ease-(--ease) focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset md:text-[13.5px]',
                    selected ? 'font-medium text-foreground shadow-[inset_0_-2px_0_var(--foreground)]' : 'text-muted-foreground hover:text-foreground')}>
                  {SEARCH_TAB_LABELS[item]}
                </button>
              );
            })}
          </div>
          <div role="tabpanel" id={`${ids}-panel`} aria-labelledby={tabId(current)} className="min-h-0 flex-1 overflow-y-auto p-2 [scrollbar-width:thin]">
            <div role="listbox" id={listId} aria-label={`Resultados em ${SEARCH_TAB_LABELS[current]}`}>
              {sections.map((section, sectionIndex) => !section.options.length ? null : (
                <div key={section.heading ?? sectionIndex} role="group" aria-labelledby={section.heading ? `${ids}-group-${sectionIndex}` : undefined} className="pb-1">
                  {section.heading && <p id={`${ids}-group-${sectionIndex}`} role="presentation" className="px-2.5 pt-2 pb-1 text-xs font-medium text-muted-foreground">{section.heading}</p>}
                  {section.options.map((option) => {
                    position += 1;
                    const at = position, selected = at === index;
                    const Icon = option.icon;
                    return (
                      <div key={option.key} id={optionId(at)} role="option" aria-selected={selected}
                        onMouseMove={() => { if (!selected) setActive(at); }} onMouseDown={(event) => event.preventDefault()} onClick={option.run}
                        className={cn('flex min-h-11 cursor-default items-center gap-2.5 rounded-md px-2.5 text-[13.5px] select-none md:min-h-9', selected && 'bg-accent')}>
                        <Icon className={cn('size-4 shrink-0', selected ? 'text-foreground' : 'text-muted-foreground')} aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate">
                          <span className={cn(option.mono && 'font-mono text-[12.5px]')}>{option.label}</span>
                          {option.detail && <span className="text-muted-foreground"> · {option.detail}</span>}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">{option.kind}</span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
            <div role="status" className="text-[13px] text-muted-foreground">
              {searching && current !== 'conversations' && <p className="px-2.5 py-2">Procurando…</p>}
              {note && <p className="px-2.5 py-6 text-center">{note}</p>}
            </div>
          </div>
          {failure && <p role="alert" className="shrink-0 border-t border-border px-5 py-2 text-[13px] text-destructive">{failure}</p>}
          <div className="flex shrink-0 items-center gap-4 border-t border-border px-5 py-2 text-xs text-muted-foreground max-md:pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            <div aria-hidden="true" className="hidden flex-1 flex-wrap items-center gap-x-4 gap-y-1 md:flex">
              <span className="inline-flex items-center gap-1.5">Fechar <Kbd>Esc</Kbd></span>
              <span className="inline-flex items-center gap-1.5">Mudar tipo <Kbd>←</Kbd><Kbd>→</Kbd></span>
              <span className="inline-flex items-center gap-1.5">Abrir <Kbd>↵</Kbd></span>
            </div>
            {bridge && (
              <button type="button" disabled={!canAsk || asking} onClick={() => void ask()}
                className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 outline-none transition-colors duration-150 ease-(--ease) enabled:hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 md:min-h-8">
                <SparkleIcon className="size-3.5" aria-hidden="true" />
                {asking ? 'Enviando à Justisia…' : 'Perguntar à Justisia'}
                <span aria-hidden="true" className="hidden md:inline"><Kbd>Tab</Kbd></span>
              </button>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <CaseFormDialog open={creatingCase} onOpenChange={setCreatingCase} onSaved={(record) => shell?.open(caseHref(record.id), record.name)} />
    </>
  );
}
