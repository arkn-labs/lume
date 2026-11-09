import { localDate, type AgendaActivity } from '@k5/contracts/agenda';
import type { HonorarioInstallment, HonorariosList } from '@k5/contracts/honorarios';
import { actsPhrase, courtLine, groupByProcess, processTitle, type PublicationFacts } from '@k5/contracts/judicial/publication-display';
import { listActivities } from './agenda';
import { ApiRequestError, apiJson } from './api';
import { listHonorarios } from './honorarios';

const LIST_LIMIT = 50;

/** The person's civil day on the phone, as the web's Agenda reads it in the browser's zone. */
export type Day = { today: string; tomorrow: string; monthEnd: string; start: Date; end: Date; weekEnd: Date };

export function dayOf(now: Date): Day {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const weekEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
  return { today: localDate(start), tomorrow: localDate(end), monthEnd: localDate(new Date(now.getFullYear(), now.getMonth() + 1, 0)), start, end, weekEnd };
}

/** A task of a shared case, due by today, as `/api/home` lists it. */
export type CaseTask = { id: string; caseId: string; caseName: string; title: string; dueOn: string };
/** A publication of the day: the DJEN's facts and the case it belongs to, when linked. */
export type DayPublication = PublicationFacts & { caseId: string | null; caseName: string | null };

/** Where a line of "Para hoje" opens in the app. */
export type TodayTarget =
  | { kind: 'task'; activity: AgendaActivity }
  | { kind: 'meeting'; activity: AgendaActivity }
  | { kind: 'case-task'; caseId: string }
  | { kind: 'fee'; agreementId: string };

/** One line of "Para hoje": something that needs the person today, as the web's TodayItem. */
export type TodayItem = {
  key: string; title: string; detail: string | null;
  /** The text at the end: "hoje", "15:00", "07/10". */
  when: string;
  /** Why it is urgent, for screen readers; the brand dot says it to the eye. */
  urgent: string | null;
  target: TodayTarget;
  sortAt: number;
};

/** One line of "Publicações de hoje": a proceeding, the acts published for it and where. */
export type PublicationRow = { key: string; title: string; detail: string | null; count: number; caseId: string | null };

/**
 * What the day reads; `null` is a part the office cannot open (a closed module), not a failure.
 * The publications fail on their own, as the web's section, so the rest of the day still shows.
 */
export type DaySources = {
  tasks: AgendaActivity[]; caseTasks: CaseTask[]; partialCaseTasks: boolean; meetings: AgendaActivity[];
  fees: HonorariosList | null; publications: DayPublication[] | null; publicationsFailed: boolean;
};

const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
// A dated item without a time sorts after the timed ones of its day.
const endOf = (date: string) => new Date(`${date}T23:59:59.999`).getTime();
const clock = (instant: Date) => instant.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const joined = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ') || null;
// A module the person cannot open has nothing for them today.
const closed = (cause: unknown) => cause instanceof ApiRequestError && (cause.status === 403 || cause.status === 404);
const unlessClosed = <T>(read: Promise<T>) => read.catch((cause: unknown) => { if (closed(cause)) return null; throw cause; });

function taskItem(task: AgendaActivity, day: Day, caseNames: Record<string, string>): TodayItem | null {
  if (!task.dueOn) return null;
  const late = task.dueOn < day.today;
  return {
    key: `task:${task.id}`, title: task.title, detail: task.caseId ? caseNames[task.caseId] ?? null : null,
    when: late ? shortDate(task.dueOn) : 'hoje', urgent: late ? 'Atrasada' : null,
    target: { kind: 'task', activity: task }, sortAt: endOf(task.dueOn),
  };
}

function caseTaskItem(task: CaseTask, day: Day): TodayItem {
  const late = task.dueOn < day.today;
  return {
    key: `case-task:${task.id}`, title: task.title, detail: task.caseName,
    when: late ? shortDate(task.dueOn) : 'hoje', urgent: late ? 'Atrasada' : null,
    target: { kind: 'case-task', caseId: task.caseId }, sortAt: endOf(task.dueOn),
  };
}

