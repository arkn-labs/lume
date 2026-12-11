import 'server-only';
import { database } from '@/lib/database';
import { CapabilityError } from '@/lib/capabilities/errors';
import { listPortalSignEnvelopes } from '@/lib/sign/portal-read';
import { assertExternalDelivery, vaultPolicy } from '@/lib/content-policy';
import type { WorkspaceContext } from '@/lib/application/context';
import { requireClientPortalAccess, requirePortalStaff, type ClientContext } from './service';
import { clientSignatures, officeSignatures } from './signatures';
import { clientTasks, officeTasks } from './tasks';
import { clientUnreadMessages, officeMessageCounts } from './messages';
import { clientProposals } from '@/lib/honorarios/quote-negotiation';
import * as work from './work-contracts';

/** What the office sees of the client's portal beyond files: signatures, tasks, the thread's counts and the Cofre PDFs it may send. */
export async function portalWork(context: WorkspaceContext, clientId: string) {
  context = await requirePortalStaff(context, clientId);
  const [signatures, tasks, messages] = await Promise.all([officeSignatures(context, clientId), officeTasks(context, clientId), officeMessageCounts(context, clientId)]);
  const candidates = await database.prepare(`SELECT d.id,d.original_name AS name FROM vault_document d
    WHERE d.office_id=? AND d.deleted_at IS NULL AND d.mime_type='application/pdf' AND lume_vault_visible(d.id,?) ORDER BY d.updated_at DESC LIMIT 50`)
    .all<{ id: string; name: string }>(context.officeId, context.userId);
  const vaultDocuments = [];
  for (const candidate of candidates) {
    try { await assertExternalDelivery(context.userId, await vaultPolicy(candidate.id)); vaultDocuments.push(candidate); }
    catch (error) { if (!(error instanceof CapabilityError)) throw error; }
  }
  return work.portalWorkDto.parse({ signatures, tasks, vaultDocuments, messages });
}

/** What the client sees of their own access: documents to sign, tasks, unread messages and fee proposals. */
export async function clientWork(context: ClientContext, accessId: string) {
  const access = await requireClientPortalAccess(context, accessId);
  const [signatures, tasks, unreadMessages] = await Promise.all([clientSignatures(context, accessId), clientTasks(context, accessId), clientUnreadMessages(access.office_id, access.client_id)]);
  const current = await requireClientPortalAccess(context, accessId);
  const [envelopes, proposals] = await Promise.all([listPortalSignEnvelopes(current), clientProposals(current)]);
  return work.clientWorkDto.parse({ signatures, envelopes, tasks, unreadMessages, proposals });
}
