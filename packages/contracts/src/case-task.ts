import { z } from 'zod';

const id = z.string().min(1).max(64);
/** A shared task of a case, as the API reads and writes it; the web and the app use these shapes. */
export const caseTaskStatus = z.enum(['pending', 'in_progress', 'completed', 'cancelled']);
export const caseTaskFields = z.object({
  title: z.string().trim().min(2).max(180), notes: z.string().max(4000).default(''),
  status: caseTaskStatus.default('pending'),
  dueOn: z.iso.date().nullable().default(null), assigneeId: id.nullable().default(null),
});
export const caseTaskIdentity = z.object({ caseId: id, activityId: id });
export const caseTaskCreate = caseTaskFields.extend({ caseId: id, idempotencyKey: z.string().min(8).max(128), approvalId: id.optional() }).strict();
export const caseTaskUpdate = caseTaskFields.extend(caseTaskIdentity.shape).extend({ version: z.number().int().positive(), approvalId: id.optional() }).strict();
export const caseTaskDto = caseTaskFields.extend({
  id, caseId: id, visibility: z.literal('case'), version: z.number().int().positive(),
  createdAt: z.string(), updatedAt: z.string(), agentConversationId: id.optional(),
});
export type CaseTask = z.infer<typeof caseTaskDto>;

const DAY = 86_400_000;
const civil = (value: string) => Date.UTC(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10)));

/** Whole days from `today` to `dueOn`, both civil dates ("2026-10-28"). */
export function daysUntil(dueOn: string, today: string) {
  return Math.round((civil(dueOn) - civil(today)) / DAY);
}

/** A deadline within three days, or already past, is urgent. */
export const URGENT_DAYS = 3;
export function isUrgent(dueOn: string, today: string) {
  return daysUntil(dueOn, today) <= URGENT_DAYS;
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
