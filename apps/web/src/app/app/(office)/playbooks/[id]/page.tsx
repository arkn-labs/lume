import { notFound } from 'next/navigation';
import { officePage } from '@/components/lume/canvas-leaf';
import { PlaybookDetail } from '@/components/playbooks/playbook-detail';
import { requireWorkspace } from '@/lib/session';
import { PLAYBOOKS } from '@/lib/playbooks/catalog';
import { playbookScreen } from '@/lib/playbooks/screens';

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params) {
  const { id } = await params;
  return { title: PLAYBOOKS.find((playbook) => playbook.id === id)?.label ?? 'Playbooks' };
}

async function PlaybookPage({ params }: Params) {
  await requireWorkspace();
  const { id } = await params;
  const summary = PLAYBOOKS.find((playbook) => playbook.id === id);
  const screen = playbookScreen(id);
  if (!summary || !screen) notFound();
  return <PlaybookDetail summary={summary} screen={screen} />;
}

export default officePage('/app/playbooks/[id]', PlaybookPage);
