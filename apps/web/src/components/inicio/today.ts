import { localDate } from '@/lib/calendar-days';
import type { AgendaActivity } from '@/lib/capabilities/agenda';
import type { CapabilityOutput } from '@/lib/capabilities/contracts';
import type { HonorarioInstallment } from '@/lib/honorarios/contracts';
import { calendarHref, taskHref } from '@k5/contracts/office-routes';
import { actsPhrase, courtLine, groupByProcess, processTitle } from '@/lib/judicial/publication-display';

export type JudicialPublication = CapabilityOutput<'k5_judicial_list_publications'>['publications'][number];

export type TodayKind = 'task' | 'case-task' | 'meeting' | 'fee';

/** One line of the Hoje list: something that needs the person today, from the office's own data. */
export type TodayItem = {
  key: string;
  kind: TodayKind;
  title: string;
  detail: string | null;
  /** The mono text at the end: "hoje", "15:00", "07/10". */
  when: string;
  dateTime: string;
  /** Why it is urgent, in words for screen readers; the brand dot says it to the eye. */
  urgent: string | null;
  href: string;
  sortAt: number;
  /** Open tasks carry their activity, so the row can complete them. */
  activity?: AgendaActivity;
  /** A task of a shared case, completed through its case. */
  caseTask?: { id: string; caseId: string };
};

/** A task of a shared case, due by today, as the home overview lists it. */
export type CaseTask = { id: string; caseId: string; caseName: string; title: string; dueOn: string };

export type TodaySources = {
  tasks: AgendaActivity[];
  caseTasks: CaseTask[];
  meetings: AgendaActivity[];
  fees: HonorarioInstallment[];
};

/** The person's civil day, in the browser's zone like the rest of the agenda. */
export type Day = { today: string; tomorrow: string; start: Date; end: Date };

export function dayOf(now: Date): Day {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return { today: localDate(start), tomorrow: localDate(end), start, end };
}

const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
// A dated item without a time sorts after the timed ones of its day.
const endOf = (date: string) => new Date(`${date}T23:59:59.999`).getTime();
const clock = (instant: Date) => instant.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const joined = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ') || null;

function taskItem(task: AgendaActivity, day: Day, caseNames: Record<string, string>): TodayItem | null {
  if (!task.dueOn) return null;
  const late = task.dueOn < day.today;
  return {
    key: `task:${task.id}`, kind: 'task', title: task.title,
    detail: task.caseId ? caseNames[task.caseId] ?? null : null,
    when: late ? shortDate(task.dueOn) : 'hoje', dateTime: task.dueOn,
    urgent: late ? 'Vencida' : null,
    href: taskHref(task.id),
    sortAt: endOf(task.dueOn), activity: task,
  };
}

function caseTaskItem(task: CaseTask, day: Day): TodayItem {
  const late = task.dueOn < day.today;
  return {
    key: `case-task:${task.id}`, kind: 'case-task', title: task.title, detail: task.caseName,
    when: late ? shortDate(task.dueOn) : 'hoje', dateTime: task.dueOn,
    urgent: late ? 'Vencida' : null,
    href: `/app/vault/cases/${encodeURIComponent(task.caseId)}?section=tasks&task=${encodeURIComponent(task.id)}`,
    sortAt: endOf(task.dueOn), caseTask: { id: task.id, caseId: task.caseId },
  };
}

function meetingItem(meeting: AgendaActivity, day: Day, caseNames: Record<string, string>): TodayItem | null {
  if (!meeting.startsAt) return null;
  const starts = new Date(meeting.startsAt);
  return {
    key: `meeting:${meeting.id}`, kind: 'meeting', title: meeting.title,
    detail: meeting.caseId ? caseNames[meeting.caseId] ?? null : null,
    // A meeting that began before today and is still on shows the day, not yesterday's time.
    when: starts < day.start ? 'hoje' : clock(starts), dateTime: meeting.startsAt,
    urgent: null,
    href: calendarHref('calendar', { activityId: meeting.id }),
    sortAt: starts.getTime(),
  };
}

function feeItem(fee: HonorarioInstallment, day: Day): TodayItem {
  const late = fee.dueOn < day.today;
  const due = late ? 'venceu' : fee.dueOn === day.today ? 'vence hoje' : 'vence amanhã';
  const name = fee.installmentCount > 1 ? `Parcela ${fee.number} de ${fee.installmentCount}` : 'Parcela única';
  return {
    key: `fee:${fee.id}`, kind: 'fee', title: `${name} ${due}`,
    detail: joined(fee.clientName, money(fee.pendingCents)),
    when: shortDate(fee.dueOn), dateTime: fee.dueOn,
    urgent: late ? 'Vencida' : null,
    href: `/app/honorarios?agreementId=${encodeURIComponent(fee.agreementId)}`,
    sortAt: endOf(fee.dueOn),
  };
}

/** What needs the person today: urgent items first, then in the order the day brings them. */
export function todayItems(sources: TodaySources, day: Day, caseNames: Record<string, string>): TodayItem[] {
  const items = [
    ...sources.tasks.map((task) => taskItem(task, day, caseNames)),
    ...sources.caseTasks.map((task) => caseTaskItem(task, day)),
    ...sources.meetings.map((meeting) => meetingItem(meeting, day, caseNames)),
    ...sources.fees.filter((fee) => fee.dueOn <= day.tomorrow).map((fee) => feeItem(fee, day)),
  ].filter((item): item is TodayItem => item !== null);
  return items.sort((a, b) => Number(!a.urgent) - Number(!b.urgent) || a.sortAt - b.sortAt || a.key.localeCompare(b.key));
}

/** One line of "Publicações de hoje": a proceeding, the acts published for it and where. */
export type PublicationRow = { key: string; title: string; detail: string | null; count: number; href: string };

/**
 * The day's publications by proceeding, newest first as they arrive. A linked case opens the case;
 * the rest open Processos on the proceeding.
 */
export function publicationRows(publications: JudicialPublication[]): PublicationRow[] {
  return groupByProcess(publications).map((group) => {
    const first = group.publications[0];
    const caseId = group.publications.find((item) => item.caseId)?.caseId;
    const caseName = group.publications.find((item) => item.caseName)?.caseName ?? null;
    return {
      key: group.key, title: processTitle({ ...first, caseName }), count: group.publications.length,
      detail: joined(actsPhrase(group.publications), courtLine(first)),
      href: caseId ? `/app/vault/cases/${encodeURIComponent(caseId)}`
        : group.cnjNumber ? `/app/publications?processo=${encodeURIComponent(group.cnjNumber)}` : '/app/publications',
    };
  });
}

/** "Terça-feira, 6 de outubro". */
export function dateLine(now: Date) {
  const text = now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** When a case changed, as the card says it: "atualizado há 1 h", "atualizado ontem". */
export function updatedLabel(updatedAt: string, now: Date) {
  const at = new Date(updatedAt);
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
  const day = dayOf(now);
  if (minutes < 1) return 'atualizado agora';
  if (minutes < 60) return `atualizado há ${minutes} min`;
  if (at >= day.start) return `atualizado há ${Math.floor(minutes / 60)} h`;
  if (at >= new Date(day.start.getFullYear(), day.start.getMonth(), day.start.getDate() - 1)) return 'atualizado ontem';
  return `atualizado em ${shortDate(localDate(at))}`;
}

export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? '').slice(0, 2);
  return letters.toUpperCase();
}
