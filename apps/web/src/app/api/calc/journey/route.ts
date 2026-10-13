import { calcApiError } from '@/lib/calc/api-error';
import { z } from 'zod';
import { apiPersonalWorkspace, limitedJson } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { createCalculationDocument, getDraft, listDrafts, saveDraft } from '@/lib/calc/journeys';
import { reviewCalculationImport } from '@/lib/calc/imports';
import { draftInput, reviewInput, documentInput } from '@/lib/calc/journey-contracts';

export async function POST(request: Request) {
  try {
    const workspace = await apiPersonalWorkspace(request, true);
    const body = z.object({ operation: z.enum(['draft-list', 'draft-get', 'draft-save', 'review', 'document']), input: z.unknown() }).parse(await limitedJson(request));
    const context = { ...workspaceContext(workspace), signal: request.signal };
    let result: unknown;
    switch (body.operation) {
      case 'draft-list': result = await listDrafts(context); break;
      case 'draft-get': result = await getDraft(context, z.object({ id: z.uuid() }).parse(body.input).id); break;
      case 'draft-save': result = await saveDraft(context, draftInput.parse(body.input)); break;
      case 'review': result = await reviewCalculationImport(context, reviewInput.parse(body.input)); break;
      case 'document': result = await createCalculationDocument(context, documentInput.parse(body.input)); break;
    }
    return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return calcApiError(error); }
}
