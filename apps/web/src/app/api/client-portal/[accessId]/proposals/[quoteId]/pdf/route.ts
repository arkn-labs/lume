import { apiError, ApiError } from '@/lib/workspace-api';
import { apiClientPortal, portalFileResponse } from '@/lib/client-portal/http';
import { DocumentPdfError } from '@/lib/document-pdf-contract';
import { clientProposalPdf } from '@/lib/honorarios/quote-negotiation';

/** The PDF of the proposal the client has, in the office's brand; `?inline=1` opens it in the browser. */
export async function GET(request: Request, { params }: { params: Promise<{ accessId: string; quoteId: string }> }) {
  try {
    const context = await apiClientPortal(request);
    const { accessId, quoteId } = await params;
    return portalFileResponse(await clientProposalPdf(context, accessId, quoteId), new URL(request.url).searchParams.get('inline') === '1');
  } catch (error) { return apiError(error instanceof DocumentPdfError ? new ApiError(error.status, error.message) : error); }
}
