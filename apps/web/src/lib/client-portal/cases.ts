import 'server-only';
import type { WorkspaceContext } from '@/lib/application/context';
import { caseAccess } from '@/lib/collaboration/access';
import { database, type Transaction } from '@/lib/database';
import { CapabilityError } from '@/lib/capabilities/errors';

export async function requirePortalCase(context: WorkspaceContext, clientId: string, caseId: string, tx: Transaction = database) {
  const access = await caseAccess(context.userId, caseId, tx);
  if (access.officeId !== context.officeId || !await tx.prepare(`SELECT 1 FROM crm_client_case
    WHERE office_id=? AND client_id=? AND case_id=?${tx === database ? '' : ' FOR SHARE'}`).get(context.officeId, clientId, caseId))
    throw new CapabilityError('NOT_FOUND', 'Caso não vinculado a este cliente.');
}
