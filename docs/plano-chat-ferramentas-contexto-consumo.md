# Plano: troca de ferramentas, contexto das consultas, Sentry e consumo no chat

Aberto em 12 de outubro de 2026, a partir de uma falha em produção (lume.software). A pessoa pediu
para revisar a minuta mais recente com fontes da web e apagar a antiga. O turno selecionou as
ferramentas e falhou ("Não foi possível concluir a resposta. Tente novamente."). O "tente novamente"
selecionou as ferramentas, listou 6 documentos e falhou da mesma forma. O compositor mostrava
"conversa 0 · saldo 850", e o Sentry não registrou nenhum dos dois erros.

Cada frente tem um commit próprio no mesmo pull request. A ordem de entrega seguiu o diagnóstico:
primeiro o Sentry, que dá visibilidade, depois o bloqueio, o escopo, o consumo e o reaproveitamento.

## Frente 4 — Sentry nas execuções em segundo plano

### Situação anterior

`LumeChatRun.start()` instala a execução e retorna; o turno continua numa promessa solta
(`src/workers/chat-runs.ts`). Nos logs do Cloudflare, a chamada `start` de 12/10 às 21:42 UTC durou
140 ms, e nenhuma linha `operational_error` apareceu em 4 dias. O `@sentry/cloudflare` 10.75 chama
`flushAndDispose` quando o método do Durable Object termina. O `dispose()` do cliente faz
`this._transport = undefined`, e daí em diante `sendEnvelope` descarta tudo sem aviso: erros e spans
do turno, inclusive o span raiz que `agent_trace.sentry_trace_id` aponta. `LumeTrademarkRun` tinha o
mesmo formato.

O erro também chegava pobre: `errorClass` reduzia a falha a `http_400`, e o evento `chat.stream` não
levava provedor, modelo nem etapa.

### Feito

- `src/workers/observe-run.ts`: `observeBackgroundRun` dá à execução um cliente Sentry próprio
  (`wrapRequestHandler`, API pública), esvaziado quando o trabalho termina. Se o Sentry falhar antes
  de começar, o trabalho roda sem ele. Usado pelo chat e pela pesquisa de marcas.
- `errorClass` acrescenta o tipo do erro do provedor, de uma lista fechada, e `thinking_signature`
  quando a API recusa um bloco de raciocínio reenviado. Exemplo:
  `http_400:invalid_request_error:thinking_signature`. Texto do provedor nunca vira tag.
- O evento `chat.stream` leva `provider`, `model`, `stage`, `step` e `error_class`, dentro do span do
  turno. Por isso tem o mesmo trace de `agent_trace.sentry_trace_id`. A impressão digital ganhou a
  etapa, e esses eventos abrem um issue novo em vez de cair num antigo.
- `agent_trace.error` guarda o nome e a classificação, por exemplo
  `AI_APICallError (http_400:invalid_request_error:thinking_signature)`. Administração → Execuções
  mostra a causa sem abrir o Sentry.
- Teste: `tests/observability.test.ts` (classificação com nomes conhecidos apenas).

### Pendente

- Confirmar em produção, depois do deploy, que uma falha controlada aparece em Administração →
  Execuções e no Sentry com o mesmo trace. Não há credencial do Sentry nesta máquina.

### Decisões

- Não usar alarme do Durable Object para a execução. Ele teria cliente próprio, mas perderia o turno
  se a instância fosse despejada entre `start` e o alarme. O cliente por execução resolve o mesmo
  problema sem mudar o ciclo de vida.

## Frente 1 — Troca de ferramentas no Anthropic

### Situação anterior

O chat mostra as ferramentas por módulo: a cada passo, `prepareStep` devolve `activeTools`, e
`k5_tools_select_modules` muda essa lista no meio do turno. Fable 5.1, Opus 5.5, Sonnet 5.5 e
Haiku 5.5 só aceitam um bloco de raciocínio reenviado enquanto `system`, `tools` e as mensagens
anteriores não mudam. Assim, o passo seguinte a uma seleção falhava com 400
``Invalid `signature` in `thinking` block``. Repetir a mesma requisição não resolve. O histórico
entre turnos é texto (`lastMessages: false`), então o problema acontece só entre passos de um turno.

