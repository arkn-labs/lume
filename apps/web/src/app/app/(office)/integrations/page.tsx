import { officePage } from '@/components/lume/canvas-leaf';
import { requireWorkspace } from '@/lib/session';
import { IntegrationsPanel } from '@/components/google/integrations-panel';
import { WhatsAppConnectionPanel } from '@/components/whatsapp/connection-panel';

export const metadata = { title: 'Integrações' };
async function IntegrationsPage() {
  await requireWorkspace();
  return <IntegrationsPanel><WhatsAppConnectionPanel /></IntegrationsPanel>;
}

export default officePage('/app/integrations', IntegrationsPage);
