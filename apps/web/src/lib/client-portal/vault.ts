import 'server-only';
import { extname } from 'node:path';
import type { WorkspaceContext } from '@/lib/application/context';
import { copyIntoVault } from '@/lib/application/vault-service';
import { CapabilityError } from '@/lib/capabilities/errors';
import { assertExternalDelivery, parsePolicy, personPolicy } from '@/lib/content-policy';
import { database, type Transaction } from '@/lib/database';
import { recordAudit } from '@/lib/office-audit/record';
import { requirePortalCase } from './cases';
import { saveToVaultInput } from './contracts';
import { readPortalFile, requirePortalStaff } from './service';

export async function savePortalFileToVault(context: WorkspaceContext, raw: unknown) {
  const input = saveToVaultInput.parse(raw);
  context = await requirePortalStaff(context, input.clientId, true);
  const readSource = async (tx: Transaction) => {
    const source = await tx.prepare(`SELECT name,mime_type,sha256,content_policy,source_ref,created_by
      FROM client_portal_file WHERE office_id=? AND client_id=? AND id=? AND kind IN ('upload','proof') AND revoked_at IS NULL
      ${tx === database ? '' : 'FOR SHARE'}`)
      .get<{ name: string; mime_type: string; sha256: string; content_policy: unknown; source_ref: string | null; created_by: string }>(
        context.officeId, input.clientId, input.fileId);
    if (!source || (source.source_ref && !source.content_policy)) throw new CapabilityError('NOT_FOUND', 'Arquivo recebido não encontrado.');
    return source;
  };
  const source = await readSource(database);
  await requirePortalCase(context, input.clientId, input.caseId);
  const policy = source.content_policy ? parsePolicy(source.content_policy, source.sha256)
    : { ...personPolicy(source.name, ''), digest: source.sha256 };
  await assertExternalDelivery(source.created_by, policy);
  return copyIntoVault(context, { scope: 'case', caseId: input.caseId, folderId: input.folderId }, {
    identity: ['portal-file', input.fileId, source.sha256],
    name: source.name, mimeType: source.mime_type, extension: extname(source.name).toLowerCase(), policy,
    bytes: async () => (await readPortalFile(context.officeId, input.clientId, input.fileId)).bytes,
    authorize: async tx => {
      await requirePortalStaff(context, input.clientId, true, tx);
      await requirePortalCase(context, input.clientId, input.caseId, tx);
      const current = await readSource(tx);
      if (JSON.stringify(current) !== JSON.stringify(source))
        throw new CapabilityError('CONFLICT', 'O arquivo mudou. Atualize a página antes de continuar.');
      await assertExternalDelivery(current.created_by, policy, tx);
    },
    onCreate: async (tx, documentId) => {
      await recordAudit(tx, { officeId: context.officeId, action: 'portal.file_saved_to_vault',
        actorKind: 'owner', actorUserId: context.userId, sessionId: context.sessionId,
        resource: { kind: 'document', id: documentId, label: source.name, caseId: input.caseId },
        details: { clientId: input.clientId, fileId: input.fileId, folderId: input.folderId ?? undefined } });
    },
  });
}
