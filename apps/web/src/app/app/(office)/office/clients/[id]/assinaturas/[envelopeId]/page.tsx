import { officePage } from '@/components/lume/canvas-leaf';
import { requireWorkspace } from '@/lib/session';
import { EnvelopeScreen } from '@/components/sign/envelope-page';

export const metadata = { title: 'Envelope de assinatura' };

/** One envelope of a client: its editor while a draft, then where it is followed. */
async function EnvelopePage({ params }: { params: Promise<{ id: string; envelopeId: string }> }) {
  await requireWorkspace();
  const { id, envelopeId } = await params;
  return <EnvelopeScreen key={`${id}:${envelopeId}`} clientId={id} envelopeId={envelopeId} />;
}

export default officePage('/app/office/clients/[id]/assinaturas/[envelopeId]', EnvelopePage);
