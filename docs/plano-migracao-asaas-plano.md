# Migração dos pagamentos do Lume da AbacatePay para o Asaas

Objetivo: o Plano Lume, o uso extra, os módulos extras e as assinaturas passam a ser pagos pelo
Asaas Checkout, na conta Asaas da Lume Labs. A AbacatePay sai do código.

Escopo decidido em 27/10/2026:

- **Forma de pagamento:** Asaas Checkout, a página hospedada pelo Asaas. O avulso aceita PIX e
  cartão; a assinatura é recorrente no cartão. O Lume não pede CPF/CNPJ: quem paga preenche os
  dados na página. A alternativa, uma fatura por `POST /payments`, foi descartada porque exigiria
  pedir CPF/CNPJ no Lume antes do primeiro pagamento.
- **AbacatePay:** sai inteira do código. As linhas antigas ficam no banco como histórico.
- **Validação:** a conta sandbox da Lume Labs serve para validar o fluxo de verdade.

Cada frente tem um commit, e todas vão no mesmo PR.

## Situação anterior

Avaliação de 26/10/2026, com o código em `5d79b6b`:

- `src/lib/billing/abacatepay.ts` é o cliente v2 da AbacatePay.
  - `office-billing.ts` abre o checkout de um mês do plano, do uso extra (`CREDITS`) ou de um módulo
    (`MODULE`). O app identifica a cobrança pela reserva em `billing_checkout_reservation` e pelo
    `externalId`.
  - `subscriptions.ts` cuida das assinaturas.
  - `platform-billing.ts` reúne as ações da administração: link avulso ou de assinatura, reembolso,
    cancelamento e atualização.
- **Produção só cobra em teste.** O Worker `lume` usa a chave de Dev mode da loja Plik, e as 15
  cobranças de produção são `dev_mode=true`. Como `credit()` não olha o ambiente, quem paga com o
  cartão de teste `4242…` recebe mês de plano, uso extra de IA (custo real) ou módulos.
- **O webhook confia no corpo.** A chave do HMAC da AbacatePay é pública, então só o
  `webhookSecret` da URL autentica a entrega.
  - `checkout.completed` credita o que o corpo diz, sem consultar a API.
  - `subscription.renewed` credita qualquer `checkout.id` e valor que vierem no corpo.
  - O segredo trafega na query string, e o Worker guarda logs e traces.
- **Cobranças pendentes ficam para sempre.** Avulsos pendentes com mais de 7 dias não são mais
  consultados. Em produção, 13 cobranças estão PENDING, ao menos 9 delas fora da janela, e inflam o
  total "pendente" do financeiro.
- **Uma resposta perdida trava o escritório.** Quando a resposta da criação se perde, a reserva
  fica `CREATING` até a AbacatePay devolver o checkout pelo `externalId`. Enquanto isso, o
  escritório não abre plano, uso extra nem módulo.
- **A permissão da chave está incompleta.** `.env.example` não lista `SUBSCRIPTION:DELETE` nem
  `REFUND:CREATE`, que o cancelamento e o reembolso usam.
- **O Asaas já existe no repo, mas para outro fim.** Ele é usado na conta de cada escritório para
  cobrar honorários: `src/lib/asaas/*`, migrações 0071–0073 e `docs/plano-integracao-asaas.md`.
  `src/lib/asaas/provider.ts` (`asaasRequest`, `withAsaasTransport`) já resolve timeout, limite de
  resposta, `redirect: 'manual'` e erros em pt-BR, e `tests/asaas-fake.ts` simula a API.

### Comportamento do Asaas confirmado no sandbox (27/10/2026)

- **Conta sandbox:** "LUME LABS INOVA SIMPLES (I.S.)", pessoa jurídica, situação APPROVED. Não tinha
  chave PIX, e sem ela o checkout com PIX é recusado ("é necessário criar uma chave Pix"). Uma chave
  EVP foi criada no sandbox. A produção também vai precisar de uma.
