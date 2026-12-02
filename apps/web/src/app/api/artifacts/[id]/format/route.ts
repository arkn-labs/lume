import { z } from 'zod';
import { database } from '@/lib/database';
import { apiWorkspace, apiError, ApiError, limitedJson } from '@/lib/workspace-api';
import { ownedArtifact, type ArtifactRow } from '@/lib/ai-store';
import { docxTypography } from '@/lib/document-export';
import { readVaultDocumentFile } from '@/lib/vault';
import { resolveDocumentTemplateMeta } from '@/lib/agent-profile';
import { getOfficeProfile } from '@/lib/office-profile';
import { workspaceContext } from '@/lib/application/context';
import { updatePrivateDocumentExportOptions } from '@/lib/documents/service';

export const runtime = 'nodejs';

async function formatPayload(owner: { officeId: string; userId: string }, officeName: string, artifact: ArtifactRow) {
  const [cachedMeta, officeProfile] = await Promise.all([
    artifact.template_id ? Promise.resolve(null) : resolveDocumentTemplateMeta(owner),
    getOfficeProfile(owner.officeId).catch(() => null),
  ]);
  const includeOfficeHeader = Boolean(artifact.include_office_header);
  const includeOfficeTemplate = artifact.include_office_template ?? true;

  let templateName: string | null = cachedMeta?.name ?? null;
  let typography = includeOfficeTemplate ? (cachedMeta?.typography ?? null) : null;

  // Fallback to reading the file only for per-artifact template overrides or legacy uncached templates.
  if (artifact.template_id || (cachedMeta && !cachedMeta.typography && includeOfficeTemplate)) {
    const templateId = artifact.template_id ?? cachedMeta?.documentId;
    const file = templateId ? await readVaultDocumentFile(owner.officeId, templateId, owner.userId).catch(() => undefined) : undefined;
    const docx = file?.name.toLowerCase().endsWith('.docx') ? file : undefined;
    templateName = docx?.name ?? templateName;
    if (includeOfficeTemplate && docx && !typography) {
      try { typography = docxTypography(docx.buffer); } catch { typography = null; }
    }
  }

  return {
    typography,
    templateName: includeOfficeTemplate ? templateName : null,
    configuredTemplateName: templateName,
    officeName,
    includeOfficeHeader,
    includeOfficeTemplate,
    hasOfficeLogo: officeProfile?.hasLogo ?? false,
    hasOfficeBranding: officeProfile?.hasBranding ?? false,
  };
}

/** The typography and office-branding preferences of the document for editor and preview parity. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { office, user } = await apiWorkspace(request);
    const owner = { officeId: office.officeId, userId: user.id };
    const artifact = await ownedArtifact(database, owner, (await context.params).id);
    if (!artifact) throw new ApiError(404, 'Documento não encontrado.');
    return Response.json(await formatPayload(owner, office.officeName, artifact), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return apiError(error); }
}

const patchBody = z.object({
  includeOfficeHeader: z.boolean().optional(),
  includeOfficeTemplate: z.boolean().optional(),
}).refine(v => v.includeOfficeHeader !== undefined || v.includeOfficeTemplate !== undefined, 'Informe ao menos uma opção.');

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const workspace = await apiWorkspace(request, true);
    const body = patchBody.parse(await limitedJson(request));
    const updated = await updatePrivateDocumentExportOptions(workspaceContext(workspace), {
      artifactId: (await context.params).id,
      ...body,
    });
    const owner = { officeId: workspace.office.officeId, userId: workspace.user.id };
    return Response.json(await formatPayload(owner, workspace.office.officeName, updated), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return apiError(error); }
}
