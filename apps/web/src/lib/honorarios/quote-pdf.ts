import 'server-only';
import type { z } from 'zod';
import type { WorkspaceContext } from '@/lib/application/context';
import { database } from '@/lib/database';
import { exportPdfcn } from '@/lib/document-pdfcn';
import { officePdfBranding } from '@/lib/office-profile';
import type { getFeeQuoteInput } from './pricing';
import { feeQuoteContent, feeQuoteFileName, proposalMarkdown, type ProposalContent } from './quote-document';
import { getFeeQuote } from './quotes';

/** A proposal's client copy as a PDF in the brand of `officeId`: logo, color and stationery. */
export async function proposalPdf(officeId: string, content: ProposalContent) {
  const branding = await officePdfBranding(officeId);
  return exportPdfcn({ title: content.title, content: proposalMarkdown(content), officeName: branding?.officeName ?? null, branding });
}

/**
 * A saved proposal (or one of its versions) as a PDF in the office's brand. The download and a
 * signature envelope use the same bytes; the portal prints the copy frozen when it was sent.
 */
export async function feeQuotePdf(context: WorkspaceContext, input: z.input<typeof getFeeQuoteInput>) {
  const quote = await getFeeQuote(context, input);
  const names = await database.prepare(`SELECT c.name AS client,k.name AS "caseName" FROM crm_client c
    LEFT JOIN vault_case k ON k.office_id=c.office_id AND k.id=? AND k.deleted_at IS NULL
    WHERE c.office_id=? AND c.id=?`).get<{ client: string; caseName: string | null }>(quote.caseId, context.officeId, quote.clientId);
  const bytes = await proposalPdf(context.officeId, feeQuoteContent(quote, { client: names?.client ?? 'Cliente', caseName: names?.caseName, issuedAt: quote.createdAt }));
  return { quote, bytes, name: feeQuoteFileName(quote) };
}
