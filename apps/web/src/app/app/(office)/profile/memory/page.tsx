import { officePage } from '@/components/lume/canvas-leaf';
import type { Metadata } from 'next';
import { MemoryPage } from '@/components/profile/memory-page';
import { requireWorkspace } from '@/lib/session';
import { workingMemoryView } from '@/lib/agent-memory';
import { honchoCard } from '@/lib/honcho-memory';

export const metadata: Metadata = { title: 'Memória da Justisia' };

async function MemoryRoute() {
  const { office, user } = await requireWorkspace();
  const owner = { officeId: office.officeId, userId: user.id };
  const [memory, inferred] = await Promise.all([workingMemoryView(owner), honchoCard(owner)]);
  return <MemoryPage initial={memory} inferred={inferred} />;
}

export default officePage('/app/profile/memory', MemoryRoute);
