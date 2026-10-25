# Módulos base e módulos extras

Branch `feat/modulos-extras`, um commit por frente. Cada frente mantém a situação anterior para comparar com o que mudou.

Pedido: separar os módulos que todo escritório tem dos que o cliente compra à parte, e permitir que o financeiro venda módulos extras por um mês, sem assinatura recorrente, como já vende uso extra.

Decisões gerais, tomadas com o dono do produto em 24/10/2026:

- **Extras são os módulos que estavam em BETA:** Pesquisa, Processos, Modelos de petição, Revisão de exemplos, Honorários, Cálculos jurídicos e Anúncios. Os demais são base: Início, Lume, Cofre, Calendário, Escritório, E-mails, Mensagens, WhatsApp, Integrações e Plano.
- **Preço por módulo, editável** em Administração → Financeiro. O preço inicial de R$ 49,00 por mês é provisório.
- **Escritórios existentes ganham 30 dias de cortesia** em todos os extras, a partir da migração.
- **Um módulo comprado exige o plano em dia.** Uma cortesia dada pela administração vale mesmo sem plano, porque é uma decisão explícita de quem a dá.
- **A administração pode liberar um módulo até uma data**, com motivo e registro de auditoria.

## 1. Catálogo, acesso e bloqueio dos módulos extras

**Situação anterior.** Todos os módulos abriam para todos os escritórios. `beta: true` em `src/lib/navigation.ts` só punha a etiqueta BETA no menu e deixava o módulo fora da barra até a pessoa fixá-lo. Pesquisa ficava escondida por `unreleasedModules`. Anúncios e WhatsApp dependiam de feature flag. Nada ligava um módulo a um pagamento.

**Feito.**
- `extra: true` marca os módulos extras em `navigation.ts` (`extraModuleSlugs`, `isExtraModule`). A etiqueta BETA continua independente.
- Migração `0116_extra_modules.sql`: `module_price` (preço mensal por módulo) e `office_module_access` (cada mês comprado ou cortesia é uma linha com início, fim e `revoked_at`). Ela concede a cortesia de 30 dias a todo escritório que já existe.
- `src/lib/billing/modules.ts`: `moduleAccess`, `lockedModules` e `assertModuleOpen` decidem o acesso. Uma compra só conta com `office_billing.paid_until` no futuro; uma cortesia conta sozinha.
- O bloqueio vale nas três entradas do servidor:
  - **API:** `apiWorkspace` e `apiPersonalWorkspace` recusam com 403 as rotas `/api/judicial`, `/api/honorarios`, `/api/calc`, `/api/petition-models`, `/api/dataset-review` e `/api/ads` quando o módulo está fechado.
  - **Capacidades:** `runCapability` recusa os grupos `judicial`, `honorarios` e `calc` com `FORBIDDEN`. Isso cobre a interface, o WebMCP e o agente.
  - **Agente:** `agentTools` deixa de oferecer as ferramentas dos módulos fechados (`chat-turn.ts` passa `lockedModules`).
- Páginas: `officePage` troca a página de um módulo fechado por `ModuleLocked`, que diz que o módulo é extra, mostra o preço e leva a Plano → Módulos extras. Se o mês está pago mas o plano venceu, ela diz isso.
- No caso do Cofre, as abas Honorários e Processos somem quando o módulo correspondente está fechado (`ModuleAccessProvider` no layout do escritório, `useModuleOpen`).
- Testes em `tests/extra-modules.test.ts`: rota real com sessão (403 e depois 200), capacidade recusada e liberada, ferramentas do agente, cortesia (autorização, idempotência, auditoria, encerramento) e preços.

**Pendente.**
- Rodar `pnpm test`. A pessoa vai fazer uma limpeza da suíte antes, então os testes não rodaram nesta branch. Devem quebrar os testes que chamam capacidades de `judicial`, `honorarios` ou `calc` por `runCapability` ou pelas rotas, ou que contam as ferramentas do agente, com escritórios criados depois da migração. Eles precisam liberar o módulo na fixture, por exemplo com uma linha `grant` em `office_module_access`.
- Conferir no navegador a página bloqueada, o caso sem as abas e os menus, em desktop e celular.
- Os menus continuam mostrando os módulos extras fechados, que abrem a página de contratação. Falta decidir se eles ganham uma etiqueta própria ("Extra" ou um cadeado).
- Trabalhos de fundo dos módulos fechados, como o monitoramento de Processos e as cobranças do Asaas em Honorários, continuam rodando. Os dados ficam prontos para quando o módulo voltar.

