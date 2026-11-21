import { officePage } from '@/components/lume/canvas-leaf';
import { requireWorkspace } from '@/lib/session';
import { NewEnvelope } from '@/components/sign/envelope-new';

export const metadata = { title: 'Pedir assinatura' };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (value: string | string[] | undefined) => typeof value === 'string' && value ? value : undefined;

/** A new signature envelope for a client; `documento`, `nome` and `caso` start it on a Cofre PDF and its case. */
async function NewEnvelopePage({ params, searchParams }: Props) {
  await requireWorkspace();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  return <NewEnvelope key={id} clientId={id} preset={{ documentId: one(query.documento), name: one(query.nome), caseId: one(query.caso) }} />;
}

export default officePage('/app/office/clients/[id]/assinaturas/nova', NewEnvelopePage);
