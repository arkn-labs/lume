import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  BILLING_ASAAS_WEBHOOK_EVENTS, billingAsaasSettings, createWebhook, listWebhooks, updateWebhook,
} from '../src/lib/billing/asaas-billing';

if (existsSync(resolve('.env.local'))) process.loadEnvFile(resolve('.env.local'));

export async function syncBillingWebhook() {
  const settings = billingAsaasSettings();
  if (!settings.configured) throw new Error('Os pagamentos ainda não foram configurados neste ambiente.');
  if (!settings.webhookToken) throw new Error('Configure BILLING_ASAAS_WEBHOOK_TOKEN com 32 a 255 caracteres.');
  let url: string;
  try {
    const base = new URL(process.env.BETTER_AUTH_URL ?? '');
    url = new URL('/api/billing/webhook', base).toString();
    if (base.protocol !== 'https:' || ['localhost', '127.0.0.1', '::1', '[::1]'].includes(base.hostname)) throw new Error();
  } catch { throw new Error('Configure BETTER_AUTH_URL com uma URL HTTPS pública para cadastrar o webhook.'); }
  const input = {
    name: 'Tensor Jud — Plano', url, email: process.env.BILLING_ASAAS_WEBHOOK_EMAIL?.trim() || undefined,
    enabled: true, interrupted: false, apiVersion: 3 as const, authToken: settings.webhookToken,
    sendType: 'SEQUENTIALLY' as const, events: [...BILLING_ASAAS_WEBHOOK_EVENTS],
  };
  const existing = (await listWebhooks()).data.find(hook => hook.url === url || hook.name === input.name);
  const webhook = existing ? await updateWebhook(existing.id, input) : await createWebhook(input);
  return { action: existing ? 'updated' as const : 'created' as const, webhook };
}

async function main() {
  const result = await syncBillingWebhook();
  console.log(result.action === 'created' ? 'Webhook do plano cadastrado no Asaas.' : 'Webhook do plano atualizado no Asaas.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : 'Não foi possível cadastrar o webhook do plano.');
    process.exitCode = 1;
  });
}