**Decisões.**
- O bloqueio fica nos pontos comuns (`apiWorkspace`, `runCapability`, `officePage`), e não espalhado por rota. Uma rota nova de um módulo extra herda o bloqueio pelo prefixo.
- Os dados de um módulo fechado não são apagados nem escondidos de exportações. Só a operação é recusada.
- As capacidades de Pesquisa não entram no bloqueio. Pesquisa não foi lançada, e o agente usa partes dela (busca na web, marcas) nos fluxos base. Isso volta a ser decidido quando ela for lançada.
- Administradores da plataforma não são isentos. Para testar, liberam o módulo para o próprio escritório.

## 2. Compra de um mês de módulo em Plano

**Situação anterior.** Plano vendia, pela AbacatePay, um mês avulso do plano (`ONE_TIME`, soma um mês a `paid_until`), a assinatura mensal (`SUBSCRIPTION`) e uso extra (`CREDITS`, sobe o limite da janela de uso). Não havia produto por módulo.

**Feito.**
- Migração `0117_module_checkout.sql`: tipo `MODULE` em `billing_checkout` e em `billing_checkout_reservation`, com a coluna `module`. A constraint exige `module` só nesse tipo.
- `startModuleCheckout` em `office-billing.ts` reaproveita o fluxo existente (reserva antes do provedor, recuperação por `externalId`, reuso de checkout pendente por 30 minutos). O produto é `lume-modulo-<módulo>-<preço>`, então um preço novo vira um produto novo. A compra é recusada sem o plano em dia e para módulos base ou não lançados.
- O reuso de um checkout pendente também compara o módulo: dois módulos com o mesmo preço não dividem o mesmo link.
- Pago (webhook ou volta da AbacatePay), o checkout abre uma linha `purchase` em `office_module_access`. Um mês comprado antes do fim começa quando os meses já comprados terminam. O período fica nessa tabela, nunca em `period_start`/`period_end` do checkout, que marcam as janelas de uso do plano.
- Reembolsado, o mês é encerrado na hora, e os meses comprados depois dele são antecipados para ocupar o lugar, como faz o reembolso de um mês do plano.
- Rota `POST /api/billing/module` e seção **Módulos extras** em Plano: situação de cada módulo (ativo até, cortesia até, pago aguardando o plano, não contratado), preço mensal e "Contratar mês" ou "Adicionar mês". Os pagamentos mostram "Módulo X". Anúncios só aparece para quem tem a flag.
- Manual (`docs/manual-lume.md`, publicado em `public/manual-lume.md` e na ajuda do agente) explica os módulos extras.
- Teste em `tests/billing.test.ts`: exige o plano, recusa módulo base e não lançado, cria o produto pelo preço atual, reusa o pendente só do mesmo módulo, abre o módulo uma vez, não mexe no plano nem na janela de uso, empilha meses, reembolso antecipa o mês seguinte, e o plano vencido fecha o módulo pago.

**Pendente.** Rodar os testes. Conferir no navegador a seção em desktop e celular, a volta da AbacatePay sandbox com um módulo pago e a página do módulo antes e depois.

**Decisões.**
- Sem assinatura recorrente de módulo, como pedido: cada pagamento é um mês.
- Não vende módulo com o plano vencido, porque o mês não funcionaria. Um mês comprado com o plano em dia continua contando os dias se o plano vencer no meio; a página avisa que o módulo espera o plano.
- Um mês vale um mês do calendário a partir do início, como o plano.

## 3. Administração: preços e cortesias

**Situação anterior.** A administração gerava links de um mês ou da assinatura do plano, reembolsava, cancelava a renovação e concedia uso extra (`grantUsageByAdmin`). Não havia preço de módulo nem liberação manual.

**Feito.**
- Administração → Financeiro ganha **Preços dos módulos extras**: um campo por módulo, salvo por `PUT /api/platform/modules` (`setModulePrice`). O preço vai de R$ 1,00 a R$ 100.000,00, e cada mudança fica registrada em `platform_audit_log` (`module.price_changed`, de e para). Checkouts já abertos mantêm o preço.
- Administração → Clientes → escritório ganha **Módulos extras**: situação de cada módulo e o formulário para liberar um módulo até uma data, com motivo (`grantModule`, `module.granted`). Um `requestId` por envio faz a liberação valer uma vez só, mesmo repetida. O histórico lista compras e cortesias, quem deu e o período, com "Encerrar" para cortesias ativas (`revokeModuleGrant`, `module.revoked`). Rota: `POST /api/platform/offices/[officeId]/modules`.
- Pagamentos da administração mostram "Um mês de X" para compras de módulo. O reembolso pelo painel avisa que o mês é encerrado na hora e que os meses seguintes são antecipados.

**Pendente.** Rodar os testes. Conferir no navegador os dois blocos novos em desktop e celular, com teclado, e o estado vazio do histórico.

**Decisões.**
- Uma cortesia vai até o fim do dia escolhido no horário de Brasília, e no máximo um ano à frente.
- Um mês comprado só termina antes do prazo por reembolso, para que pagamento e acesso não se desencontrem. "Encerrar" vale só para cortesias.