- **Criação:** `POST /v3/checkouts` devolve `id`, `link` (a URL para o pagador), `status: ACTIVE`,
  `externalReference` e o resto do pedido. Funciona no avulso (`DETACHED`, PIX + cartão) e na
  recorrência (`RECURRENT`, cartão, `subscription.cycle = MONTHLY`).
- **Consulta:** `GET /v3/checkouts/{id}` e a listagem de checkouts respondem 404, ou seja, não
  existe consulta de checkout. O estado vem dos webhooks `CHECKOUT_*` e das cobranças geradas, que
  `GET /v3/payments?checkoutSession=<id>` lista. A assinatura também tem o campo `checkoutSession`.
- **Callback:** o objeto `callback` (`successUrl`, `cancelUrl`, `expiredUrl`) é obrigatório, e o
  Asaas recusa URLs `http://localhost`.
- **Cliente:** `customer` com id inexistente é recusado ("O campo customer é inválido"). Sem
  `customer`, quem paga preenche os dados.
- **Cancelamento:** `POST /v3/checkouts/{id}/cancel` devolve `status: CANCELED`.
- **Webhook:** autentica pelo header `asaas-access-token`, com `authToken` de 32 a 255 caracteres.
  A entrega é at least once, e o `id` do evento identifica a entrega. A fila para depois de 15
  falhas seguidas.

## Decisões gerais

- **Configuração:** `BILLING_ASAAS_API_KEY` (chave da conta Lume Labs) e
  `BILLING_ASAAS_WEBHOOK_TOKEN` (32–255 caracteres) substituem `ABACATEPAY_API_KEY` e
  `ABACATEPAY_WEBHOOK_SECRET`. `BILLING_PLAN_PRICE_CENTS` continua. `BILLING_ASAAS_RETURN_BASE_URL`
  é opcional: é a base HTTPS pública dos callbacks e, vazia, vale `BETTER_AUTH_URL`.
- **Ambiente:** vem do prefixo da chave, `$aact_prod_` para produção e `$aact_hmlg_` para sandbox.
  Uma chave sem prefixo deixa os pagamentos desconfigurados.
  - `dev_mode` passa a significar sandbox.
  - Com `NODE_ENV=production`, uma chave de sandbox só vale com `BILLING_ALLOW_SANDBOX=true`. Assim,
    o cartão de teste nunca libera nada na produção por engano.
- **Nunca confiar no corpo do webhook.** O webhook só aponta o que mudou; o Lume relê a cobrança
  (`GET /payments/{id}`) ou a assinatura (`GET /subscriptions/{id}`) antes de creditar ou estornar.
  - O valor pago precisa bater com o valor da cobrança, e o ambiente com o da linha.
  - Uma cobrança que não é do Lume é ignorada.
- **Cliente reaproveitado.** Depois do primeiro pagamento, o `customer` da cobrança fica em
  `office_billing.asaas_customer_id`, e os checkouts seguintes do escritório o reaproveitam.
- **Reaproveitamento e expiração.** O checkout expira em 60 min (`minutesToExpire`). Um pendente é
  reaproveitado por 30 min, para o link ter sempre ao menos meia hora. Passado `expires_at` sem
  cobrança paga, a cobrança vira `EXPIRED`, qualquer que seja a idade.
- **Resposta perdida.** Sem consulta de checkout, um checkout cuja resposta se perdeu não tem link
  conhecido, então ninguém consegue pagá-lo. A reserva vira `FAILED` na hora e libera o escritório;
  o checkout órfão expira sozinho.
- **Mesma rota.** O webhook continua em `/api/billing/webhook`, agora autenticado pelo header. O
  cadastro na conta é feito por script (`pnpm --filter @k5/web billing:webhook`), não a cada
  requisição.
- **Subagentes escrevem o código.** A orquestração revisa, roda lint, typecheck e os testes de
  cobrança (`pnpm --filter @k5/web test tests/billing.test.ts tests/asaas.test.ts`), valida no
  sandbox e faz o commit de cada frente.

