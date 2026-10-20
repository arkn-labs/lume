import { officePage } from '@/components/lume/canvas-leaf';
import { PublicationsPanel } from '@/components/publications/panel';

export const metadata = { title: 'Processos' };

function PublicationsPage() {
  return <PublicationsPanel />;
}

export default officePage('/app/publications', PublicationsPage);
