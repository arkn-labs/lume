import { after } from 'next/server';
import { z } from 'zod';
import { apiWorkspace, apiError, limitedJson } from '@/lib/workspace-api';
import { workspaceContext, type WorkspaceContext } from '@/lib/application/context';
import { database } from '@/lib/database';
import * as portal from '@/lib/client-portal/service';
import * as contract from '@/lib/client-portal/contracts';
import { deliverInvitation, noticeClient } from '@/lib/client-portal/notify';
import { sendForSignature, cancelSignature } from '@/lib/client-portal/signatures';
import { createTask, cancelTask, reopenTask } from '@/lib/client-portal/tasks';
import { markOfficeRead, sendOfficeMessage } from '@/lib/client-portal/messages';
import { recordAuditLater } from '@/lib/office-audit/record';
import { DocumentPdfError } from '@/lib/document-pdf-contract';
import { ApiError } from '@/lib/workspace-api';

const operations = ['invite', 'resend', 'revoke', 'publish-charge', 'publish-artifact', 'publish-vault', 'remove-file', 'withdraw-charge',
  'send-for-signature', 'cancel-signature', 'create-task', 'cancel-task', 'reopen-task', 'send-message', 'mark-read'] as const;

export async function GET(request: Request) {
  try { return Response.json(await portal.managePortal(workspaceContext(await apiWorkspace(request)), contract.clientId.parse(new URL(request.url).searchParams.get('clientId'))), { headers: { 'Cache-Control': 'private, no-store' } }); }
  catch (error) { return apiError(error); }
}

/** An invitation or a renewal: the link goes by e-mail where sending is set up, and is always returned to the lawyer. */
async function invitation(context: WorkspaceContext, data: Record<string, unknown>, action: 'invite' | 'resend') {
  const clientId = contract.clientId.parse(data.clientId);
  const created = action === 'invite' ? await portal.invitePortal(context, data) : await portal.resendPortalInvite(context, data);
  const delivery = await deliverInvitation(context.officeId, clientId, created.invitationPath);
  await recordAuditLater(database, { officeId: context.officeId, action: 'portal.invited', actorKind: 'owner', actorUserId: context.userId, sessionId: context.sessionId,
    resource: { kind: 'client', id: clientId, label: await portal.portalClientName(context, clientId) }, details: {} });
  return { ...await portal.managePortal(context, clientId), invitationPath: created.invitationPath, delivery };
}

export async function POST(request: Request) {
  try {
    const context = workspaceContext(await apiWorkspace(request, true));
    const input = z.object({ operation: z.enum(operations), data: z.record(z.string(), z.unknown()) }).parse(await limitedJson(request));
    const clientId = () => contract.clientId.parse(input.data.clientId);
    switch (input.operation) {
      case 'invite': return Response.json(await invitation(context, input.data, 'invite'));
      case 'resend': return Response.json(await invitation(context, input.data, 'resend'));
      case 'revoke': {
        const result = await portal.revokePortal(context, input.data);
        await recordAuditLater(database, { officeId: context.officeId, action: 'portal.revoked', actorKind: 'owner', actorUserId: context.userId, sessionId: context.sessionId,
          resource: { kind: 'client', id: clientId(), label: await portal.portalClientName(context, clientId()) } });
        return Response.json(result);
      }
      case 'publish-charge': return Response.json(await portal.publishPortalCharge(context, input.data));
      case 'publish-artifact': return Response.json(await portal.publishPortalArtifact(context, input.data));
      case 'publish-vault': return Response.json(await portal.publishPortalVaultDocument(context, input.data));
      case 'remove-file': { const data = z.object({ clientId: contract.clientId, fileId: z.string().uuid() }).parse(input.data); return Response.json(await portal.removePortalFile(context, data.clientId, data.fileId)); }
      case 'withdraw-charge': return Response.json(await portal.withdrawPortalCharge(context, input.data));
      case 'send-for-signature': { const result = await sendForSignature(context, input.data); after(() => noticeClient(context.officeId, clientId(), 'signature')); return Response.json(result, { status: 201 }); }
      case 'cancel-signature': return Response.json(await cancelSignature(context, input.data));
      case 'create-task': { const result = await createTask(context, input.data); after(() => noticeClient(context.officeId, clientId(), 'task')); return Response.json(result, { status: 201 }); }
      case 'cancel-task': return Response.json(await cancelTask(context, input.data));
      case 'reopen-task': return Response.json(await reopenTask(context, input.data));
      case 'send-message': { const result = await sendOfficeMessage(context, input.data); if (result.created) after(() => noticeClient(context.officeId, clientId(), 'message')); return Response.json(result, { status: 201 }); }
      case 'mark-read': return Response.json(await markOfficeRead(context, clientId()));
    }
  } catch (error) { return apiError(error instanceof DocumentPdfError ? new ApiError(error.status, error.message) : error); }
}
