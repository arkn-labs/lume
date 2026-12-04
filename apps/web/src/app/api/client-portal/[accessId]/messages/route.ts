import { apiError, limitedJson } from '@/lib/workspace-api';
import { jsonWithEtag } from '@/lib/http-etag';
import { apiClientPortal } from '@/lib/client-portal/http';
import { clientThread, markClientRead, sendClientMessage } from '@/lib/client-portal/messages';
export async function GET(request: Request, { params }: { params: Promise<{ accessId: string }> }) {
  try { return jsonWithEtag(request, await clientThread(await apiClientPortal(request), (await params).accessId)); }
  catch (error) { return apiError(error); }
}
export async function POST(request: Request, { params }: { params: Promise<{ accessId: string }> }) {
  try { return Response.json(await sendClientMessage(await apiClientPortal(request, true), (await params).accessId, await limitedJson(request, 16_384)), { status: 201 }); }
  catch (error) { return apiError(error); }
}
/** The client opened the conversation: the office's messages are read. */
export async function PUT(request: Request, { params }: { params: Promise<{ accessId: string }> }) {
  try { return Response.json(await markClientRead(await apiClientPortal(request, true), (await params).accessId)); }
  catch (error) { return apiError(error); }
}
