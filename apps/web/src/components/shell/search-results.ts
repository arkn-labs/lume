import type { OfficeSearchHit } from '@/lib/office-search-contract';

/**
 * Procurar's model, free of React so the rules can be tested on their own: which tabs show, which rows
 * each tab holds, and in what order.
 */
export type SearchTab = 'all' | 'cases' | 'processes' | 'documents' | 'conversations' | 'people' | 'tasks';

export const SEARCH_TAB_LABELS: Record<SearchTab, string> = {
  all: 'Todos', cases: 'Casos', processes: 'Processos', documents: 'Documentos', conversations: 'Conversas', people: 'Pessoas', tasks: 'Tarefas',
};

/** A place in the office the person can open: a server hit, or a module matched on the client. */
export type SearchRow =
  | { type: 'hit'; hit: OfficeSearchHit }
  | { type: 'module'; href: string; label: string }
  | { type: 'conversation'; id: string; label: string; updatedAt: string };

/** How many matching conversations "Todos" shows; "Conversas" shows them all. */
export const ALL_TAB_CONVERSATIONS = 5;

export const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** 0 the whole label, 1 its start, 2 a word's start, 3 anywhere, 4 not in the label (the server matched elsewhere). */
export function matchScore(label: string, query: string): number {
  const text = normalize(label), q = normalize(query);
  if (!q) return 4;
  if (text === q) return 0;
  if (text.startsWith(q)) return 1;
  if (text.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(q))) return 2;
  return text.includes(q) ? 3 : 4;
}

/** Every word of the query appears in the label, accents and case aside. */
export function matchesAllWords(label: string, query: string): boolean {
  const text = normalize(label);
  return normalize(query).split(/\s+/).filter(Boolean).every((word) => text.includes(word));
}

export function rowLabel(row: SearchRow): string {
  return row.type === 'hit' ? row.hit.label : row.label;
}

export function rowKey(row: SearchRow): string {
  if (row.type === 'hit') return `${row.hit.kind}:${row.hit.id}`;
  return row.type === 'module' ? `module:${row.href}` : `conversation:${row.id}`;
}

/**
 * What a row shows besides its name: a process is its CNJ number, set in mono as the app sets process
 * numbers, followed by its case's name in `muted-foreground`.
 */
export function rowDetail(row: SearchRow): { mono: boolean; detail: string | null } {
  if (row.type === 'hit' && row.hit.kind === 'process') return { mono: true, detail: row.hit.caseName || null };
  return { mono: false, detail: null };
}

/** The tab a row also shows under, besides Todos; modules show under Todos only. */
export function tabOf(row: SearchRow): SearchTab | null {
  if (row.type === 'conversation') return 'conversations';
  if (row.type === 'module') return null;
  switch (row.hit.kind) {
    case 'case': return 'cases';
    case 'process': return 'processes';
    case 'document': return 'documents';
    case 'client': case 'associate': return 'people';
    case 'task': return 'tasks';
  }
}

/** The muted word at the right of a row. */
export function kindLabel(row: SearchRow): string {
  if (row.type === 'conversation') return 'Conversa';
  if (row.type === 'module') return 'Página';
  const { hit } = row;
  switch (hit.kind) {
    case 'case': return 'Caso';
    case 'process': return 'Processo';
    case 'client': return 'Cliente';
    case 'associate': return 'Associado';
    case 'task': return 'Tarefa';
    case 'document': return hit.documentKind === 'file' ? 'Arquivo' : hit.documentKind === 'page' ? 'Página do caso' : 'Documento';
  }
}

/** Processos and Tarefas join the fixed tabs only while they have hits. */
export function searchTabs(rows: readonly SearchRow[]): SearchTab[] {
  const tabs: SearchTab[] = ['all', 'cases'];
  if (rows.some((row) => tabOf(row) === 'processes')) tabs.push('processes');
  tabs.push('documents', 'conversations', 'people');
  if (rows.some((row) => tabOf(row) === 'tasks')) tabs.push('tasks');
  return tabs;
}

/** The next tab to the left (-1) or right (+1), wrapping around; the first one when the tab went away. */
export function moveTab(tabs: readonly SearchTab[], current: SearchTab, step: 1 | -1): SearchTab {
  const index = tabs.indexOf(current);
  if (index < 0) return tabs[0] ?? 'all';
  return tabs[(index + step + tabs.length) % tabs.length]!;
}

/** The next row up (-1) or down (+1), wrapping around; -1 for an empty list. */
export function moveActive(index: number, step: 1 | -1, length: number): number {
  if (length <= 0) return -1;
  if (index < 0) return step > 0 ? 0 : length - 1;
  return (index + step + length) % length;
}

/** The person's conversations whose title holds every word of the query, newest first. */
export function matchConversations<T extends { id: string; title: string; updatedAt: string }>(conversations: readonly T[], query: string): SearchRow[] {
  return [...conversations]
    .filter((item) => matchesAllWords(item.title || 'Nova conversa', query))
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .map((item) => ({ type: 'conversation', id: item.id, label: item.title || 'Nova conversa', updatedAt: item.updatedAt }));
}

const kindOrder = (row: SearchRow) => {
  const tab = tabOf(row);
  return tab ? ['cases', 'processes', 'documents', 'conversations', 'people', 'tasks'].indexOf(tab) : 6;
};

/**
 * The rows a tab shows for a query. Todos puts the closest names first (the whole name, its start, a
 * word's start, anywhere), then cases, processes, documents, conversations, people, tasks and pages, keeping the
 * server's order otherwise; it holds only the newest few conversations. Conversas keeps newest first.
 */
export function rowsForTab(rows: readonly SearchRow[], tab: SearchTab, query: string): SearchRow[] {
  if (tab === 'conversations') return rows.filter((row) => row.type === 'conversation');
  if (tab !== 'all') return rows.filter((row) => tabOf(row) === tab);
  let conversations = 0;
  return rows
    .filter((row) => row.type !== 'conversation' || conversations++ < ALL_TAB_CONVERSATIONS)
    .map((row, index) => ({ row, index, score: matchScore(rowLabel(row), query), order: kindOrder(row) }))
    .sort((a, b) => a.score - b.score || a.order - b.order || a.index - b.index)
    .map(({ row }) => row);
}
