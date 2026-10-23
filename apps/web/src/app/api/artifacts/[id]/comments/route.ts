import { database } from '@/lib/database';
import { ownedArtifact } from '@/lib/ai-store';
import { apiWorkspace, apiError, ApiError, limitedJson } from '@/lib/workspace-api';
import { addArtifactComment, newArtifactComment } from '@/lib/document-human-review';

type Context = { params: Promise<{ id: string }> };

/** The person comments on a passage of their own document. */
export async function POST(request: Request, context: Context) {
  try {
    const { office, user } = await apiWorkspace(request, true);
    const owner = { officeId: office.officeId, userId: user.id };
    const artifact = await ownedArtifact(database, owner, (await context.params).id);
    if (!artifact) throw new ApiError(404, 'Documento não encontrado.');
    const parsed = newArtifactComment.safeParse(await limitedJson(request));
    if (!parsed.success) throw new ApiError(400, 'Escreva o comentário e selecione o trecho.');
    return Response.json(await addArtifactComment(owner, artifact, parsed.data), { status: 201 });
  } catch (error) { return apiError(error); }
}
