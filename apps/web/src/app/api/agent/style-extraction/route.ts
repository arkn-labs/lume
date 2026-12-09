import { after } from 'next/server';
import { z } from 'zod';
import { apiError, apiPersonalWorkspace, limitedJson } from '@/lib/workspace-api';
import { workspaceContext } from '@/lib/application/context';
import {
  enqueueDocumentStyleExtraction,
  enqueueGmailStyleExtractionNow,
  listStyleExtractionJobs,
  wakeDocumentStyleProcessor,
} from '@/lib/style-extraction';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store' };

const startSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('documents'), documentIds: z.array(z.string().min(1).max(128)).min(1).max(5) }),
  z.object({ kind: z.literal('gmail_sent') }),
]);

/** Lists recent style extraction jobs or starts a background extraction from uploaded docs / Gmail sent mail. */
export async function GET(request: Request) {
  try {
    const { office, user } = await apiPersonalWorkspace(request);
    return Response.json({ jobs: await listStyleExtractionJobs({ officeId: office.officeId, userId: user.id }) }, { headers });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const workspace = await apiPersonalWorkspace(request, true);
    const context = workspaceContext(workspace);
    const body = startSchema.parse(await limitedJson(request, 8_000));
    if (body.kind === 'documents') {
      const job = await enqueueDocumentStyleExtraction(context, body.documentIds);
      if (process.env.K5_RUNTIME === 'cloudflare') {
        after(() => wakeDocumentStyleProcessor());
      }
      return Response.json({ job }, { status: 202, headers });
    }
    const job = await enqueueGmailStyleExtractionNow(context);
    return Response.json({ job }, { status: 202, headers });
  } catch (error) {
    return apiError(error);
  }
}
