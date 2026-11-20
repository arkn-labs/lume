import { z } from 'zod';

const id = z.string().min(1).max(64);
const date = z.iso.date();
const instant = z.iso.datetime({ offset: true });

/** A task or meeting of the Agenda as the web's form, the app's and the Lume's tools write it. */
export const activityFields = {
  kind: z.enum(['task', 'meeting']), title: z.string().trim().min(2).max(180),
  notes: z.string().trim().max(8000).default(''),
  status: z.enum(['pending', 'in_progress', 'completed', 'cancelled']).default('pending'),
  dueOn: date.nullable().default(null), startsAt: instant.nullable().default(null), endsAt: instant.nullable().default(null),
  clientId: id.nullable().default(null), caseId: id.nullable().default(null), assigneeId: id.nullable().default(null),
};
export const activityDto = z.object({ ...activityFields, id, agentConversationId: id.nullable().optional(), version: z.number(), createdAt: z.string(), updatedAt: z.string() });
export const activityData = z.object(activityFields).superRefine((value, ctx) => {
  if (value.kind === 'meeting' ? (!value.startsAt || !value.endsAt || Date.parse(value.endsAt) <= Date.parse(value.startsAt) || value.dueOn !== null) : (value.startsAt !== null || value.endsAt !== null)) {
    ctx.addIssue({ code: 'custom', message: 'Reuniões exigem início e fim posterior; tarefas usam apenas uma data.' });
  }
});
export type AgendaActivity = z.output<typeof activityDto>;
export type ActivityKind = AgendaActivity['kind'];
export type ActivityStatus = AgendaActivity['status'];

/** What the Lume prepared from a description: the fields it could read, every one optional, and the activity it means to change. */
export const proposalPayload = z.object({
  kind: z.enum(['task', 'meeting']).optional(), title: z.string().max(180).optional(), notes: z.string().max(8000).optional(),
  status: z.enum(['pending', 'in_progress', 'completed', 'cancelled']).optional(), dueOn: z.string().nullable().optional(),
  startsAt: z.string().nullable().optional(), endsAt: z.string().nullable().optional(),
  clientId: z.string().nullable().optional(), caseId: z.string().nullable().optional(), assigneeId: z.string().nullable().optional(),
  activityId: z.string().optional(), version: z.number().int().positive().optional(),
});
/** A suggestion of the Lume waiting for the person's review; nothing is saved before `proposals/apply`. */
export const proposalDto = z.object({
  id: z.string(), message: z.string(), referenceAt: z.string(), timeZone: z.string(), operation: z.string(),
  payload: proposalPayload, questions: z.array(z.string()), provenance: z.record(z.string(), z.string()),
  evaluationStatus: z.string(), status: z.string(), version: z.number(), expiresAt: z.number(),
});
export type AgendaProposal = z.infer<typeof proposalDto>;

/** A task's situation in the words of the web board's columns. */
export const statusWords = { pending: 'A fazer', in_progress: 'Em andamento', completed: 'Concluída', cancelled: 'Cancelada' } as const satisfies Record<ActivityStatus, string>;
export const isOpenActivity = (activity: Pick<AgendaActivity, 'status'>) => activity.status === 'pending' || activity.status === 'in_progress';

/** "2026-11-05" for a date in the device's own time zone. */
export function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

const weekdays = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const DAY_MS = 86_400_000;
const noon = (date: string) => new Date(`${date}T12:00:00`);

/** "14/10". */
export const dayMonth = (date: string) => noon(date).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
export const clockTime = (instant: string) => new Date(instant).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
export const addDays = (date: string, days: number) => { const next = noon(date); next.setDate(next.getDate() + days); return localDate(next); };

/**
 * The day in words: "hoje", "amanhã", "ontem", otherwise the weekday ("sexta"). `withDate` adds the
 * date to a weekday outside the coming week ("sexta, 16/10"), for rows whose meta is a time.
 */
