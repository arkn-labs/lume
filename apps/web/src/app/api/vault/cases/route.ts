import { createHash } from 'node:crypto';
import { assertCapabilityAllowed, workspaceContext } from '@/lib/application/context';
import { handleCapability } from '@/lib/capability-route';
import { listVaultCases } from '@/lib/vault';
import { apiError, apiWorkspace } from '@/lib/workspace-api';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const summary = new URL(request.url).searchParams.get('summary') === '1';
  if (summary && !request.headers.get('x-k5-surface')) {
    try {
      const workspace = await apiWorkspace(request, false);
      const context = { ...workspaceContext(workspace), signal: request.signal };
      await assertCapabilityAllowed(context, 'k5_vault_list_cases');
      const cases = await listVaultCases(context.officeId, context.userId, { summary: true, includeShared: true });
      const body = JSON.stringify({ cases });
      const etag = `W/"${createHash('sha256').update(body).digest('base64url').slice(0, 22)}"`;
      const headers = { 'Cache-Control': 'private, no-cache', Vary: 'Cookie', ETag: etag };
      const ifNoneMatch = request.headers.get('if-none-match');
      if (ifNoneMatch && ifNoneMatch.split(',').some(tag => tag.trim() === etag)) {
        return new Response(null, { status: 304, headers });
      }
      return new Response(body, {
        status: 200,
        headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' },
      });
    } catch (error) {
      const response = apiError(error);
      response.headers.set('Cache-Control', 'private, no-store');
      return response;
    }
  }
  return handleCapability(request, 'k5_vault_list_cases');
}

export async function POST(request: Request) {
  return handleCapability(request, 'k5_vault_create_case');
}