### Feito

- `src/lib/agent-tools/tool-changes.ts`: nos modelos Claude que aceitam trocas de ferramenta no meio
  da conversa (`anthropicToolChanges`), o turno declara todas as ferramentas em todos os passos. As
  que não são pontos de entrada vão com `deferLoading`. Depois de cada seleção bem-sucedida, um
  processador `processLLMRequest` insere uma mensagem de sistema com `tool_addition` e
  `tool_removal`, logo antes do próximo turno do assistente. A posição é derivada só do prompt, então
  cada passo reconstrói as mesmas mensagens no mesmo lugar: a conversa continua só acrescentando, os
  blocos assinados continuam válidos e o cache do prompt continua acertando. O SDK
  `@ai-sdk/anthropic` 4.0.22 envia `mid-conversation-tool-changes-2026-07-01` sozinho.
- Os demais provedores e modelos seguem com `activeTools`, como antes.
- Teste: `tests/anthropic-tool-changes.test.ts` roda o agente Mastra com o provedor Anthropic real
  contra um `fetch` simulado, em três passos com raciocínio assinado. Confere que `tools` não muda,
  que os adiados vão com `defer_loading`, que a mudança vem depois do `tool_result`, que a terceira
  requisição começa exatamente pela segunda e que `sig-1` e `sig-2` são reenviados. Sem o
  processador, o teste falha.

### Pendente

- Reproduzir em produção depois do deploy: Documentos, Cofre e Conhecimento, busca na web e revisão
  sem erro de assinatura.

### Decisões

- `prefix_mismatch_behavior: "drop_block"` não foi usado. Ele evita o erro descartando o raciocínio
  de quase todos os passos depois de uma seleção, e o SDK instalado não o envia.
- Uma tentativa interrompida não duplica alterações por mecanismos que já existem:
  `k5_artifacts_edit` e `k5_artifacts_update` exigem a versão lida e recusam a gravação se o
  documento mudou, e exclusões pedem confirmação.

## Frente 2 — Consultas restritas ao contexto

### Situação anterior

`k5_artifacts_list` devolvia os documentos da conversa e os mais recentes da pessoa, sem caso nem
seleção ("Consultou os documentos · 6 documento(s)"). `k5_vault_list_documents` só forçava o caso em
`caseScope`, que o chat não define. O modelo escolheu "a mais recente" comparando datas de documentos
sem relação ("Só olhei a data de atualização de cada documento").

### Feito

- `WorkspaceContext.listingScope` guarda o contexto do turno, como `authorizeMessageScope` o
  autorizou: o caso, os documentos do Cofre selecionados e o documento do Lume aberto. Vale só no
  chat; o adaptador HTTP lista como antes.
- `k5_artifacts_list`, com contexto: o documento aberto, os desta conversa, os ligados ao caso (pela
  política de conteúdo ou por uma cópia no Cofre, com `caseArtifacts`) e os derivados das fontes
  selecionadas. Nunca pelo título. Cada item diz por que entrou (`relation`), e `outsideContext`
  conta os demais. `everywhere: true` inclui os recentes da pessoa.
- `k5_vault_list_documents`, com contexto: só os documentos selecionados, ou só os do caso. Um
  `caseId` diferente não sai do contexto sem `everywhere`. A pasta continua livre dentro do caso.
- O plano do Lume separa "Listou documentos do Lume/Cofre" de "Leu o documento" e conta documentos
  distintos, com o alcance: "2 documento(s) no contexto · 4 fora dele", "2 documento(s) do caso".
- Instrução do agente: procurar fora do contexto só quando a pessoa pedir, e dizer que procurou.
  Não deduzir que dois documentos são versões um do outro por título ou data; havendo mais de um
  candidato para editar ou excluir, perguntar.
- Teste: `tests/listing-scope.test.ts`. Com duas minutas do caso e quatro fora dele, a listagem
  devolve as duas, e o mesmo vale para o Cofre, a seleção e o documento aberto.

### Decisões

- A seleção de documentos prevalece sobre o caso na listagem do Cofre, por ser o pedido mais
  estreito. Para ver o caso inteiro com documentos selecionados, o modelo usa `everywhere` com o
  `caseId`.
