import 'server-only';
import { database } from '@/lib/database';
import { assertCapabilityAllowed, type WorkspaceContext } from '@/lib/application/context';
import { CapabilityError } from '@/lib/capabilities/errors';
import { createVaultCase, findVaultCase } from '@/lib/vault';
import { confirmCaseLink, createCaseLink } from './repositories/links';
import { recordAudit } from './repositories/audit';
import { checkContext, linkedCase } from './oab-service';
import { oabCaseLinkInputSchema, type OabCaseLink, type OabCaseLinkInput } from './oab-contracts';

/**
 * "Vincular a um caso" from a publication in Processos. Kept apart from the OAB service so the
 * collector does not load the Cofre. The person picks this exact proceeding, as the gazette numbers
 * it, and names its case: the proposal and the confirmation the case screen takes in two steps.
 */
export async function linkOabPublicationToCase(context: WorkspaceContext, publicationId: string, raw: OabCaseLinkInput): Promise<OabCaseLink> {
  await checkContext(context);
  await assertCapabilityAllowed(context, 'k5_judicial_link_case');
  const input = oabCaseLinkInputSchema.parse(raw);
  const publication = await database.prepare('SELECT installation_id,cnj_number FROM judicial_publication WHERE office_id=? AND id=?')
    .get<{ installation_id: string; cnj_number: string | null }>(context.officeId, publicationId);
  if (!publication) throw new CapabilityError('NOT_FOUND', 'Publicação não encontrada neste escritório.');
  if (!publication.cnj_number) throw new CapabilityError('INVALID', 'Esta publicação não informa o número do processo.');
  const chosen = input.kind === 'existing' ? await findVaultCase(context.officeId, input.caseId, context.userId) : undefined;
  if (input.kind === 'existing' && !chosen) throw new CapabilityError('NOT_FOUND', 'Caso não encontrado no Cofre deste escritório.');
  // Checked before a new case is created, so a refused link leaves no case behind.
  const current = await database.prepare(linkedCase('?', 'l.cnj_number=?'))
    .get<{ case_id: string; case_name: string }>(context.officeId, publication.cnj_number);
  if (current && current.case_id !== chosen?.id) throw new CapabilityError('CONFLICT', `Este processo já está vinculado ao caso ${current.case_name}.`);
  if (current) return { caseId: current.case_id, caseName: current.case_name, createdCase: false, createdLink: false };

  const made = input.kind === 'new' ? await createVaultCase(context.officeId, context.userId, input.name, {}, context) : undefined;
  const vaultCase = made?.case ?? chosen!;
  const { link, created } = await createCaseLink({
    officeId: context.officeId, userId: context.userId, caseId: vaultCase.id, installationId: publication.installation_id,
    cnjNumber: publication.cnj_number, nativeNumber: null, degree: 'not_applicable', confirmed: true,
  });
  // A proposal or a rejection left by the case screen for this same pair is settled by this choice.
  if (link.confirmation !== 'confirmed') await confirmCaseLink(context.officeId, link.id, context.userId, 'confirmed');
  // What was already collected joins the case now, as the next collection of each publication would do.
  await database.prepare('UPDATE judicial_publication SET link_id=? WHERE office_id=? AND installation_id=? AND cnj_number=? AND link_id IS NULL')
    .run(link.id, context.officeId, publication.installation_id, publication.cnj_number);
  for (const action of ['judicial.link_case', 'judicial.link_confirmed']) {
    await recordAudit({ officeId: context.officeId, userId: context.userId, actor: 'user', action, subjectKind: 'link', subjectId: link.id, installationId: publication.installation_id });
  }
  return { caseId: vaultCase.id, caseName: vaultCase.name, createdCase: made?.created ?? false, createdLink: created };
}
