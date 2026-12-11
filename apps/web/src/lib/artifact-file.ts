import { managedFile, stageManagedFile } from './documents/managed-file';
import 'server-only';
import type { ArtifactRow, Owner } from './ai-store';
import { resolveDocumentTemplateId } from './agent-profile';
import { exportDocument } from './document-export';
import { exportPdfcn } from './document-pdfcn';
import { officeDocxBranding, officePdfBranding } from './office-profile';
import { database } from './database';
import { artifactPolicy, assertPolicyAccess, bytesDigest, combinePolicy, policyUnavailable, type ContentPolicy } from './content-policy';

export const PDF_MIME = 'application/pdf';
export const DOCX_FILE_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/**
 * The Word template a document is exported with. A template picked for this document wins;
 * otherwise the current letterhead applies, so a new letterhead reaches documents written before it.
 */
export async function artifactTemplate(owner: Owner, artifact: ArtifactRow) {
  return (await pinnedArtifactTemplate(owner, artifact))?.bytes;
}

export async function pinnedArtifactTemplate(owner: Owner, artifact: ArtifactRow, discloseOriginal = false, includeTemplate = artifact.include_office_template ?? true) {
  if (!includeTemplate) return null;
  const templateId = artifact.template_id ?? await resolveDocumentTemplateId(owner);
  if (!templateId) return null;
  const file = await managedFile(owner, templateId);
  const bytes = await stageManagedFile(owner,file);
  if (!file.name.toLowerCase().endsWith('.docx')) throw policyUnavailable();
  return { bytes, policy: discloseOriginal ? file.disclosurePolicy : file.accessPolicy, authorization: file.accessPolicy,
    identity: { kind: 'document' as const, id: file.documentId, version: String(file.version), digest: file.sha256 } };
}

async function officeName(officeId: string) {
  return (await database.prepare('SELECT name FROM office WHERE id=?').get<{ name: string }>(officeId))?.name ?? null;
}

/**
 * The file a Lume document is saved to the Vault as. PDF uses the PDFcn layout and DOCX the
 * template, so neither depends on the LibreOffice converter.
 */
export async function artifactVaultFile(
  owner: Owner,
  artifact: ArtifactRow,
  format: 'pdf' | 'docx',
  options: { includeOfficeHeader?: boolean; includeOfficeTemplate?: boolean } = {},
) {
  const policy = await artifactPolicy(owner, artifact.id, database, artifact.version);
  await assertPolicyAccess(owner.userId, policy);
  const includeOfficeHeader = options.includeOfficeHeader ?? Boolean(artifact.include_office_header);
  const includeOfficeTemplate = options.includeOfficeTemplate ?? (artifact.include_office_template ?? true);
  const template = format === 'docx' ? await pinnedArtifactTemplate(owner, artifact, false, includeOfficeTemplate) : null;
  const pdfBranding = format === 'pdf' && (includeOfficeHeader || includeOfficeTemplate)
    ? await officePdfBranding(owner.officeId)
    : null;
  const usePdfBranding = Boolean(pdfBranding && (includeOfficeHeader || pdfBranding.logoDataUri || pdfBranding.letterhead || pdfBranding.address || pdfBranding.phone || pdfBranding.email || pdfBranding.subtitle || pdfBranding.footerText));
  const docxBranding = format === 'docx' && !template && (includeOfficeTemplate || includeOfficeHeader)
    ? await officeDocxBranding(owner.officeId)
    : null;
  const bytes = format === 'pdf'
    ? await exportPdfcn({
        title: artifact.title,
        content: artifact.content,
        officeName: includeOfficeHeader ? await officeName(owner.officeId) : null,
        branding: usePdfBranding ? pdfBranding : null,
      })
    : new Uint8Array(await exportDocument(artifact.content, template?.bytes, docxBranding));
  const retained: ContentPolicy = { ...combinePolicy('', '', [policy, ...(template ? [template.policy] : [])], policy.origin), digest: bytesDigest(bytes) };
  await assertPolicyAccess(owner.userId, retained);
  return { bytes, policy: retained, template: template?.identity ?? null, includeOfficeHeader, mimeType: format === 'pdf' ? PDF_MIME : DOCX_FILE_MIME, extension: `.${format}` };
}