- Os documentos criados na conversa contam como contexto, mesmo sem vínculo com o caso.

## Frente 5 — Consumo e saldo durante a execução

### Situação anterior

O compositor consulta `/api/conversation-credits` a cada 5 s e mostra os créditos descontados na
conversa e o saldo. Só turnos concluídos são cobrados (`recordUsage`), uma vez, no fim. Um turno que
falha mostra 0, embora os passos concluídos tenham custo calculado, e uma conta isenta nunca vê o uso.

### Feito

- Uso calculado, créditos descontados e saldo separados. `conversationCredits` devolve `used` (o
  descontado), `calculated` (OCR descontado mais o custo registrado em `ai_usage`, cobrado ou não) e
  `exempt`. A migração `0097_ai_usage_conversation.sql` indexa a consulta, feita a cada 5 s.
- Durante o turno, `usageMeter` precifica cada etapa concluída como a cobrança final, e o chat envia
  uma parte transitória `data-usage` (`TurnUsage`) no início e no fim de cada etapa. O run guarda as
  partes, então recarregar a página ou reconectar recupera o valor acumulado. Depois de
  `recordUsage`, uma parte `settled` avisa que os totais já incluem o turno, para não contá-lo duas
  vezes enquanto as citações são conferidas.
- O compositor mostra "conversa 1,2 +0,3" enquanto a resposta trabalha ("+0,3…" com uma etapa em
  cálculo) e "saldo ≈849,7", e explica no `title` que o desconto acontece ao concluir. Conta isenta:
  "uso X" e "isento · saldo Y". Turnos que falharam: o `title` informa o uso calculado não cobrado.
- A cobrança continua uma só, idempotente, no fim do turno; falhas e contas isentas seguem sem
  desconto.
- Teste: `tests/credits.test.ts`. Um turno que falhou mostra o custo calculado sem desconto, o
  medidor ao vivo precifica igual à cobrança, e uma conta isenta vê o uso sem perder saldo.

### Decisões

- O saldo não cai a cada etapa. Descontar por etapa cobraria turnos que depois falham e exigiria
  estornos, contra a regra de não cobrar falhas. O saldo exibido durante o turno é uma estimativa
  (≈).
- A persistência por etapa é o próprio log de partes do run, que a reconexão relê; não há escrita
  no banco a cada etapa.

## Frente 3 — Resultados reaproveitados entre mensagens

### Situação anterior

O histórico de um turno anterior chega ao modelo como `[ferramenta] Consultou os documentos`, sem os
identificadores. Por isso o "tente novamente" teve de listar tudo de novo.

### Feito

- `src/lib/chat-references.ts`: cada etapa concluída guarda, na própria parte `data-tool` da
  resposta, as referências que a ferramenta devolveu (documentos do Lume, do Cofre, páginas e
  casos): id, título e versão, nunca o conteúdo. São até 12 por etapa, sem repetição, e etapas de
  turnos que falharam também guardam.
- `chatPromptMessages` reapresenta essas referências ao modelo como dados, com a ressalva de que a
  versão é a da consulta, só enquanto o contexto do turno for o mesmo (`referenceScope`: caso,
  seleção e documento aberto). Em outro contexto, o histórico mostra só o resumo da etapa.
- Perda de permissão: a resposta inteira sai do histórico quando a política de conteúdo dela deixa
  de passar (verificação que já existia), e as referências saem junto. Exclusão ou alteração: o
  modelo lê a versão atual antes de editar, e a edição com versão antiga é recusada. Nada de
  conteúdo antigo é reaproveitado.
- Instrução do agente: usar os identificadores do histórico para chegar ao recurso sem listar de
  novo, e ler a versão atual antes de editar ou excluir.
- Teste: `tests/chat-references.test.ts`. O "tente novamente" recebe o id e a versão que o turno
  que falhou listou; em outro caso, ou sem contexto, recebe só o resumo.

### Decisões

- O plano original previa guardar as consultas no servidor com filtros e resultados e reinseri-las
  no contexto. Guardar só as referências na mensagem resolve o critério de aceite sem um segundo
  cache para invalidar: o conteúdo é sempre lido de novo, e a permissão segue a da mensagem.