export function dayWord(date: string, today: string, { withDate = false } = {}) {
  const days = Math.round((noon(date).getTime() - noon(today).getTime()) / DAY_MS);
  if (days === 0) return 'hoje';
  if (days === 1) return 'amanhã';
  if (days === -1) return 'ontem';
  const weekday = weekdays[noon(date).getDay()];
  return withDate && (days < 0 || days > 6) ? `${weekday}, ${dayMonth(date)}` : weekday;
}

/** "Terça-feira, 6 de outubro". */
export function longDate(date: string) {
  const label = noon(date).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** When an activity happens, as a civil date: a task's due date, a meeting's local start. */
export const activityDate = (activity: AgendaActivity) => activity.kind === 'meeting' ? localDate(new Date(activity.startsAt!)) : activity.dueOn;

/** An open task due today or earlier carries the urgent dot. */
export const isUrgent = (activity: AgendaActivity, today: string) => isOpenActivity(activity) && Boolean(activity.dueOn) && activity.dueOn! <= today;

/**
 * The zone's name in Portuguese ("Horário de Brasília"), for text a person reads, instead of its
 * IANA id ("America/Sao_Paulo"). Falls back to the id when the runtime has no name for it.
 */
export function timeZoneLabel(timeZone: string, now = new Date()): string {
  if (!timeZone) return '';
  try {
    const name = new Intl.DateTimeFormat('pt-BR', { timeZone, timeZoneName: 'longGeneric' })
      .formatToParts(now).find(part => part.type === 'timeZoneName')?.value;
    // Some ICU builds call the generic name "Horário Padrão de …"; the zone has no summer time to tell apart.
    return name ? name.replace(/^Horário Padrão /, 'Horário ') : timeZone;
  } catch {
    return timeZone;
  }
}

/** Civil dates for tasks; half-open local-day overlap for meetings, including DST. */
export function occursOn(activity: AgendaActivity, day: string) {
  if (activity.kind === 'task') return activity.dueOn === day;
  const [year, month, date] = day.split('-').map(Number);
  const start = new Date(year, month - 1, date);
  const end = new Date(year, month - 1, date + 1);
  return !!activity.startsAt && !!activity.endsAt && new Date(activity.startsAt) < end && new Date(activity.endsAt) > start;
}

export type DayMark = 'late' | 'soon' | 'later';

/**
 * One mark per activity on each day of the month. An open deadline already late shows on today, in
 * red, because it has no later day to wait on; today's and tomorrow's are amber, the rest neutral.
 */
export function monthMarks(activities: readonly AgendaActivity[], today: string, tomorrow: string) {
  const marks: Record<string, DayMark[]> = {};
  const add = (day: string, mark: DayMark) => { (marks[day] ??= []).push(mark); };
  for (const item of activities) {
    if (item.kind === 'meeting') { if (item.startsAt) add(localDate(new Date(item.startsAt)), 'later'); continue; }
    if (!item.dueOn || item.status === 'cancelled') continue;
    const open = item.status !== 'completed';
    if (open && item.dueOn < today) add(today, 'late');
    else add(item.dueOn, open && item.dueOn <= tomorrow ? 'soon' : 'later');
  }
  const order: Record<DayMark, number> = { late: 0, soon: 1, later: 2 };
  for (const day of Object.keys(marks)) marks[day]!.sort((a, b) => order[a] - order[b]);
  return marks;
}

/** How many activities fall on each day of a month ("2026-11"), for the month card's dots; days without any are left out. */
export function calendarDays(month: string, activities: AgendaActivity[]) {
  const [year, index] = month.split('-').map(Number);
  const result: Record<string, number> = {};
  for (let date = new Date(year, index - 1, 1); date.getMonth() === index - 1; date = new Date(year, index - 1, date.getDate() + 1)) {
    const day = localDate(date);
    const count = activities.filter(activity => occursOn(activity, day)).length;
    if (count) result[day] = count;
  }
  return result;
}
