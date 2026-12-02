import { officePage } from '@/components/lume/canvas-leaf';
import type { Metadata } from 'next';
import { MemoryPage } from '@/components/profile/memory-page';
import { requireWorkspace } from '@/lib/session';
import { workingMemoryView } from '@/lib/agent-memory';

export const metadata: Metadata = { title: 'Memória da Justisia' };

async function MemoryRoute() {
  const { office, user } = await requireWorkspace();
  const owner = { officeId: office.officeId, userId: user.id };
  const memory = await workingMemoryView(owner);
  return <MemoryPage initial={memory} inferred={[]} />;
}

export default officePage('/app/profile/memory', MemoryRoute);
