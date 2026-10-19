import { limitedJson } from '@/lib/workspace-api';
import { oabResponse } from '@/lib/judicial/oab-http';
import { oabSearchInputSchema } from '@/lib/judicial/oab-contracts';
import { startOabSearch } from '@/lib/judicial/oab-service';
export const runtime='nodejs';
export async function POST(request:Request) {
  return oabResponse(request,async context=>startOabSearch(context,oabSearchInputSchema.parse(await limitedJson(request))));
}
