import { z } from 'zod';
import { apiWorkspace, apiError, ApiError } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { getFeeQuote } from '@/lib/honorarios/quotes';
import { feeQuotePdf } from '@/lib/honorarios/quote-pdf';
import { DocumentPdfError } from '@/lib/document-pdf-contract';

export async function GET(request: Request, { params }: { params: Promise<{ operation: string }> }) {
  try {
    const context = workspaceContext(await apiWorkspace(request));
    const { operation: id } = await params;
    const url = new URL(request.url);
    const version = z.coerce.number().int().positive().parse(url.searchParams.get('version'));
    const format = z.enum(['pdf', 'json']).parse(url.searchParams.get('format'));
    const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
    if (format === 'json') {
      const quote = await getFeeQuote(context, { id, version });
      return new Response(JSON.stringify(quote, null, 2), { headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="proposta-v${quote.version}.json"` } });
    }
    const pdf = await feeQuotePdf(context, { id, version });
    await getFeeQuote(context, { id, version });
    return new Response(new Uint8Array(pdf.bytes), { headers: { ...headers, 'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="proposta-v${pdf.quote.version}.pdf"; filename*=UTF-8''${encodeURIComponent(pdf.name)}` } });
  } catch (error) { return apiError(error instanceof DocumentPdfError ? new ApiError(error.status, error.message) : error); }
}
