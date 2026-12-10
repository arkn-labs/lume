import { createHash } from 'node:crypto';
import { updatePrivateDocument } from '@/lib/documents/service';
import { workspaceContext } from '@/lib/application/context';
import { database } from '@/lib/database';
import { apiWorkspace, apiError, ApiError, limitedJson } from '@/lib/workspace-api';
import { ownedArtifact, publicArtifact } from '@/lib/ai-store';
import { z } from 'zod';
import { handleCapability } from '@/lib/capability-route';
type Context = { params: Promise<{ id: string }> };

function weakEtag(payload: string): string {
  return `W/"${createHash('sha256').update(payload).digest('base64url').slice(0, 22)}"`;
}

function matchesEtag(header: string | null, etag: string): boolean {
  if (!header) return false;
  const normalized = etag.replace(/^W\//, '');
  return header.split(',').some(part => part.trim().replace(/^W\//, '') === normalized);
}

export async function DELETE(request: Request, context: Context) {
  return handleCapability(request, 'k5_artifacts_delete', { artifactId: (await context.params).id });
}
export async function GET(request: Request, context: Context) {
  try {
    const { office, user } = await apiWorkspace(request);
    const artifact = await ownedArtifact(database, { officeId: office.officeId, userId: user.id }, (await context.params).id);
    if (!artifact) throw new ApiError(404, 'Documento não encontrado.');
    const body = JSON.stringify({ artifact: publicArtifact(artifact) });
    const etag = weakEtag(body);
    const headers = {
      ETag: etag,
      'Cache-Control': 'private, no-cache',
      Vary: 'Cookie',
    };
    if (matchesEtag(request.headers.get('if-none-match'), etag)) {
      return new Response(null, { status: 304, headers });
    }
    return new Response(body, {
      status: 200,
      headers: { ...headers, 'Content-Type': 'application/json' },
    });
  } catch (e) { return apiError(e); }
}
export async function PUT(request: Request, context: Context) {
  try {
    const workspace = await apiWorkspace(request, true);
    const { office, user } = workspace;
    // The person's own editor: a blank "Novo documento" is renamed, or a text emptied, like a note.
    const body = z.object({ title: z.string().trim().min(1).max(200), content: z.string().max(2_000_000), version: z.number().int().positive(), snapshot: z.boolean().default(true) }).parse(await limitedJson(request, 2_100_000));
    const owner = { officeId: (office).officeId, userId: user.id };
    const id = (await context.params).id;
    if (!await ownedArtifact(database, owner, id)) throw new ApiError(404, 'Documento não encontrado.');
    const updated = await updatePrivateDocument(workspaceContext(workspace), { id, ...body });
    if (!updated) throw new ApiError(409, 'O documento mudou em outra aba. Recarregue antes de salvar.');
    const { content, ...meta } = publicArtifact(updated);
    const metaOnly = new URL(request.url).searchParams.get('fields') === 'meta';
    return Response.json({ artifact: metaOnly ? meta : { ...meta, content } });
  } catch (e) { return apiError(e); }
}