## Frente 1: base Asaas da plataforma

### Feito

- Migração `0121_billing_asaas.sql`:
  - `billing_checkout`: `provider` (`abacatepay` | `asaas`, as linhas antigas viram `abacatepay`,
    padrão novo `asaas`), `expires_at TIMESTAMPTZ` e `customer_id TEXT`;
  - `billing_subscription`: `provider`, com a mesma regra;
  - `office_billing`: `asaas_customer_id TEXT`;
  - o histórico da AbacatePay é encerrado: PENDING vira EXPIRED, reservas `PREPARING`/`CREATING`
    viram `FAILED`, e assinaturas `PENDING`/`ACTIVE` viram `CANCELLED`.
- `src/lib/billing/asaas-billing.ts`, sobre `asaasRequest`, com esquemas zod só dos campos usados:
  - `billingSettings()`: chave, ambiente, `configured`, a trava de sandbox em produção, o token do
    webhook e a base dos callbacks;
  - checkouts: `createCheckout` e `cancelCheckout`;
  - cobranças: `listPayments({ checkoutSession | subscription })`, `getPayment` e `refundPayment`;
  - assinaturas: `getSubscription` e `deleteSubscription`;
  - webhooks: `listWebhooks`, `createWebhook` e `updateWebhook`.
- `scripts/billing-webhook.ts` e o script `billing:webhook` cadastram ou atualizam, de forma
  idempotente, o webhook "Lume — Plano":
  - endereço `<BETTER_AUTH_URL>/api/billing/webhook`, com `sendType: SEQUENTIALLY`;
  - eventos de checkout, de cobrança e de assinatura;
  - `authToken = BILLING_ASAAS_WEBHOOK_TOKEN`.
- `tests/asaas-fake.ts` ganha a conta de cobrança da plataforma, no host `api-sandbox.asaas.com`:
  checkouts, cobranças geradas por checkout e assinatura, pagamento simulado, estorno, assinaturas
  e webhooks.
- `.env.example` recebe as variáveis novas, mas a AbacatePay continua até a frente 4.
- **Testes.** `tests/asaas-billing.test.ts` cobre configuração e trava de sandbox, formato dos
  checkouts, paginação, recusas e o cadastro idempotente do webhook.
- **Validação no sandbox real:**
  - checkout avulso e recorrente criados e cancelados pelo cliente novo;
  - `listPayments({ checkoutSession })` respondeu;
  - assinatura inexistente vira `AsaasProviderError` `rejected`, com upstream 404.

### Decisões

- **Script do webhook.** `billing:webhook` roda com `--conditions=react-server`, porque o módulo é
  `server-only`.
- **Endereço do webhook.** Usa `BETTER_AUTH_URL`, porque a entrega precisa chegar ao app.
  `BILLING_ASAAS_RETURN_BASE_URL` vale só para os retornos do pagador.
- **Histórico da AbacatePay.** A migração encerra o histórico na hora, e não na frente 4. Toda
  cobrança antiga é de sandbox e não terá mais cliente para ser conferida.

## Frente 2: cobrança e baixa pelo Asaas

### Feito

- **Checkout.** `startPlanCheckout`, `startExtraUsageCheckout` e `startModuleCheckout` abrem o
  checkout no Asaas.
  - Avulso: `DETACHED`, com PIX e cartão.
  - Assinatura: `RECURRENT`, com cartão, `cycle MONTHLY` e primeira cobrança no dia.
  - `externalReference` = id da reserva. O item leva o nome do produto e o valor em reais.
  - `product_id` guarda a chave do produto (`lume-plano-mensal-19900` etc.).
- **Cobranças pendentes.** `syncPendingCheckouts` lê `GET /payments?checkoutSession=` de cada
  cobrança pendente, sem limite de idade:
  - paga (`CONFIRMED`, `RECEIVED`, `RECEIVED_IN_CASH`) → `credit`, que grava `payment_id`,
    `customer_id`, o comprovante e o cliente do escritório;
  - estornada ou contestada → `refund`;
  - sem cobrança e com `expires_at` vencido → `EXPIRED`.