function meetingItem(meeting: AgendaActivity, day: Day, caseNames: Record<string, string>): TodayItem | null {
  if (!meeting.startsAt) return null;
  const starts = new Date(meeting.startsAt);
  return {
    key: `meeting:${meeting.id}`, title: meeting.title, detail: meeting.caseId ? caseNames[meeting.caseId] ?? null : null,
    // A meeting that began before today and is still on shows the day, not yesterday's time.
    when: starts < day.start ? 'hoje' : clock(starts), urgent: null,
    target: { kind: 'meeting', activity: meeting }, sortAt: starts.getTime(),
  };
}

function feeItem(fee: HonorarioInstallment, day: Day): TodayItem {
  const late = fee.dueOn < day.today;
  const due = late ? 'venceu' : fee.dueOn === day.today ? 'vence hoje' : 'vence amanhã';
  const name = fee.installmentCount > 1 ? `Parcela ${fee.number} de ${fee.installmentCount}` : 'Parcela única';
  return {
    key: `fee:${fee.id}`, title: `${name} ${due}`, detail: joined(fee.clientName, money(fee.pendingCents)),
    when: shortDate(fee.dueOn), urgent: late ? 'Vencida' : null,
    target: { kind: 'fee', agreementId: fee.agreementId }, sortAt: endOf(fee.dueOn),
  };
}

/** Today's meetings: the open ones of the week that start before tomorrow. */
export const todayMeetings = (meetings: AgendaActivity[], day: Day) => meetings.filter(item => item.startsAt && new Date(item.startsAt) < day.end);

/** What needs the person today, urgent items first, then in the order the day brings them: the web's `todayItems`. */
export function todayItems(sources: DaySources, day: Day, now: Date, caseNames: Record<string, string>): TodayItem[] {
  const items = [
    ...sources.tasks.filter(task => task.status !== 'completed').map(task => taskItem(task, day, caseNames)),
    ...sources.caseTasks.map(task => caseTaskItem(task, day)),
    ...todayMeetings(sources.meetings, day).filter(item => new Date(item.endsAt ?? item.startsAt!) >= now).map(item => meetingItem(item, day, caseNames)),
    ...(sources.fees?.installments ?? []).filter(fee => fee.dueOn <= day.tomorrow).map(fee => feeItem(fee, day)),
  ].filter((item): item is TodayItem => item !== null);
  return items.sort((a, b) => Number(!a.urgent) - Number(!b.urgent) || a.sortAt - b.sortAt || a.key.localeCompare(b.key));
}

/** The day's publications by proceeding, newest first as they arrive: the web's `publicationRows`. */
export function publicationRows(publications: DayPublication[]): PublicationRow[] {
  return groupByProcess(publications).map(group => {
    const first = group.publications[0];
    const caseName = group.publications.find(item => item.caseName)?.caseName ?? null;
    return {
      key: group.key, title: processTitle({ ...first, caseName }), count: group.publications.length,
      detail: joined(actsPhrase(group.publications), courtLine(first)),
      caseId: group.publications.find(item => item.caseId)?.caseId ?? null,
    };
  });
}

/** Reads the day as the web's Agenda: open tasks due by today, the week's meetings, the month's fees, shared-case tasks and the publications. */
export async function loadDay(day: Day): Promise<DaySources> {
  const [tasks, meetings, fees, home, publications] = await Promise.all([
    listActivities({ kind: 'task', openOnly: true, dueTo: day.today, limit: LIST_LIMIT }),
    listActivities({ kind: 'meeting', openOnly: true, from: day.start.toISOString(), to: day.weekEnd.toISOString(), limit: LIST_LIMIT }),
    unlessClosed(listHonorarios({ view: 'pending', dueTo: day.monthEnd, limit: LIST_LIMIT, offset: 0 })),
    apiJson<{ tasks: CaseTask[]; partial: { tasks: boolean } }>(`/api/home?today=${day.today}`),
    unlessClosed(apiJson<{ publications: DayPublication[] }>(`/api/judicial/publications?from=${day.today}&to=${day.today}&limit=${LIST_LIMIT}`))
      .then(found => ({ found, failed: false }), () => ({ found: null, failed: true })),
  ]);
  return {
    tasks: tasks.activities, meetings: meetings.activities, fees, caseTasks: home.tasks, partialCaseTasks: home.partial.tasks,
    publications: publications.found?.publications ?? (publications.failed ? [] : null), publicationsFailed: publications.failed,
  };
}
