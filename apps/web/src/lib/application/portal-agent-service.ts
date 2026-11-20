import 'server-only';
import type { CapabilityInput } from '@/lib/capabilities/contracts';
import type { WorkspaceContext } from './context';
import { requireAgentApproval } from './approvals-service';
import * as portal from '@/lib/client-portal/service';
import { deliverInvitation } from '@/lib/client-portal/notify';
import { ownedChatAttachment } from '@/lib/chat-attachments';
import { CapabilityError } from '@/lib/capabilities/errors';
import { personPolicy, artifactPolicy, assertExternalDelivery } from '@/lib/content-policy';
import { assertSourcesAdmitted } from './context';
import { ownedArtifact } from '@/lib/ai-store';
import { database } from '@/lib/database';
import { objectStorage } from '@/lib/storage';
import { requireText } from './artifacts-service';

export const getPortal = (context: WorkspaceContext, input: CapabilityInput<'k5_portal_get'>) => portal.managePortal(context, input.clientId);

type PortalWrite = 'k5_portal_invite' | 'k5_portal_revoke' | 'k5_portal_publish_artifact' | 'k5_portal_publish_attachment' | 'k5_portal_publish_charge' | 'k5_portal_withdraw_charge' | 'k5_portal_remove_file';

async function confirm<N extends PortalWrite>(context: WorkspaceContext, name: N, input: CapabilityInput<N>) {
  await portal.requirePortalStaff(context, input.clientId, true);
  const { approvalId, ...proposal } = input;
  await requireAgentApproval(context, name, approvalId, proposal, input.clientId, 'Confira o cliente e a ação antes de alterar o portal.');
}

export async function invitePortal(context: WorkspaceContext, input: CapabilityInput<'k5_portal_invite'>) {
  await confirm(context, 'k5_portal_invite', input);
  const invited = await portal.invitePortal(context, input);
  // Same as the screen: the invitation goes by e-mail where sending is set up.
  const delivery = await deliverInvitation(context.officeId, input.clientId, invited.invitationPath);
  return { ...await portal.managePortal(context, input.clientId), invitationPath: invited.invitationPath, delivery };
}
export async function revokePortal(context: WorkspaceContext, input: CapabilityInput<'k5_portal_revoke'>) {
  await confirm(context, 'k5_portal_revoke', input);
  return portal.revokePortal(context, input);
}
export async function publishArtifact(context: WorkspaceContext, input: CapabilityInput<'k5_portal_publish_artifact'>) {
  const artifact = await ownedArtifact(database, context, input.artifactId);
  if (!artifact) throw new CapabilityError('NOT_FOUND', 'Documento não encontrado.');
  requireText(artifact, 'publicar no Portal do cliente');
  if (artifact.version !== input.version) throw new CapabilityError('CONFLICT', 'O documento mudou. Consulte a versão atual antes de publicar.');
  const policy = await artifactPolicy(context, artifact.id);
  await assertExternalDelivery(context.userId, policy);
  if (context.invocation) await assertSourcesAdmitted(policy);
  await confirm(context, 'k5_portal_publish_artifact', input);
  return portal.publishPortalArtifact(context, input);
}
export async function publishAttachment(context: WorkspaceContext, input: CapabilityInput<'k5_portal_publish_attachment'>) {
  const attachment = await ownedChatAttachment(context, input.attachmentId);
  if (!context.conversationId || !attachment || attachment.conversation_id !== context.conversationId || !attachment.message_id)
    throw new CapabilityError('NOT_FOUND', 'Anexo indisponível nesta conversa.');
  if (attachment.media_type !== 'application/pdf') throw new CapabilityError('INVALID', 'Publique um PDF no Portal do cliente.');
  await confirm(context, 'k5_portal_publish_attachment', input);
  const bytes = await (await objectStorage()).get(attachment.storage_key);
  return portal.publishPortalFile(context, input.clientId, new File([new Uint8Array(bytes)], attachment.name, { type: 'application/pdf' }),
    input.idempotencyKey, { sourceRef: `attachment:${attachment.id}`, policy: personPolicy(attachment.name, attachment.extracted_text) });
}
export async function publishCharge(context: WorkspaceContext, input: CapabilityInput<'k5_portal_publish_charge'>) {
  await confirm(context, 'k5_portal_publish_charge', input);
  return portal.publishPortalCharge(context, input);
}
export async function withdrawCharge(context: WorkspaceContext, input: CapabilityInput<'k5_portal_withdraw_charge'>) {
  await confirm(context, 'k5_portal_withdraw_charge', input);
  return portal.withdrawPortalCharge(context, input);
}
export async function removeFile(context: WorkspaceContext, input: CapabilityInput<'k5_portal_remove_file'>) {
  await confirm(context, 'k5_portal_remove_file', input);
  return portal.removePortalFile(context, input.clientId, input.fileId);
}
