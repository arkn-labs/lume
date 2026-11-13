import { z } from 'zod';
import { apiWorkspace, apiError, limitedJson } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import { deleteMemoryEntry, editMemoryEntry } from '@/lib/agent-memory';
import { MEMORY_ENTRY_MAX } from '@k5/contracts/memory-entries';

export const runtime = 'nodejs';

const version = z.string().regex(/^[0-9a-f]{16}$/);
const noteId = z.coerce.number().int().min(0).max(100_000);
const headers = { 'Cache-Control': 'private, no-store' };

/** One note of the person's own working memory, by hand. User and office come from the session. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const context = workspaceContext(await apiWorkspace(request, true));
    const input = z.object({ version, text: z.string().max(MEMORY_ENTRY_MAX * 4) }).parse(await limitedJson(request, 8_000));
    return Response.json({ memory: await editMemoryEntry(context, { ...input, id: noteId.parse((await params).id) }) }, { headers });
  } catch (error) { return apiError(error); }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const context = workspaceContext(await apiWorkspace(request, true));
    const input = z.object({ version }).parse({ version: new URL(request.url).searchParams.get('version') });
    return Response.json({ memory: await deleteMemoryEntry(context, { ...input, id: noteId.parse((await params).id) }) }, { headers });
  } catch (error) { return apiError(error); }
}
