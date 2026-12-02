import { artifactPolicy, assertPolicyAccess } from '@/lib/content-policy';
import { database } from '@/lib/database';
import { apiWorkspace, apiError, ApiError } from '@/lib/workspace-api';
import { ownedArtifact } from '@/lib/ai-store';
import { exportDocument } from '@/lib/document-export';
import { pinnedArtifactTemplate } from '@/lib/artifact-file';
import { exportPdf } from '@/lib/document-pdf';
import { exportPdfcn } from '@/lib/document-pdfcn';
import { officeDocxBranding, officePdfBranding } from '@/lib/office-profile';
import { DocumentPdfError } from '@/lib/document-pdf-contract';
import { searchParamsInput } from '@/lib/capability-route';
import { strictBooleanQueryParam } from '@/lib/query-params';
import { auth } from '@/lib/auth';
import { recordAuditLater } from '@/lib/office-audit/record';
import { auditRequestFrom } from '@/lib/office-audit/request';
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const url = new URL(request.url);
    const format = url.searchParams.get('format') ?? 'docx';
    const engine = url.searchParams.get('engine');
    if (engine !== null && engine !== 'pdfcn') throw new ApiError(400, 'Motor de exportação inválido.');
    if (format !== 'docx' && format !== 'pdf') throw new ApiError(400, 'Escolha PDF ou DOCX.');
    const query = searchParamsInput(request, ['officeHeader', 'officeTemplate']);
    const officeHeaderParam = strictBooleanQueryParam(query.officeHeader, 'officeHeader');
    const officeTemplateParam = strictBooleanQueryParam(query.officeTemplate, 'officeTemplate');
    const { office, user } = await apiWorkspace(request);
    const artifact = await ownedArtifact(database, { officeId: office.officeId, userId: user.id }, (await context.params).id);
    if (!artifact) throw new ApiError(404, 'Documento não encontrado.');
    const version = url.searchParams.get('version');
    if (version !== null && version !== String(artifact.version)) throw new ApiError(409, 'O documento foi alterado. Reabra a versão atual para exportar.');
    const includeOfficeHeader = officeHeaderParam ?? Boolean(artifact.include_office_header);
    const includeOfficeTemplate = officeTemplateParam ?? (artifact.include_office_template ?? true);
    const template = (format === 'pdf' && engine === 'pdfcn') || !includeOfficeTemplate ? null : await pinnedArtifactTemplate({ officeId: office.officeId, userId: user.id }, artifact);
    const usePdfcn = format === 'pdf' && (engine === 'pdfcn' || !template);
    const pdfBranding = usePdfcn && (includeOfficeHeader || includeOfficeTemplate)
      ? await officePdfBranding(office.officeId)
      : null;
    const applyPdfBranding = Boolean(pdfBranding && (includeOfficeHeader || pdfBranding.logoDataUri || pdfBranding.address || pdfBranding.phone || pdfBranding.email || pdfBranding.subtitle || pdfBranding.footerText));
    const docxBranding = format === 'docx' && !template && (includeOfficeTemplate || includeOfficeHeader)
      ? await officeDocxBranding(office.officeId)
      : null;
    const bytes = usePdfcn
      ? await exportPdfcn({
          title: artifact.title,
          content: artifact.content,
          officeName: includeOfficeHeader ? office.officeName : null,
          branding: applyPdfBranding ? pdfBranding : null,
        })
      : format === 'pdf'
        ? await exportPdf(await exportDocument(artifact.content, template?.bytes))
        : new Uint8Array(await exportDocument(artifact.content, template?.bytes, docxBranding));
    const session = await auth.api.getSession({ headers: request.headers, query: { disableCookieCache: true, disableRefresh: true } });
    if (!session || session.user.id !== user.id || !await database.prepare('SELECT id FROM office_member WHERE office_id=? AND user_id=?').get(office.officeId, user.id)) throw new ApiError(401, 'Entre novamente para continuar.');
    await assertPolicyAccess(user.id, await artifactPolicy({ officeId: office.officeId, userId: user.id }, artifact.id, database, artifact.version));
    if (template) await assertPolicyAccess(user.id, template.policy);
    await recordAuditLater(database, { officeId: office.officeId, action: 'artifact.exported', actorKind: 'owner', actorUserId: user.id, sessionId: session.session.id,
      resource: { kind: 'artifact', id: artifact.id, label: artifact.title }, details: { format, officeHeader: includeOfficeHeader, officeTemplate: includeOfficeTemplate }, request: auditRequestFrom(request.headers) });
    return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Content-Disposition': `attachment; filename="documento.${format}"; filename*=UTF-8''${encodeURIComponent(artifact.title)}.${format}`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'X-Document-Version': String(artifact.version) } });
  } catch (e) { return apiError(e instanceof DocumentPdfError ? new ApiError(e.status, e.message) : e); }
}
