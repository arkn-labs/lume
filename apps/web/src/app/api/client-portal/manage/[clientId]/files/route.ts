import { apiWorkspace, apiError, limitedFormData, ApiError } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { database } from '@/lib/database';
import { portalClientName, publishPortalFile } from '@/lib/client-portal/service';
import * as contract from '@/lib/client-portal/contracts';
import { recordAuditLater } from '@/lib/office-audit/record';
import { auditRequestFrom } from '@/lib/office-audit/request';
export async function POST(request: Request, { params }: { params: Promise<{ clientId: string }> }) {
  try {
    const context = workspaceContext(await apiWorkspace(request, true));
    const { clientId } = await params;
    const parsedClientId = contract.clientId.parse(clientId);
    const form = await limitedFormData(request, 20_064_000);
    const file = form.get('file'); if (!(file instanceof File)) throw new ApiError(400, 'Escolha um PDF.');
    const { idempotencyKey, caseId } = contract.publishPortalFileForm.parse({ idempotencyKey: form.get('idempotencyKey'), caseId: form.get('caseId') });
    const result = await publishPortalFile(context, parsedClientId, file, idempotencyKey, { caseId });
    await recordAuditLater(database, {
      officeId: context.officeId, action: 'portal.file_published', actorKind: 'owner', actorUserId: context.userId, sessionId: context.sessionId,
      resource: { kind: 'client', id: parsedClientId, label: await portalClientName(context, parsedClientId), caseId },
      details: {}, request: auditRequestFrom(request.headers),
    });
    return Response.json(result, { status: 201 });
  } catch (error) { return apiError(error); }
}
