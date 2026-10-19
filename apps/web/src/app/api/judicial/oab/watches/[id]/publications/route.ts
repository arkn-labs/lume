import { oabResponse, oabPageInput } from '@/lib/judicial/oab-http';
import { getOabWatchPublications } from '@/lib/judicial/oab-service';
export const runtime='nodejs';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {
  return oabResponse(request,async context=>{
    const input=oabPageInput(request);
    return getOabWatchPublications(context,(await params).id,input.cursor,input.limit);
  });
}
