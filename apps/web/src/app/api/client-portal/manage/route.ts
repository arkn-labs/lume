import { after } from 'next/server';
import { z } from 'zod';
import { apiWorkspace, apiError, limitedJson } from '@/lib/workspace-api';
import { workspaceContext, type WorkspaceContext } from '@/lib/application/context';
import { database } from '@/lib/database';
import * as portal from '@/lib/client-portal/service';
import * as contract from '@/lib/client-portal/contracts';
import { deliverInvitation, noticeClient } from '@/lib/client-portal/notify';
import { sendForSignature, cancelSignature } from '@/lib/client-portal/signatures';
import { createTask, cancelTask, reopenTask, reviewTask } from '@/lib/client-portal/tasks';
import { reviewTaskInput } from '@/lib/client-portal/work-contracts';
import { savePortalFileToVault } from '@/lib/client-portal/vault';
import { markOfficeRead, sendOfficeMessage } from '@/lib/client-portal/messages';
import { recordAuditLater } from '@/lib/office-audit/record';
import { withAuditHeaders } from '@/lib/office-audit/request';
import type { AuditAction } from '@/lib/office-audit/catalog';
import { DocumentPdfError } from '@/lib/document-pdf-contract';
import { ApiError } from '@/lib/workspace-api';

const operations = ['invite', 'resend', 'revoke', 'publish-charge', 'publish-artifact', 'publish-vault', 'remove-file', 'withdraw-charge',
  'send-for-signature', 'cancel-signature', 'create-task', 'cancel-task', 'reopen-task', 'review-task', 'save-to-vault', 'send-message', 'mark-read'] as const;

export async function GET(request: Request) {
  try { return Response.json(await portal.managePortal(workspaceContext(await apiWorkspace(request)), contract.clientId.parse(new URL(request.url).searchParams.get('clientId'))), { headers: { 'Cache-Control': 'private, no-store' } }); }
  catch (error) { return apiError(error); }
}

async function auditPortal(context: WorkspaceContext, action: AuditAction, id: string, label?: string | null) {
  await recordAuditLater(database, {
    officeId: context.officeId, action, actorKind: 'owner', actorUserId: context.userId, sessionId: context.sessionId,
    resource: { kind: 'client', id, label: label === undefined ? await portal.portalClientName(context, id) : label }, details: {},
  });
}

async function readTaskBefore(officeId: string, clientId: string, rawTaskId: unknown) {
  const parsed = z.string().uuid().safeParse(rawTaskId);
  if (!parsed.success) return null;
  return database.prepare('SELECT title, state FROM portal_task WHERE office_id=? AND client_id=? AND id=?')
    .get<{ title: string; state: string }>(officeId, clientId, parsed.data) ?? null;
}

/** An invitation or a renewal: the link goes by e-mail where sending is set up, and is always returned to the lawyer. */
async function invitation(context: WorkspaceContext, data: Record<string, unknown>, action: 'invite' | 'resend') {
  const clientId = contract.clientId.parse(data.clientId);
  const created = action === 'invite' ? await portal.invitePortal(context, data) : await portal.resendPortalInvite(context, data);
  const delivery = await deliverInvitation(context.officeId, clientId, created.invitationPath);
  await auditPortal(context, 'portal.invited', clientId);
  return { ...await portal.managePortal(context, clientId), invitationPath: created.invitationPath, delivery };
}

export async function POST(request: Request) {
  return withAuditHeaders(request.headers, async () => {
    try {
      const context = workspaceContext(await apiWorkspace(request, true));
      const input = z.object({ operation: z.enum(operations), data: z.record(z.string(), z.unknown()) }).parse(await limitedJson(request));
      const clientId = () => contract.clientId.parse(input.data.clientId);
      switch (input.operation) {
        case 'invite': return Response.json(await invitation(context, input.data, 'invite'));
        case 'resend': return Response.json(await invitation(context, input.data, 'resend'));
        case 'revoke': {
          const result = await portal.revokePortal(context, input.data);
          await auditPortal(context, 'portal.revoked', clientId());
          return Response.json(result);
        }
        case 'publish-charge': {
          const result = await portal.publishPortalCharge(context, input.data);
          await auditPortal(context, 'portal.charge_published', clientId());
          return Response.json(result);
        }
        case 'publish-artifact': {
          const result = await portal.publishPortalArtifact(context, input.data);
          await auditPortal(context, 'portal.file_published', clientId());
          return Response.json(result);
        }
        case 'publish-vault': {
          const result = await portal.publishPortalVaultDocument(context, input.data);
          await auditPortal(context, 'portal.file_published', clientId());
          return Response.json(result);
        }
        case 'remove-file': {
          const data = z.object({ clientId: contract.clientId, fileId: z.string().uuid() }).parse(input.data);
          const result = await portal.removePortalFile(context, data.clientId, data.fileId);
          await auditPortal(context, 'portal.file_removed', data.clientId);
          return Response.json(result);
        }
        case 'withdraw-charge': {
          const result = await portal.withdrawPortalCharge(context, input.data);
          await auditPortal(context, 'portal.charge_withdrawn', clientId());
          return Response.json(result);
        }
        case 'send-for-signature': { const result = await sendForSignature(context, input.data); after(() => noticeClient(context.officeId, clientId(), 'signature', { itemId: result.id })); return Response.json(result, { status: 201 }); }
        case 'cancel-signature': return Response.json(await cancelSignature(context, input.data));
        case 'create-task': { const result = await createTask(context, input.data); after(() => noticeClient(context.officeId, clientId(), 'task', { itemId: result.id })); return Response.json(result, { status: 201 }); }
        case 'review-task': {
          const data = reviewTaskInput.parse(input.data);
          const result = await reviewTask(context, data);
          if (data.decision === 'return') after(() => noticeClient(context.officeId, data.clientId, 'task-returned', { itemId: data.taskId }));
          return Response.json(result);
        }
        case 'save-to-vault': return Response.json(await savePortalFileToVault(context, input.data));
        case 'cancel-task': {
          const id = clientId();
          const before = await readTaskBefore(context.officeId, id, input.data.taskId);
          const result = await cancelTask(context, input.data);
          if (before?.state !== 'cancelled') await auditPortal(context, 'portal.task_cancelled', id, before?.title ?? null);
          return Response.json(result);
        }
        case 'reopen-task': {
          const id = clientId();
          const before = await readTaskBefore(context.officeId, id, input.data.taskId);
          const result = await reopenTask(context, input.data);
          if (before?.state !== 'open') await auditPortal(context, 'portal.task_reopened', id, before?.title ?? null);
          return Response.json(result);
        }
        case 'send-message': {
          const result = await sendOfficeMessage(context, input.data);
          if (result.created) {
            await auditPortal(context, 'portal.message_sent', clientId());
            after(() => noticeClient(context.officeId, clientId(), 'message', { itemId: result.id }));
          }
          return Response.json(result, { status: 201 });
        }
        case 'mark-read': return Response.json(await markOfficeRead(context, clientId()));
      }
    } catch (error) { return apiError(error instanceof DocumentPdfError ? new ApiError(error.status, error.message) : error); }
  });
}
