import { downloadRecipientSignEnvelope, signRecipientDownload } from '@/lib/sign/downloads';
import { publicSignRoute, signPdfResponse } from '@/lib/sign/http';
import { requireSignToken } from '@/lib/sign/tokens';

export function GET(request: Request, { params }: { params: Promise<{ kind: string }> }) {
  return publicSignRoute(request, 'download', async () => {
    const token = requireSignToken(new URL(request.url).searchParams.get('token'));
    const { kind } = await params;
    return signPdfResponse(await downloadRecipientSignEnvelope(token, signRecipientDownload.parse(kind)));
  });
}
