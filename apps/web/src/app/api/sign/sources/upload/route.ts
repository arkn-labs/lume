import { after } from 'next/server';
import { drainQueuedDocument } from '@/lib/vault';
import { vaultUploadForm } from '@/lib/vault-upload-request';
import { officeSignRoute, signJson } from '@/lib/sign/http';
import { uploadSignSource } from '@/lib/sign/source-search';

export const runtime = 'nodejs';

/** A PDF from the computer for a signature request: `?clientId&caseId`, the file in the body as the Cofre's upload sends it. */
export function POST(request: Request) {
  return officeSignRoute(request, true, async context => {
    const query = new URL(request.url).searchParams;
    const form = await vaultUploadForm(request);
    const document = await uploadSignSource(context, { clientId: query.get('clientId') ?? '', caseId: query.get('caseId') || null, file: form.get('file') });
    // The new file is read and indexed like any other upload; `after` keeps the runtime alive for it.
    after(() => drainQueuedDocument(context.officeId, document.id));
    return signJson(document, 201);
  });
}
