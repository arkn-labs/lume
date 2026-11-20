import { handleCapability, searchParamsInput } from '@/lib/capability-route';
import { strictBooleanQueryParam } from '@/lib/query-params';
import { apiError } from '@/lib/workspace-api';

export const runtime = 'nodejs';

/** Confirms ownership before handing back an export route and the real file name. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const query = searchParamsInput(request, ['officeTemplate']);
    const includeOfficeTemplate = strictBooleanQueryParam(query.officeTemplate, 'officeTemplate');
    return await handleCapability(request, 'k5_artifacts_export_docx', {
      artifactId: (await context.params).id,
      ...(includeOfficeTemplate !== undefined ? { includeOfficeTemplate } : {}),
    });
  } catch (error) {
    return apiError(error);
  }
}