- **Crédito.** `credit` só credita quando o valor bate com a cobrança e o ambiente com a linha.
- **Webhook.** `/api/billing/webhook` passa a funcionar assim:
  - Compara o header `asaas-access-token` em tempo constante e lê o corpo com limite de 64 KB.
  - Evento repetido não tem efeito.
  - `PAYMENT_*`: relê a cobrança e decide pelo `checkoutSession` ou pela `subscription` dela.
  - `CHECKOUT_PAID`: confere as cobranças do checkout.
  - `CHECKOUT_EXPIRED` e `CHECKOUT_CANCELED`: marcam a cobrança pendente.
  - `SUBSCRIPTION_*`: relê a assinatura e a liga pelo `checkoutSession`.
  - Responde 200 a tudo que foi tratado ou ignorado, e 500 só quando o banco ou o Asaas falham,
    para o Asaas reenviar.
- **Assinatura.** Cada cobrança paga credita um mês: a primeira na linha do checkout, as seguintes
  em uma linha nova com id = id da cobrança. Uma cobrança vencida marca `payment_failed`; a
  remoção ou inativação marca `CANCELLED`.
- **Ações da administração.** As mesmas funções de domínio atendem a plataforma, por isso entram
  nesta frente:
  - `createClientCheckout` gera o link avulso ou de assinatura pelo Asaas;
  - o reembolso usa `POST /payments/{payment_id}/refund`, com o valor total, e vale para qualquer
    cobrança paga, inclusive as de assinatura, o que o Asaas permite. A confirmação chega por
    `PAYMENT_REFUNDED` ou pela atualização;
  - o cancelamento usa `DELETE /subscriptions/{id}`;
  - `refreshClientBilling` relê cobranças, assinaturas e ações incertas, e mantém a regra de nunca
    reenviar uma ação já despachada.
- **Cliente da AbacatePay.** `src/lib/billing/abacatepay.ts` sai junto, porque nada mais o usa.
- **Testes.** `tests/billing.test.ts` é reescrito sobre o fake do Asaas e mantém os cenários de
  hoje: concorrência, idempotência, mês exato no estorno, módulos, uso extra, isolamento entre
  escritórios e autenticação do webhook. Entram cenários novos:
  - corpo forjado não credita;
  - valor divergente não credita;
  - sandbox em produção não libera nada;
  - pendente antigo expira;
  - resposta perdida libera a reserva.

### Decisões

- **Uma função aplica a cobrança.** `applyPayment` é a única que credita ou estorna, e só recebe
  cobranças relidas da API. O webhook nunca usa valor ou situação que vêm no corpo.
- **Renovações.** Cada cobrança de assinatura vira uma linha própria, com id = id da cobrança. As
  cobranças futuras que o Asaas gera aparecem como pendentes com o link da fatura. A conciliação
  de checkouts pendentes ignora essas linhas (`payment_id` preenchido).
- **Pagamento em dobro.** Um checkout pago duas vezes (por exemplo, PIX abandonado e pago depois
  do cartão) credita só a primeira cobrança confirmada. A segunda fica para reembolso manual.
- **Respostas do webhook.** Recebe 200 a recusa definitiva do Asaas: dado inválido ou cobrança
  inexistente. Limite de consultas (429), chave sem permissão (403), chave inválida (401) e
  indisponibilidade recebem 500, para o Asaas reenviar.
- **Teste de erro inesperado.** O teste "refresh … surfaces unexpected errors" virou "tolera
  provedor indisponível", porque o provider já converte qualquer falha de transporte em
  `unavailable`.
- **Erro 403.** O provider passou a guardar o 403 em `upstream`, para a plataforma distinguir uma
  chave sem permissão.

### Validação

