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
