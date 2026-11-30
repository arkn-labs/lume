import { publicSignerRoute, signJson } from '@/lib/sign/http';
import { verifySignerCode } from '@/lib/sign/public';
import { limitedJson } from '@/lib/workspace-api';

export function POST(request: Request) {
  return publicSignerRoute(request, 'code-verify', async token => {
    const cookie = await verifySignerCode(token, await limitedJson(request, 1024));
    const response = signJson({ verified: true });
    response.headers.append('Set-Cookie', cookie);
    return response;
  });
}
