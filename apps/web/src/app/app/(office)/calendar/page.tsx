import { requireWorkspace } from '@/lib/session';
import { AgendaWorkspace } from '@/components/agenda-workspace';
import { officePage } from '@/components/lume/canvas-leaf';
import { calendarSections } from '@k5/contracts/office-routes';
import { calendarViewOf } from '@k5/contracts/office-routes';

type Params = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Params) {
  const { view } = await searchParams;
  const slug = calendarViewOf(typeof view === 'string' ? view : null);
  return { title: calendarSections.find((section) => section.slug === slug)!.label };
}

async function CalendarPage({ searchParams }: Params) {
  await requireWorkspace();
  const params = await searchParams;
  const value = (key: string) => typeof params[key] === 'string' ? params[key] as string : '';
  const view = calendarViewOf(value('view'));
  return <AgendaWorkspace key={JSON.stringify([value('caseId'), value('clientId'), value('activityId'), value('proposalId'), value('personalEventId'), view, value('action')])} initialTaskLayout={value('layout') === 'kanban' ? 'kanban' : 'list'} initialView={view} initialAction={value('action')} initialCaseId={value('caseId')} initialClientId={value('clientId')} initialActivityId={value('activityId')} initialProposalId={value('proposalId')} initialPersonalEventId={value('personalEventId')} />;
}

export default officePage('/app/calendar', CalendarPage);
