import { envelopeId } from '@/lib/sign/contracts';
import { officeSignRoute, signJson } from '@/lib/sign/http';
import { fileSignEnvelopeInVault } from '@/lib/sign/vault-archive';
import { limitedJson } from '@/lib/workspace-api';

/** "Salvar no Cofre": `{ caseId }` files a completed envelope's copies in that case of its client. */
export function POST(request: Request, { params }: { params: Promise<{ envelopeId: string }> }) {
  return officeSignRoute(request, true, async context =>
    signJson({ vaultArchive: await fileSignEnvelopeInVault(context, envelopeId.parse((await params).envelopeId), await limitedJson(request)) }));
}
