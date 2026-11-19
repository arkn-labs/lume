import type { CaseTask } from '@/lib/case-tasks/contracts';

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

const DAY = 86_400_000;
const civil = (value: string) => Date.UTC(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10)));

/** Whole days from `today` to `dueOn`, both civil dates ("2026-10-28"). */
export function daysUntil(dueOn: string, today: string) {
  return Math.round((civil(dueOn) - civil(today)) / DAY);
}

/** How a deadline reads in color: late in red, today or tomorrow in amber, later neutral. */
export type DeadlineTone = 'danger' | 'warning' | 'muted';
export function deadlineTone(dueOn: string, today: string): DeadlineTone {
  const days = daysUntil(dueOn, today);
  return days < 0 ? 'danger' : days <= 1 ? 'warning' : 'muted';
}

/** How many deadlines the line of a case's Prazos draws before the rest fold into a list. */
export const TIMELINE_SHOWN = 4;

export type TimelineMark = { kind: 'today' } | { kind: 'deadline'; task: CaseTask; phrase: string; tone: DeadlineTone };

/**
 * The line of a case's Prazos, from deadlines already sorted nearest first: late ones, then today,
 * then what is ahead. Today has its own mark unless a deadline falling on it already says "hoje".
 */
export function deadlineTimeline(deadlines: readonly CaseTask[], today: string, shown = TIMELINE_SHOWN): TimelineMark[] {
  const marks: TimelineMark[] = deadlines.slice(0, shown).map((task) => ({ kind: 'deadline', task, phrase: deadlinePhrase(task.dueOn!, today), tone: deadlineTone(task.dueOn!, today) }));
  if (!marks.length || deadlines.some((task) => task.dueOn === today)) return marks;
  const firstAhead = deadlines.slice(0, shown).findIndex((task) => task.dueOn! > today);
  marks.splice(firstAhead === -1 ? marks.length : firstAhead, 0, { kind: 'today' });
  return marks;
}

/** The deadline in words: "hoje", "amanhã", "em 3 dias", "venceu ontem", "venceu há 4 dias", or "09/11". */
export function deadlinePhrase(dueOn: string, today: string) {
  const days = daysUntil(dueOn, today);
  if (days === 0) return 'hoje';
  if (days === 1) return 'amanhã';
  if (days === -1) return 'venceu ontem';
  if (days < 0) return `venceu há ${-days} dias`;
  if (days <= 7) return `em ${days} dias`;
  return `${dueOn.slice(8, 10)}/${dueOn.slice(5, 7)}`;
}

const open = (task: CaseTask) => task.status === 'pending' || task.status === 'in_progress';
export const DONE_SHOWN = 5;

/**
 * The aside's two task lists, without repeating a task: Prazos are the open tasks with a due date,
 * nearest first; Tarefas are the open ones without a date, then the latest done ones (struck through).
 * Cancelled tasks show in neither.
 */
export function asideTasks(tasks: readonly CaseTask[]) {
  const deadlines = tasks.filter(task => open(task) && task.dueOn).sort((a, b) => a.dueOn!.localeCompare(b.dueOn!) || a.title.localeCompare(b.title));
  const undated = tasks.filter(task => open(task) && !task.dueOn);
  const done = tasks.filter(task => task.status === 'completed').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, DONE_SHOWN);
  return { deadlines, todo: [...undated, ...done] };
}

/** Today in the office's time zone, as a civil date. */
export const officeToday = (now = Date.now()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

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
