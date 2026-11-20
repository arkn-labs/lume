export { asideTasks, daysUntil, deadlinePhrase, deadlineTimeline, deadlineTone, DONE_SHOWN, isUrgent, officeToday, TIMELINE_SHOWN, URGENT_DAYS, type DeadlineTone, type TimelineMark } from '@k5/contracts/case-task';

/** The tabs of a case, including personal publication triage. */
export type CaseTab = 'files' | 'conversations' | 'notes' | 'triage';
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

const tabs: Record<string, CaseTab> = { files: 'files', artifacts: 'files', all: 'files', overview: 'files', references: 'files', pages: 'notes', notes: 'notes', conversations: 'conversations', triage: 'triage' };

/**
 * Where an address's `section` lands now that a case is tabs and an aside. Older links keep working:
 * Visão geral, Artefatos and Referências open Arquivos, Notas (`pages`) opens Notas, Tarefas lights the
 * aside's tasks, Participantes opens the share dialog, and Processos and Honorários open from the menu
 * when they are allowed. Anything else is Arquivos.
 */
export function casePlace(section: string | null | undefined, allowed: { processes: boolean; honorarios: boolean }): CasePlace {
  const place: CasePlace = { tab: 'files', panel: null, tasks: false, sharing: false };
  if (!section) return place;
  if (Object.hasOwn(tabs, section)) return { ...place, tab: tabs[section] };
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

// The case's Conversas rows, shared with the native app.
export { caseConversationRows, type CaseConversationRow } from '@k5/contracts/case-conversations';
