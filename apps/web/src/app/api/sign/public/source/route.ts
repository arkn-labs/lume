import { publicSignerRoute, signPdfResponse } from '@/lib/sign/http';
import { downloadPublicSignSource } from '@/lib/sign/public';

export function GET(request: Request) {
  return publicSignerRoute(request, 'source', async token => {
    const { file, sha256 } = await downloadPublicSignSource(token, request.headers);
    const response = signPdfResponse(file, true);
    response.headers.set('X-Sign-Source-SHA256', sha256);
    return response;
  });
}
