import { z } from 'zod';
import { apiWorkspace, apiError, limitedJson } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { getPage, setPageExportOptions } from '@/lib/case-pages/service';

export const runtime = 'nodejs';

function payload(officeName: string, includeOfficeHeader: boolean) {
  return {
    typography: null,
    templateName: null,
    configuredTemplateName: null,
    officeName,
    includeOfficeHeader,
    includeOfficeTemplate: false,
  };
}

export async function GET(request: Request, context: { params: Promise<{ caseId: string; pageId: string }> }) {
  try {
    const workspace = await apiWorkspace(request);
    const { page } = await getPage(workspaceContext(workspace), await context.params);
    return Response.json(payload(workspace.office.officeName, Boolean(page.includeOfficeHeader)), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return apiError(error); }
}

export async function PATCH(request: Request, context: { params: Promise<{ caseId: string; pageId: string }> }) {
  try {
    const workspace = await apiWorkspace(request, true);
    const params = await context.params;
    const body = z.object({ includeOfficeHeader: z.boolean() }).parse(await limitedJson(request));
    const { page } = await setPageExportOptions(workspaceContext(workspace), { ...params, includeOfficeHeader: body.includeOfficeHeader });
    return Response.json(payload(workspace.office.officeName, Boolean(page.includeOfficeHeader)), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return apiError(error); }
}
