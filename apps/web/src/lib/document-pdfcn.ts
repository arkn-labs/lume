import { DocumentPdfError } from './document-pdf-contract';
import type { OfficePdfBranding } from './document-pdfcn-model';

export const MAX_PDFCN_CONTENT = 500_000;
export const MAX_PDFCN_LOGO_DATA_URI = 750_000;
export const MAX_PDFCN_LETTERHEAD_DATA_URI = 2_900_000;

export type ExportPdfcnInput = {
  title: string;
  content: string;
  officeName?: string | null;
  branding?: OfficePdfBranding | null;
};

/** `officeName` and `branding` come from the authenticated office, never from the document text. */
export async function exportPdfcn(input: ExportPdfcnInput) {
  if (
    input.content.length > MAX_PDFCN_CONTENT
    || input.title.length > 500
    || (input.officeName?.length ?? 0) > 200
    || (input.branding?.logoDataUri?.length ?? 0) > MAX_PDFCN_LOGO_DATA_URI
    || (input.branding?.letterhead?.dataUri.length ?? 0) > MAX_PDFCN_LETTERHEAD_DATA_URI
  ) {
    throw new DocumentPdfError(413, 'O documento excede o limite de exportação PDF.');
  }
  try {
    if (process.env.K5_RUNTIME === 'cloudflare') {
      const { env } = await import(/* webpackIgnore: true */ 'cloudflare:workers');
      const binding = env.PROCESSORS;
      if (!binding || typeof binding !== 'object' || !('getByName' in binding) || typeof binding.getByName !== 'function') throw new Error('Processador indisponível.');
      const processor: unknown = binding.getByName('documents');
      if (!processor || typeof processor !== 'object' || !('renderPdfcn' in processor) || typeof processor.renderPdfcn !== 'function') throw new Error('Geração PDF indisponível.');
      const bytes: unknown = await processor.renderPdfcn(input);
      if (!(bytes instanceof Uint8Array)) throw new Error('PDF inválido.');
      return bytes;
    }
    const { renderPdfcnDocument } = await import('./document-pdfcn-node');
    return await renderPdfcnDocument(input);
  } catch { throw new DocumentPdfError(503, 'Não foi possível gerar o PDF. Tente novamente ou exporte o DOCX.'); }
}
