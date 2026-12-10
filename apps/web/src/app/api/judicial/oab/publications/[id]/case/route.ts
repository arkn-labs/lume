import { limitedJson } from '@/lib/workspace-api';
import { oabResponse } from '@/lib/judicial/oab-http';
import { oabCaseLinkInputSchema } from '@/lib/judicial/oab-contracts';
import { linkOabPublicationToCase } from '@/lib/judicial/oab-case-link';
export const runtime='nodejs';
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}) {
  return oabResponse(request,async context=>linkOabPublicationToCase(context,(await params).id,oabCaseLinkInputSchema.parse(await limitedJson(request))));
}
