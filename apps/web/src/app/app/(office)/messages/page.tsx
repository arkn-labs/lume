import { officePage } from '@/components/lume/canvas-leaf';
import { Suspense } from 'react';
import { requireWorkspace } from '@/lib/session';
import { MessagesInbox } from '@/components/messaging/inbox';
import { isWhatsAppEnabled } from '@/lib/whatsapp/rollout';

export const metadata = { title: 'Mensagens' };

async function MessagesPage() {
  const { office } = await requireWorkspace();
  const whatsappEnabled = await isWhatsAppEnabled(office.officeId);
  return <Suspense fallback={<p role="status" className="px-5 py-6 text-sm text-muted-foreground md:px-10">Carregando mensagens…</p>}>
    <MessagesInbox whatsappEnabled={whatsappEnabled} />
  </Suspense>;
}

export default officePage('/app/messages', MessagesPage);
