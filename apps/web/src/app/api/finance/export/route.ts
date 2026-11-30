import { apiWorkspace, apiError, ApiError } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { withAuditHeaders } from '@/lib/office-audit/request';
import { exportFinanceCsv } from '@/lib/finance/reports';

const kinds = new Set(['entries', 'cashflow', 'dre']);

/** A CSV of the office's finance: entries, cash flow or DRE for a period. Office and user come from the session. */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const kind = url.searchParams.get('kind') ?? 'entries';
    if (!kinds.has(kind)) throw new ApiError(400, 'Escolha lançamentos, fluxo de caixa ou DRE.');
    const param = (key: string) => url.searchParams.get(key) || undefined;
    const workspace = await apiWorkspace(request);
    const context = { ...workspaceContext(workspace), signal: request.signal };
    const input = { kind, from: param('from'), to: param('to'), basis: param('basis'), granularity: param('granularity'), accountId: param('accountId') };
    const result: unknown = await withAuditHeaders(request.headers, () => exportFinanceCsv(context, input as Parameters<typeof exportFinanceCsv>[1]));
    const { csv, filename } = typeof result === 'string'
      ? { csv: result, filename: `financeiro-${kind}.csv` }
      : (result as { csv: string; filename?: string });
    const name = (filename ?? `financeiro-${kind}.csv`).replace(/[^\w.-]+/g, '_');
    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${name}"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    const response = apiError(error);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }
}
