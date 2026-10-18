import { limitedJson } from '@/lib/workspace-api';
import { oabResponse } from '@/lib/judicial/oab-http';
import { oabWatchChangeSchema } from '@/lib/judicial/oab-contracts';
import { changeOabWatch } from '@/lib/judicial/oab-service';
export const runtime='nodejs';
export async function PATCH(request:Request,{params}:{params:Promise<{id:string}>}) {
  return oabResponse(request,async context=>changeOabWatch(context,(await params).id,oabWatchChangeSchema.parse(await limitedJson(request))));
}
