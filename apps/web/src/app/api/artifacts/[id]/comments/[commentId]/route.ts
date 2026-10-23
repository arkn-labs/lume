import { database } from '@/lib/database';
import { ownedArtifact } from '@/lib/ai-store';
import { apiWorkspace, apiError, ApiError, limitedJson } from '@/lib/workspace-api';
import { artifactCommentChange, changeArtifactComment, deleteArtifactComment } from '@/lib/document-human-review';

type Context = { params: Promise<{ id: string; commentId: string }> };

async function owned(request: Request, context: Context) {
  const { office, user } = await apiWorkspace(request, true);
  const owner = { officeId: office.officeId, userId: user.id };
  const { id, commentId } = await context.params;
  const artifact = await ownedArtifact(database, owner, id);
  if (!artifact) throw new ApiError(404, 'Documento não encontrado.');
  return { owner, artifact, commentId };
}

export async function PATCH(request: Request, context: Context) {
  try {
    const { owner, artifact, commentId } = await owned(request, context);
    const parsed = artifactCommentChange.safeParse(await limitedJson(request));
    if (!parsed.success) throw new ApiError(400, 'Escreva o comentário.');
    return Response.json(await changeArtifactComment(owner, artifact, commentId, parsed.data));
  } catch (error) { return apiError(error); }
}

export async function DELETE(request: Request, context: Context) {
  try {
    const { owner, artifact, commentId } = await owned(request, context);
    return Response.json(await deleteArtifactComment(owner, artifact, commentId));
  } catch (error) { return apiError(error); }
}
