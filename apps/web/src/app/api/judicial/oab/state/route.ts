import { oabResponse } from '@/lib/judicial/oab-http';
import { getOabState } from '@/lib/judicial/oab-service';
export const runtime='nodejs';
export async function GET(request:Request) { return oabResponse(request,getOabState); }
