import { apiPersonalWorkspace, apiError } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { recordIntegration } from '@/lib/office-audit/capabilities';
import { disconnectWhatsApp } from '@/lib/whatsapp/connection';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const context = workspaceContext(await apiPersonalWorkspace(request, true));
    const result = await disconnectWhatsApp(context);
    await recordIntegration(context, 'whatsapp', false);
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return apiError(error); }
}
