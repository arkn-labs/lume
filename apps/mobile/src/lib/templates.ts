import type { DocumentTemplates, TemplateSettings } from '@k5/contracts/agent-templates';
import { apiJson } from './api';

/** The office's template and the person's own, with the Cofre .docx files that can replace them. */
export const getTemplates = () => apiJson<TemplateSettings>('/api/agent/template');

/** The template chosen here is the person's, as on the web; `null` removes it. */
export const chooseTemplate = (documentId: string | null) =>
  apiJson<DocumentTemplates>('/api/agent/template', { method: 'PUT', body: JSON.stringify({ scope: 'personal', documentId }) });
