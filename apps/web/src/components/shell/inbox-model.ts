import type { AgendaActivity } from '@/lib/capabilities/agenda';

export type InboxFilter = 'all' | 'overdue' | 'today';

export type InboxGroups = {
  overdue: AgendaActivity[];
  today: AgendaActivity[];
  upcoming: AgendaActivity[];
  counts: { all: number; overdue: number; today: number };
};

export type InboxSectionKey = 'overdue' | 'today' | 'upcoming';

export type InboxSection = { key: InboxSectionKey; tasks: AgendaActivity[] };

function compareInboxTasks(a: AgendaActivity, b: AgendaActivity): number {
  if (a.dueOn !== b.dueOn) {
    if (a.dueOn === null) return 1;
    if (b.dueOn === null) return -1;
    return a.dueOn < b.dueOn ? -1 : 1;
  }
  if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? 1 : -1;
  const byTitle = a.title.localeCompare(b.title, 'pt-BR');
  if (byTitle !== 0) return byTitle;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function groupInboxTasks(activities: readonly AgendaActivity[], todayIso: string): InboxGroups {
  const overdue: AgendaActivity[] = [];
  const today: AgendaActivity[] = [];
  const upcoming: AgendaActivity[] = [];

  for (const activity of activities) {
    if (activity.kind !== 'task') continue;
    if (activity.status !== 'pending' && activity.status !== 'in_progress') continue;
    if (activity.dueOn !== null && activity.dueOn < todayIso) overdue.push(activity);
    else if (activity.dueOn === todayIso) today.push(activity);
    else upcoming.push(activity);
  }

  overdue.sort(compareInboxTasks);
  today.sort(compareInboxTasks);
  upcoming.sort(compareInboxTasks);

  return {
    overdue,
    today,
    upcoming,
    counts: { all: overdue.length + today.length + upcoming.length, overdue: overdue.length, today: today.length },
  };
}

export function visibleInboxGroups(groups: InboxGroups, filter: InboxFilter): InboxSection[] {
  const all: InboxSection[] = [
    { key: 'overdue', tasks: groups.overdue },
    { key: 'today', tasks: groups.today },
    { key: 'upcoming', tasks: groups.upcoming },
  ];
  if (filter === 'overdue') return all.filter((section) => section.key === 'overdue');
  if (filter === 'today') return all.filter((section) => section.key === 'today');
  return all;
}