- `tests/billing.test.ts` reescrito sobre o Asaas simulado.
- `billing`, `asaas-billing` e `asaas` passaram: 38 testes, nenhuma falha.
- Lint dos arquivos alterados passou, e o `tsc` passou excluindo os caches antigos `.next-*` e
  `playwright-report/`.
- O comportamento com uma cobrança paga de verdade no sandbox fica para a validação manual da
  frente 4.

## Frente 3: telas e textos

### Feito

- **Página Plano.** A página, o painel de cobrança e as mensagens citam o Asaas. O texto de
  "aguardando confirmação" vale para PIX e cartão.
- **Plataforma.** O financeiro e o cliente da plataforma mostram "Sandbox" ou "Produção" e o novo
  texto do reembolso, agora permitido também nas cobranças de assinatura.
- **Termos de uso e Política de privacidade.** O operador de pagamento passa a ser o Asaas. O
  texto jurídico fica para revisão humana.

- **Página Plano.** Cobranças de assinatura não pagas aparecem com o rótulo "Assinatura mensal".
- **Reembolso na plataforma.** A tela usa o campo `refundable` (cobrança do Asaas com
  `payment_id`), e linhas antigas da AbacatePay não oferecem reembolso. A confirmação de
  reembolso de uma cobrança de assinatura avisa que a assinatura continua.
- **Assinatura com fatura vencida.** O aviso agora diz que a última cobrança não foi paga e
  continua em aberto no Asaas.

### Pendente

- **Revisão jurídica.** Nos Termos de uso e na Política de privacidade só o nome do fornecedor
  mudou, e as datas de versão foram mantidas.
- **Navegador.** Conferir as telas em desktop e celular na validação da frente 4.

## Frente 4: limpeza, documentação e validação

### Feito

- **Configuração.** `ABACATEPAY_*` saiu do `.env.example` e de `worker-configuration.d.ts`.
- **Documentação.**
  - O README do app, `docs/administracao-financeira.md`, `docs/ambientes.md`,
    `docs/dominio-lume.md` e `docs/documentos-legais.md` descrevem o Asaas.
  - As receitas do verify-lume foram atualizadas nas cópias de `.claude` e de `.agents`, que
    continuam idênticas.
  - `docs/validacao-abacatepay.md` ficou marcado como histórico.
  - Planos e auditorias datados não mudaram.
- **Correção encontrada no sandbox.** O Asaas não devolve a primeira cobrança de uma assinatura
  em `GET /payments?checkoutSession=`, nem filtra `GET /subscriptions` por `checkoutSession`,
  embora as duas tragam o id do checkout. Sem webhook, a assinatura paga nunca seria creditada e
  viraria `EXPIRED`.
  - `findSubscriptionByCheckout` lista as assinaturas recentes (mais novas primeiro, até
    10 páginas) e filtra pelo `checkoutSession`.
  - `settleCheckoutPayments` usa essa busca na página Plano e nos webhooks `CHECKOUT_*` antes de
    qualquer expiração.
  - O Asaas simulado dos testes passou a se comportar como o real.

### Validação no sandbox real (27/10/2026)

Rodou numa instância isolada do verify-lume, com a chave sandbox da Lume Labs. O pagamento foi
feito à mão na página do Asaas, porque o reCAPTCHA recusa navegador automatizado.

- **Mês do plano por PIX.**
  - O botão "Pagar um mês" abriu o checkout.
  - A cobrança foi confirmada pela API do sandbox, e a releitura ao voltar a `/app/billing`
    creditou o mês (até 27/11).
  - Ficaram gravados `payment_id`, `customer_id`, o comprovante e
    `office_billing.asaas_customer_id`.
- **Uso extra (+25%, R$ 45,09) no cartão.** Ficou pago, e o limite de uso subiu.
- **Assinatura no cartão (link pela API da administração).** O webhook em formato real
  (`SUBSCRIPTION_CREATED`, `PAYMENT_CONFIRMED`), com token, ligou a assinatura e creditou mais
  um mês (até 27/12).
  - A entrega repetida não teve efeito.
  - Sem token ou com token errado: 401.
  - Corpo forjado com cobrança inexistente: 200 sem efeito.
  - A busca nova achou a assinatura real em uma chamada.
