import { scheduleSignWork } from '@/lib/sign/background';
import { publicSignerRoute, signJson } from '@/lib/sign/http';
import { actOnPublicSignEnvelope } from '@/lib/sign/public';

export function POST(request: Request) {
  return publicSignerRoute(request, 'action', async token =>
    signJson(await actOnPublicSignEnvelope(token, request, scheduleSignWork)));
}
