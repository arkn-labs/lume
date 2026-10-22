import { requireWorkspace } from '@/lib/session';
import { AgendaWorkspace } from '@/components/agenda-workspace';
import { CollaborationPanel } from '@/components/collaboration-panel';
import { OfficeActivity } from '@/components/office-activity';
import { officePage } from '@/components/lume/canvas-leaf';
import { auditCategories, type AuditCategory } from '@/lib/office-audit/catalog';

type Params = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const titles: Record<string, string> = { tasks: 'Tarefas', calendar: 'Agenda', clients: 'Clientes', associates: 'Associados', invites: 'Convites', activity: 'Atividade' };

export async function generateMetadata({ searchParams }: Params) {
  const { view } = await searchParams;
  return { title: (typeof view === 'string' && titles[view]) || 'Tarefas' };
}

async function AgendaPage({ searchParams }: Params) {
  await requireWorkspace();
  const params = await searchParams;
  const value = (key: string) => typeof params[key] === 'string' ? params[key] as string : '';
  const peopleView = value('view');
  if (peopleView === 'activity') {
    const category = value('categoria');
    const days = value('dias');
    return <OfficeActivity initial={{
      category: (auditCategories as readonly string[]).includes(category) ? category as AuditCategory : '',
      actor: /^[A-Za-z0-9_-]{1,64}$/.test(value('pessoa')) ? value('pessoa') : 'todos',
      days: days === '7' || days === '90' ? days : '30',
    }} />;
  }
  if (peopleView === 'associates' || peopleView === 'invites') return <CollaborationPanel key={peopleView} view={peopleView} />;
  const view = value('view') === 'calendar' ? 'calendar' : value('view') === 'clients' ? 'clients' : 'tasks';
  return <AgendaWorkspace key={JSON.stringify([value('caseId'), value('clientId'), value('activityId'), value('proposalId'), value('personalEventId'), view, value('action')])} initialTaskLayout={value('layout') === 'kanban' ? 'kanban' : 'list'} initialView={view} initialAction={value('action')} initialCaseId={value('caseId')} initialClientId={value('clientId')} initialActivityId={value('activityId')} initialProposalId={value('proposalId')} initialPersonalEventId={value('personalEventId')} />;
}

export default officePage('/app/agenda', AgendaPage);