- **Reembolso no cartão pela administração.** `REFUNDED` no Asaas e no Lume, a ação ficou
  `SUCCEEDED` e o uso extra saiu do limite.
- **Reembolso do PIX.** O Asaas recusou com "Saldo insuficiente" (conta sandbox sem saldo). A
  ação ficou `FAILED`, o mês continuou pago e a mensagem do Asaas chegou à tela.
- **Cancelamento da assinatura.** `INACTIVE`/excluída no Asaas e `CANCELLED` no Lume, com o
  prazo pago preservado.
- **Telas.** A página Plano cita o Asaas, mostra "Assinatura mensal" na cobrança pendente e o
  comprovante nas pagas. A 390 px não há rolagem horizontal, e "Adicionar um mês" fica
  acessível.
- **Testes.** `billing`, `asaas-billing` e `asaas` passaram: 40 testes, nenhuma falha.
- **Limpeza.** A instância, o banco temporário e `.next-verify` foram removidos. As capturas
  ficam em `apps/web/.e2e/verify/20261027T133553-1c9e9e/`, ignorado pelo Git.

### Pendente

- **Webhook real.** O webhook de produção foi cadastrado em 05/11/2026 (veja "Produção"), mas
  falta ver uma entrega real do Asaas, que só acontece com um pagamento real.
- **Reembolso de PIX.** Falta repetir com saldo disponível.
- **Revisão jurídica** dos Termos de uso e da Política de privacidade (frente 3).
- **Suíte completa e build.** `pnpm test` completo e `pnpm build` ficam para a CI do PR, por
  causa da memória local.

### Decisões

- **Validação manual.** O pagamento na página do Asaas fica manual. O reCAPTCHA bloqueia o
  Playwright, com ou sem janela.
- **Clientes no Asaas.** Cada checkout aberto antes do primeiro pagamento do escritório cria um
  cliente novo no Asaas, porque quem paga preenche os dados na página. O cliente só é
  reaproveitado depois que `asaas_customer_id` é gravado.

## Produção

### Antes

A conta Asaas da Lume Labs aguardava aprovação, e o Worker `lume` não tinha chave do Asaas. A
página Plano mostrava os pagamentos como não configurados, em vez de cobrar em modo de teste.

### Feito (05/11/2026)

- **Conta.** `GET /myAccount/status` devolveu `APPROVED` nos quatro itens, e a chave Pix (CNPJ)
  está `ACTIVE`.
- **Secrets no Worker `lume`.** `BILLING_ASAAS_API_KEY` (`$aact_prod_`) e
  `BILLING_ASAAS_WEBHOOK_TOKEN` (64 caracteres aleatórios). `BILLING_ALLOW_SANDBOX` não foi
  definido.
- **Webhook.** `billing:webhook` cadastrou "Tensor Jud — Plano" em
  `https://lume.software/api/billing/webhook`, ativo, `SEQUENTIALLY`, com token e os 17 eventos.
  O Asaas exige e-mail de aviso: `BILLING_ASAAS_WEBHOOK_EMAIL=info@lume.software`, o e-mail da
  conta.
- **Conferência.** O webhook de produção respondeu 401 sem token e 200 com token.
- **Limpeza.** `ABACATEPAY_API_KEY` e `ABACATEPAY_WEBHOOK_SECRET` saíram do Worker.

### Pendente

- **Pagamento real.** Pagar um mês em produção e conferir o crédito e a entrega do webhook.
- **Reembolso de PIX** com saldo disponível, que pode ser o reembolso desse pagamento.
- **Painel da AbacatePay.** Excluir os webhooks antigos no painel.

### Decisões

- **Token do webhook.** Ele existe só no secret do Worker e no Asaas. Para rodar
  `billing:webhook` de novo, gere outro token e grave nos dois lugares.
