import { handleCapability } from '@/lib/capability-route';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  return handleCapability(request, 'k5_artifacts_list', {
    ...(params.has('limit') ? { limit: Number(params.get('limit')) } : {}),
    ...(params.has('offset') ? { offset: Number(params.get('offset')) } : {}),
    ...(params.has('query') ? { query: params.get('query') } : {}),
    ...(params.has('everywhere') ? { everywhere: params.get('everywhere') === 'true' } : {}),
  });
}

export async function POST(request: Request) {
  return handleCapability(request, 'k5_artifacts_create');
}
