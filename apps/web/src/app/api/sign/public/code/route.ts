import { publicSignerRoute, requireSignTurnstile, signJson } from '@/lib/sign/http';
import { requestSignerCode } from '@/lib/sign/public';
import { limitedJson } from '@/lib/workspace-api';
import { z } from 'zod';

const input = z.strictObject({ turnstileToken: z.string().max(2048).optional() });

export function POST(request: Request) {
  return publicSignerRoute(request, 'code-send', async (token, ip) => {
    const { turnstileToken } = input.parse(await limitedJson(request, 4096));
    await requireSignTurnstile(turnstileToken, ip, 'sign-code');
    await requestSignerCode(token);
    return signJson({ sent: true });
  });
}
