# Domínio justisia.com.br (migração de lume.software)

Em 02/12/2026 o domínio público migrou de `lume.software` para **`justisia.com.br`**, acompanhando o rebranding para **Justisia** (empresa, produto e agente). Os nomes internos dos Workers na Cloudflare (`lume`, `lume-integrations`, `lume-notifications`), bem como banco, filas, buckets, índices, Containers e chaves criptográficas existentes, foram preservados.

| Domínio atual | Domínio anterior (histórico) | Worker existente |
| --- | --- | --- |
| `justisia.com.br` | `lume.software` | `lume` |
| `integrations.justisia.com.br` | `integrations.lume.software` | `lume-integrations` |
| `notifications.justisia.com.br` | `notifications.lume.software` | `lume-notifications` |

O antigo proxy de IA foi descontinuado e removido; não há subdomínio dedicado de proxy de IA em `justisia.com.br`.

## Configuração atual (`justisia.com.br`)

- `BETTER_AUTH_URL=https://justisia.com.br` no web e em integrações.
- `GOOGLE_OAUTH_REDIRECT_URI=https://justisia.com.br/api/integrations/google/callback` no web.
- `GOOGLE_CALENDAR_WEBHOOK_URL=https://justisia.com.br/api/integrations/google/notify` no web e em integrações.
- Cliente Google OAuth existente: origem e callback publicados atualizados para `https://justisia.com.br`; localhost preservado.
- Google Auth: domínio autorizado e homepage `https://justisia.com.br`. A chave Picker existente não tem restrição por hostname.
- Webhook Zernio: `https://justisia.com.br/api/whatsapp/webhook`, preservando segredo, eventos e escopo.
- Webhook Asaas: `https://justisia.com.br/api/billing/webhook`, cadastrado por `pnpm --filter @k5/web billing:webhook`.
- E-mail de contato e remetente: `contato@justisia.com.br` (substituindo `contato@lume.software` e `info@lume.software`).

Cookies, instalação PWA e permissão de notificações do domínio anterior (`lume.software`) não migram automaticamente para `justisia.com.br`.

## Histórico — Migração inicial para lume.software (29/09/2026)

Em 29/09/2026 os Workers passaram a responder em `lume.software`, `integrations.lume.software` e `notifications.lume.software`, preservando banco, filas, buckets, índices, Containers e chaves criptográficas por atualização de secrets.

- Histórico — AbacatePay: webhook v2 **Lume sandbox**, `webh_dev_Drz5LPqkPBmZUCwKjmG5W2p4`, em `https://lume.software/api/billing/webhook`, usando o segredo existente. Eventos: `checkout.completed`, `checkout.refunded`, `subscription.completed`, `subscription.renewed`, `subscription.cancelled` e `subscription.payment_failed`. Os pagamentos migraram para o Asaas; estes webhooks devem ser excluídos no painel da AbacatePay.

Os dois webhooks antigos da AbacatePay continuam cadastrados no hostname antigo.
O painel só permite excluir, não editar, e seus registros históricos foram preservados.
O webhook do outro aplicativo, Plik, não foi alterado.

## Histórico — AbacatePay em produção (não aconteceu)

A loja atual, **Plik**, informa que a produção exige aceite dos termos e verificação
documental da empresa, com análise de até sete dias úteis. O fluxo foi aberto para
o titular concluir. Nenhuma cobrança foi criada e a chave publicada continua em sandbox.
Esta pendência ficou sem efeito: os pagamentos migraram para o Asaas antes da ativação.

## Asaas em produção

Ativo desde 05/11/2026. A conta Asaas da Lume Labs foi aprovada e tem chave Pix. O
Worker `lume` tem os secrets `BILLING_ASAAS_API_KEY` (`$aact_prod_`) e
`BILLING_ASAAS_WEBHOOK_TOKEN`, o webhook foi cadastrado com
`pnpm --filter @k5/web billing:webhook` e os secrets `ABACATEPAY_*` foram removidos.
As permissões usadas pelo módulo financeiro estão em
[Administração financeira](administracao-financeira.md). Não substituir a chave local
de desenvolvimento por uma chave de produção.

## Validação

- `pnpm lint`: passou, com um aviso preexistente em `src/lib/judicial/connectors/transport.ts`.
- `pnpm typecheck`: passou.
- `pnpm test`: 646 testes passaram, nenhuma falha.
- `pnpm build` e `pnpm --filter @k5/web build:vinext`: passaram.
- Tipos Wrangler regenerados, sem alteração de conteúdo.
- Dry runs dos três Workers passaram. O web usou `--containers-rollout=none`, pois o Docker local não estava disponível; nenhuma imagem de Container foi alterada.
- `pnpm db:setup`: falhou na conexão/configuração do PostgreSQL local. Os testes usaram seu PostgreSQL temporário e os builds concluíram; nenhuma migração remota foi executada.
- HTTPS: homepage, sign-in e endpoint de sessão responderam 200. Os Workers de fundo responderam 404, conforme seus handlers.
- Histórico: webhooks sem assinatura foram recusados. O segredo então existente da AbacatePay foi validado com corpo inválido assinado, recusado antes de processar eventos financeiros.

As verificações HTTP não substituem um login completo, consentimento Google ou
entrega real de evento do provedor. Cookies, instalação PWA e permissão de notificações
do hostname antigo não migram para o novo domínio.

Referência: [Custom Domains na Cloudflare](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).
