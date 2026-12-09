import { z } from 'zod';
import { workspaceContext } from '@/lib/application/context';
import { assertModuleOpen, ModuleLockedError } from '@/lib/billing/modules';
import { publicationTriagePatch, publicationTriageResponse } from '@/lib/judicial/triage-http';
import { getPublicationTriage, setPublicationTriage } from '@/lib/judicial/triage-service';
import { ApiError, apiError, apiPersonalWorkspace, limitedJson } from '@/lib/workspace-api';

type Route = { params: Promise<{ caseId: string }> };
const caseIdSchema = z.string().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/);
const privateHeaders = { 'Cache-Control': 'private, no-store' };

async function handle(request: Request, { params }: Route, write: boolean) {
  let activating = false;
  try {
    const context = workspaceContext(await apiPersonalWorkspace(request, write));
    const caseId = caseIdSchema.parse((await params).caseId);
    // Case routes are outside /api/judicial, so the path-based module gate doesn't cover them.
    await assertModuleOpen(context.officeId, 'publications', undefined, context.userId);

    let result: Awaited<ReturnType<typeof getPublicationTriage>>;
    if (write) {
      const contentType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
      if (contentType !== 'application/json') throw new ApiError(415, 'Envie os dados em JSON.');
      const { enabled } = publicationTriagePatch.parse(await limitedJson(request, 1024));
      activating = enabled;
      result = await setPublicationTriage(context, caseId, enabled);
    } else {
      result = await getPublicationTriage(context, caseId);
    }

    const response = publicationTriageResponse.safeParse(result);
    if (!response.success) throw new ApiError(500, 'Não foi possível carregar a triagem.');
    return Response.json(response.data, { headers: privateHeaders });
  } catch (error) {
    if (error instanceof ModuleLockedError) {
      return Response.json({ code: 'MODULE_LOCKED', error: error.message }, { status: 403, headers: privateHeaders });
    }
    if (activating && error instanceof ApiError && error.status === 428) {
      return Response.json({ code: 'AI_NOTICE_REQUIRED', error: 'Leia o aviso de IA para ativar a triagem.' },
        { status: 428, headers: privateHeaders });
    }
    const response = apiError(error);
    response.headers.set('Cache-Control', privateHeaders['Cache-Control']);
    return response;
  }
}

export function GET(request: Request, route: Route) {
  return handle(request, route, false);
}

export function PATCH(request: Request, route: Route) {
  return handle(request, route, true);
}
