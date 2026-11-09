import { updatePrivateDocument } from '@/lib/documents/service';
import { workspaceContext } from '@/lib/application/context';
import { database } from '@/lib/database';
import { apiWorkspace, apiError, ApiError, limitedJson } from '@/lib/workspace-api';
import { ownedArtifact, publicArtifact } from '@/lib/ai-store';
import { documentWriteInput } from '@k5/contracts/documents/artifacts';
import { handleCapability } from '@/lib/capability-route';
type Context = { params: Promise<{ id: string }> };
export async function DELETE(request: Request, context: Context) {
  return handleCapability(request, 'k5_artifacts_delete', { artifactId: (await context.params).id });
}
export async function GET(request: Request, context: Context) {
  try {
    const { office, user } = await apiWorkspace(request);
    const artifact = await ownedArtifact(database, { officeId: office.officeId, userId: user.id }, (await context.params).id);
    if (!artifact) throw new ApiError(404, 'Documento não encontrado.');
    return Response.json({ artifact: publicArtifact(artifact) });
  } catch (e) { return apiError(e); }
}
export async function PUT(request: Request, context: Context) {
  try {
    const workspace = await apiWorkspace(request, true);
    const { office, user } = workspace;
    const body = documentWriteInput.parse(await limitedJson(request, 2_100_000));
    const owner = { officeId: (office).officeId, userId: user.id };
    const id = (await context.params).id;
    if (!await ownedArtifact(database, owner, id)) throw new ApiError(404, 'Documento não encontrado.');
    const updated = await updatePrivateDocument(workspaceContext(workspace), { id, ...body });
    if (!updated) throw new ApiError(409, 'O documento mudou em outra aba. Recarregue antes de salvar.');
    return Response.json({ artifact: publicArtifact(updated) });
  } catch (e) { return apiError(e); }
}
