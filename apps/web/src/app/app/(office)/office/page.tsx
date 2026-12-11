import { requireWorkspace } from '@/lib/session';
import { AgendaWorkspace } from '@/components/agenda-workspace';
import { CollaborationPanel } from '@/components/collaboration-panel';
import { OfficeActivity } from '@/components/office-activity';
import { OfficeBrand } from '@/components/office-brand';
import { officePage } from '@/components/lume/canvas-leaf';
import { auditCategories, type AuditCategory } from '@/lib/office-audit/catalog';
import { officeSections } from '@/lib/navigation';
import { officeViewOf } from '@/lib/office-routes';

type Params = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Params) {
  const { view } = await searchParams;
  const slug = officeViewOf(typeof view === 'string' ? view : null);
  return { title: officeSections.find((section) => section.slug === slug)!.label };
}

async function OfficePage({ searchParams }: Params) {
  await requireWorkspace();
  const params = await searchParams;
  const value = (key: string) => typeof params[key] === 'string' ? params[key] as string : '';
  const view = officeViewOf(value('view'));
  if (view === 'activity') {
    const category = value('categoria');
    const days = value('dias');
    return <OfficeActivity initial={{
      category: (auditCategories as readonly string[]).includes(category) ? category as AuditCategory : '',
      actor: /^[A-Za-z0-9_-]{1,64}$/.test(value('pessoa')) ? value('pessoa') : 'todos',
      days: days === '7' || days === '90' ? days : '30',
    }} />;
  }
  if (view === 'associates') return <CollaborationPanel />;
  if (view === 'brand') return <OfficeBrand />;
  return <AgendaWorkspace key={value('action')} initialView="clients" initialAction={value('action')} initialCaseId="" initialClientId="" initialActivityId="" />;
}

export default officePage('/app/office', OfficePage);
