import { publicSignerRoute, signJson } from '@/lib/sign/http';
import { getPublicSignEnvelope } from '@/lib/sign/public';

export function GET(request: Request) {
  return publicSignerRoute(request, 'read', async token =>
    signJson(await getPublicSignEnvelope(token, request.headers)));
}
