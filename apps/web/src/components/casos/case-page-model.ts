export { asideTasks, daysUntil, deadlinePhrase, DONE_SHOWN, isUrgent, officeToday, URGENT_DAYS } from '@k5/contracts/case-task';

/** The tabs of a case: its Drive folder, the conversations about it and its notes. */
export type CaseTab = 'files' | 'conversations' | 'notes';
/** What the "⋯" menu opens in place of the tab's content. */
export type CasePanel = 'processes' | 'honorarios';
/** A section the address can name: the tabs, the menu's panels, and the older section names. */
export type CaseSection = CaseTab | CasePanel | 'all' | 'overview' | 'pages' | 'artifacts' | 'tasks' | 'participants' | 'references';

export type CasePlace = {
  tab: CaseTab;
  panel: CasePanel | null;
  /** The aside's tasks take focus (`section=tasks`, with `task=<id>` to light one). */
  tasks: boolean;
  /** The share dialog opens (the former Participantes section). */
  sharing: boolean;
};

const tabs: Record<string, CaseTab> = { files: 'files', artifacts: 'files', all: 'files', overview: 'files', references: 'files', pages: 'notes', notes: 'notes', conversations: 'conversations' };

/**
 * Where an address's `section` lands now that a case is tabs and an aside. Older links keep working:
 * Visão geral, Artefatos and Referências open Arquivos, Notas (`pages`) opens Notas, Tarefas lights the
 * aside's tasks, Participantes opens the share dialog, and Processos and Honorários open from the menu
 * when they are allowed. Anything else is Arquivos.
 */
export function casePlace(section: string | null | undefined, allowed: { processes: boolean; honorarios: boolean }): CasePlace {
  const place: CasePlace = { tab: 'files', panel: null, tasks: false, sharing: false };
  if (!section) return place;
  if (section in tabs) return { ...place, tab: tabs[section] };
  if (section === 'tasks') return { ...place, tasks: true };
  if (section === 'participants') return { ...place, sharing: true };
  if (section === 'processes' && allowed.processes) return { ...place, panel: 'processes' };
  if (section === 'honorarios' && allowed.honorarios) return { ...place, panel: 'honorarios' };
  return place;
}

/** The value `section` takes in the address for what is on screen; Arquivos is the case's own address. */
export function sectionParam(tab: CaseTab, panel: CasePanel | null): string | null {
  if (panel) return panel;
  return tab === 'files' ? null : tab;
}

/** A row of the case's Conversas: `documents` counts the Lume documents it produced for the case (0: it only cited it). */
export type CaseConversationRow = { id: string; title: string; at: string; documents: number };

/**
 * Conversas of a case: the conversations that cited it (`cited`, from the API) and those that produced
 * one of its Lume documents (`artifacts`), once each, newest first. The panel's live list (`live`) has
 * the last word on the title and the date, so a rename or a new message shows at once.
 */
export function caseConversationRows(
  cited: readonly { id: string; title: string; updatedAt: string }[],
  artifacts: readonly { title: string; updatedAt: string; conversationId?: string | null }[],
  live: readonly { id: string; title: string; updatedAt: string }[],
): CaseConversationRow[] {
  const known = new Map(live.map((item) => [item.id, item]));
  const rows = new Map<string, CaseConversationRow>();
  const later = (a: string, b: string) => (a > b ? a : b);
  for (const item of cited) rows.set(item.id, { id: item.id, title: item.title, at: item.updatedAt, documents: 0 });
  for (const item of artifacts) {
    if (!item.conversationId) continue;
    const current = rows.get(item.conversationId);
    rows.set(item.conversationId, {
      id: item.conversationId, title: current?.title || item.title,
      at: current ? later(current.at, item.updatedAt) : item.updatedAt, documents: (current?.documents ?? 0) + 1,
    });
  }
  return [...rows.values()].map((row) => {
    const current = known.get(row.id);
    return current ? { ...row, title: current.title || row.title, at: current.updatedAt } : row;
  }).sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
}
