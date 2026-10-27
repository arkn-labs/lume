import { createHash, timingSafeEqual } from 'node:crypto';
import { AsaasProviderError } from '@/lib/asaas/provider';
import { billingSettings, handleBillingWebhook } from '@/lib/billing/office-billing';

const MAX_BODY = 64_000;

function sameToken(sent: string, expected: string) {
  return timingSafeEqual(createHash('sha256').update(sent).digest(), createHash('sha256').update(expected).digest());
}

/**
 * Asaas deliveries authenticate with the `asaas-access-token` header. The body only points to
 * what changed; amounts and statuses are read back from Asaas before anything is credited.
 */
export async function POST(request: Request) {
  const { configured, webhookToken } = billingSettings();
  if (!configured || !webhookToken) return new Response(null, { status: 404 });
  const sent = request.headers.get('asaas-access-token');
  if (!sent || !sameToken(sent, webhookToken)) return new Response(null, { status: 401 });
  let raw = '';
  if (request.body) {
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BODY) { await reader.cancel().catch(() => undefined); return new Response(null, { status: 413 }); }
        raw += decoder.decode(value, { stream: true });
      }
      raw += decoder.decode();
    } finally { reader.releaseLock(); }
  }
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { return new Response(null, { status: 400 }); }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return new Response(null, { status: 400 });
  try {
    await handleBillingWebhook(payload as Parameters<typeof handleBillingWebhook>[0]);
    return new Response(null, { status: 200 });
  } catch (error) {
    // A refused read will not succeed on retry. A rate limit, a key without permission or an
    // unavailable Asaas may, so those deliveries stay in the queue.
    if (error instanceof AsaasProviderError && error.kind === 'rejected' && error.status !== 429 && error.upstream !== 403) return new Response(null, { status: 200 });
    console.error('[billing] webhook não processado', error instanceof Error ? error.name : typeof error);
    return new Response(null, { status: 500 });
  }
}
