import 'server-only';
import type { z } from 'zod';
import type { WorkspaceContext } from '@/lib/application/context';
import { database } from '@/lib/database';
import { exportPdfcn } from '@/lib/document-pdfcn';
import { officePdfBranding } from '@/lib/office-profile';
import type { getFeeQuoteInput } from './pricing';
import { feeQuoteFileName, feeQuoteMarkdown } from './quote-document';
import { getFeeQuote } from './quotes';

/**
 * A saved proposal (or one of its versions) as a PDF in the office's brand: logo, color and
 * stationery from the session's office. The download and a signature envelope use the same bytes.
 */
export async function feeQuotePdf(context: WorkspaceContext, input: z.input<typeof getFeeQuoteInput>) {
  const quote = await getFeeQuote(context, input);
  const names = await database.prepare(`SELECT c.name AS client,k.name AS "caseName" FROM crm_client c
    LEFT JOIN vault_case k ON k.office_id=c.office_id AND k.id=? AND k.deleted_at IS NULL
    WHERE c.office_id=? AND c.id=?`).get<{ client: string; caseName: string | null }>(quote.caseId, context.officeId, quote.clientId);
  const branding = await officePdfBranding(context.officeId);
  const bytes = await exportPdfcn({
    title: quote.title,
    content: feeQuoteMarkdown(quote, { client: names?.client ?? 'Cliente', caseName: names?.caseName, issuedAt: quote.createdAt }),
    officeName: branding?.officeName ?? null,
    branding,
  });
  return { quote, bytes, name: feeQuoteFileName(quote) };
}
