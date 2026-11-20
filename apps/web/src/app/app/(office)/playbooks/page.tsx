import { officePage } from '@/components/lume/canvas-leaf';
import { PlaybooksList } from '@/components/playbooks/playbooks-list';
import { requireWorkspace } from '@/lib/session';
import { playbookAreaOf } from '@/lib/playbooks/catalog';

export const metadata = { title: 'Playbooks' };

async function PlaybooksPage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  await requireWorkspace();
  const { view } = await searchParams;
  return <PlaybooksList area={playbookAreaOf(typeof view === 'string' ? view : null)} />;
}

export default officePage('/app/playbooks', PlaybooksPage);
