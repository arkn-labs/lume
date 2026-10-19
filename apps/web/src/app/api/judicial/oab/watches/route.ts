import { limitedJson } from '@/lib/workspace-api';
import { oabResponse } from '@/lib/judicial/oab-http';
import { oabWatchInputSchema } from '@/lib/judicial/oab-contracts';
import { createOabWatch, getOabState } from '@/lib/judicial/oab-service';
export const runtime='nodejs';
export async function GET(request:Request) { return oabResponse(request,getOabState); }
export async function POST(request:Request) {
  return oabResponse(request,async context=>createOabWatch(context,oabWatchInputSchema.parse(await limitedJson(request))));
}
