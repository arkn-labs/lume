import { oabResponse, oabPageInput } from '@/lib/judicial/oab-http';
import { getOabSearch } from '@/lib/judicial/oab-service';
export const runtime='nodejs';
export async function GET(request:Request,{params}:{params:Promise<{jobId:string}>}) {
  return oabResponse(request,async context=>{
    const input=oabPageInput(request);
    return getOabSearch(context,(await params).jobId,input.cursor,input.limit);
  });
}
