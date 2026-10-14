import { handleCapability } from '@/lib/capability-route';
import type { CapabilityName } from '@/lib/capabilities/contracts';
import { apiError, apiPersonalWorkspace } from '@/lib/workspace-api';

export const runtime = 'nodejs';

const operations = {
  judgment: 'k5_research_get_judgment',
  search: 'k5_research_get_search',
  catalog: 'k5_research_filter_catalog',
  options: 'k5_research_document_options',
  confirm: 'k5_research_confirm_document_queries',
  cancel: 'k5_research_cancel_document',
  retry: 'k5_research_retry_document',
} satisfies Record<string, CapabilityName>;

export async function POST(request: Request, { params }: { params: Promise<{ operation: string }> }) {
  try {
    const { operation } = await params;
    const name = Object.entries(operations).find(([key]) => key === operation)?.[1];
    if (!name) return Response.json({ error: 'Operação não encontrada.' }, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
    // These private reads also use POST; validate the session and app origin before parsing their body.
    await apiPersonalWorkspace(request, true);
    return handleCapability(request, name);
  } catch (error) {
    const response = apiError(error);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }
}
