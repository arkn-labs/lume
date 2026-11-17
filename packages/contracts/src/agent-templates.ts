/**
 * The Word template (Perfil → Personalizar Lume → Modelo de documento), as the web and the native app show and choose it:
 * the Cofre .docx documents and minutas are exported with. The server keeps it per office (legacy) and per person; these
 * helpers know nothing about the database.
 */

export type TemplateScope = 'office' | 'personal';
export type TemplateView = { documentId: string; name: string; status: string; updatedAt: string };
/** What GET and PUT /api/agent/template answer: the office's template and the person's own. */
export type DocumentTemplates = { office: TemplateView | null; personal: TemplateView | null };
/** A Word file in the Cofre that can become the template. */
export type TemplateCandidate = { id: string; name: string; status: string; caseName: string | null };
/** What GET /api/agent/template answers: the templates and the Cofre .docx files that can replace them, newest first. */
export type TemplateSettings = DocumentTemplates & { candidates: TemplateCandidate[] };

export const TEMPLATE_STATUS_LABEL: Record<string, string> = { queued: 'Na fila', processing: 'Processando', ready: 'Pronto', failed: 'Falhou no processamento' };

/** The person's template wins over the legacy office one. */
export const currentTemplate = (templates: DocumentTemplates) => templates.personal ?? templates.office;

export const templateStatus = (template: Pick<TemplateView, 'status'>) => TEMPLATE_STATUS_LABEL[template.status] ?? template.status;

/** "timbrado.docx · Caso Silva" for a candidate filed in a case. */
export const templateCandidateLabel = (candidate: Pick<TemplateCandidate, 'name' | 'caseName'>) =>
  candidate.caseName ? `${candidate.name} · ${candidate.caseName}` : candidate.name;

/** The candidates other than the template in use. */
export const otherTemplateCandidates = (candidates: readonly TemplateCandidate[], current: TemplateView | null) =>
  candidates.filter(candidate => candidate.id !== current?.documentId);
