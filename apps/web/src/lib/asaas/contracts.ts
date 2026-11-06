import { z } from 'zod';
import { asaasEnvironment, type AsaasEnvironment } from '@k5/contracts/asaas-charges';

export {
  asaasChargeCreateInput, asaasChargeDto, asaasChargeGetInput, asaasChargeOperation, asaasChargePaymentInput, asaasEnvironment, asaasPaymentDto,
  asaasPaymentLabel, asaasPaymentState, type AsaasCharge, type AsaasEnvironment, type AsaasPayment,
} from '@k5/contracts/asaas-charges';

/** What the Lume keeps about the connected account: enough to recognise it, with the document masked. */
export const asaasAccount = z.object({
  name: z.string().min(1).max(500), email: z.string().max(320).nullable(),
  document: z.string().max(40).nullable(), personType: z.string().max(40).nullable(), status: z.string().max(60).nullable(),
});
export type AsaasAccount = z.infer<typeof asaasAccount>;
export const asaasWebhookState = z.enum(['active', 'unavailable', 'failed']);
export type AsaasWebhookState = z.infer<typeof asaasWebhookState>;
export const asaasConnection = z.object({
  environment: asaasEnvironment, walletId: z.string(), account: asaasAccount, version: z.string().uuid(), verifiedAt: z.string(),
  webhook: z.object({ state: asaasWebhookState, error: z.string().nullable() }),
});
export const asaasStatus = z.object({ canManage: z.boolean(), connection: asaasConnection.nullable() });
export type AsaasStatus = z.infer<typeof asaasStatus>;

export const asaasConnectInput = z.object({
  apiKey: z.string().trim().max(400).refine(value => /^\$aact_[\x21-\x7e]{10,}$/.test(value),
    'Cole a chave de API completa do Asaas. Ela começa com $aact_.'),
  expectedVersion: z.string().uuid().nullable(),
}).strict();
export const asaasVersionInput = z.object({ expectedVersion: z.string().uuid() }).strict();

export function asaasAccountStatusLabel(value: string | null): string {
  switch (value) {
    case 'APPROVED': return 'Aprovada';
    case 'PENDING': return 'Em análise no Asaas';
    case 'DENIED': return 'Reprovada no Asaas';
    case 'AWAITING_ACTION_AUTHORIZATION': return 'Aguardando autorização no Asaas';
    default: return 'Não informada';
  }
}

export function asaasWebhookLabel(webhook: { state: AsaasWebhookState; error: string | null }): string {
  switch (webhook.state) {
    case 'active': return 'Ativa: pagamentos confirmados no Asaas entram como recebimentos do honorário. Se o Asaas avisar que a fila foi interrompida, use Verificar novamente.';
    case 'unavailable': return 'Indisponível neste ambiente: o Asaas só avisa um endereço HTTPS público. Registre os recebimentos manualmente.';
    case 'failed': return `Não configurada. ${webhook.error ?? ''} Use Verificar novamente para tentar outra vez.`.replace(/\s+/g, ' ').trim();
  }
}

export function asaasEnvironmentLabel(value: AsaasEnvironment): string {
  return value === 'production' ? 'Produção' : 'Sandbox (testes, sem dinheiro real)';
}
