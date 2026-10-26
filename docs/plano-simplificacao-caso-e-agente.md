# Simplificação do caso, das integrações e do agente

Melhorias de qualidade de vida pedidas em 25/10/2026: menos telas e textos que não ajudam, um caso
que abre num resumo útil e uma escolha simples de quanto o Lume pode agir sozinho. Inclui dois
defeitos relatados no mesmo pedido: "Pedir ao Lume" com trecho selecionado e o microfone com modelo
da Anthropic.

Branch `feat/simplificacao-caso-e-agente`, um commit por grupo de frentes.

## Frente 1 — Caso sem "Pedir ao Lume", Anexos e Atividade

**Situação anterior.** O cabeçalho do caso tinha "Pedir ao Lume", que só focava o campo do painel,
que já lê o caso aberto. "Mais" tinha Anexos, um assistente de separação de PDF para o PJe. Atividade
era uma aba própria, com versões, acessos, arquivos e tarefas.

**Feito.**
- O botão "Pedir ao Lume" saiu do cabeçalho.
- A aba Anexos saiu, e o componente `vault-annexes.tsx` foi removido. A separação de anexos continua
  pelo chat: as ferramentas `k5_vault_plan_annexes` e `k5_vault_generate_annexes` e as rotas HTTP
  delas ficaram.
- A aba Atividade saiu, junto com a rota `/api/cases/[caseId]/activity`, que só ela usava. O histórico
  continua disponível para o agente (`k5_collaboration_case_activity`).
- `?section=activity` e `?section=annexes` caem na Visão geral.

**Pendente.** Nada.

## Frente 2 — Artefatos como lista ou cartões

**Situação anterior.** A aba tinha título, subtítulo, a lista e, abaixo, "Do Cofre no próximo
pedido", com seletor de caso, busca e referências.

**Feito.**
- A aba virou só a lista dos documentos do Lume no caso, com alternância entre cartões e lista
  (`ViewToggle`).
- "Salvar no Cofre" foi para o menu "•••" de cada documento ainda privado.
- `caseArtifacts` passou a devolver `updatedAt`, usado em "atualizado há…".
- A seleção de contexto continua em "Artefatos desta conversa", no painel.

**Pendente.** Nada.

## Frente 3 — Páginas viram Notas

**Situação anterior.**
- A aba se chamava Páginas.
- "Nova página" abria um formulário com o nome e "Criar página".
- No documento, a seta de volta dizia "Voltar à conversa" mesmo numa página do caso.

**Feito.**
- A aba se chama **Notas**.
- **Adicionar** cria a nota "Nota sem título" e a abre com o título selecionado. O título é editado na
  própria nota (o campo do cabeçalho já existia).
- A seta de volta diz "Voltar ao caso".
- Os textos de interface, do plano, das menções e das ferramentas do agente dizem "nota". Os nomes
  técnicos (`k5_case_pages_*`, `case_page`) ficaram.

**Pendente.** Nada.

## Frente 4 — Visão geral do caso

**Situação anterior.** "Tudo" listava as páginas e os arquivos do nível atual, como uma pasta.

**Feito.**
- **Visão geral** (`case-overview.tsx`) mostra quatro indicadores: Tarefas abertas, Notas, Arquivos e
  A receber (este só com Honorários aberto e caso próprio).
- Abaixo vêm "Próximas tarefas" (por prazo, com o ponto da marca quando vence hoje ou atrasou) e
  "Recentes" (notas e arquivos).
- Lê as mesmas chaves de cache das seções.
- Dentro de uma pasta só existem Notas e Arquivos, e a pasta abre em Arquivos.
- "Nova pasta" e "Enviar arquivos" ficam em Arquivos.

**Pendente.** Processos vinculados poderiam entrar na Visão geral; ficaram em "Mais" por enquanto.

## Frente 5 — Integrações sem WhatsApp Business e Asaas

**Situação anterior.** Integrações mostrava o Google, o WhatsApp Business (com uma conexão pendente,
mesmo com o WhatsApp desativado no escritório) e o Asaas.

**Feito.**
- O painel do Asaas saiu da página.
- O do WhatsApp só aparece para escritórios do piloto (`status.enabled`).
- Em Honorários, a seção "Cobrança pelo Asaas" some quando não há conta conectada, em vez de apontar
  para Integrações.

**Pendente.** Decidir se o WhatsApp e o Asaas saem do produto de vez: código, rotas, ferramentas e
tabelas.

**Decisões.**
- O módulo de WhatsApp e as cobranças de quem já conectou o Asaas continuam funcionando; só a
  configuração saiu de vista.
- Remover tudo exigiria migrar dados e encerrar o piloto.

## Frente 6 — Modo de permissão no lugar de "Regras do escritório"

**Situação anterior.**
- Integrações › Regras do escritório definia, por ação do Google, Bloqueada, Exige confirmação ou
  Automática, com limites diários.
- O agente já ignorava "Exige confirmação" desde que ganhou autonomia e executava quase tudo direto.
- As confirmações sobravam para WebMCP e propostas antigas.

**Feito.**
- **Seletor.** "Modo de permissão" fica ao lado do microfone (`permission-mode.tsx`): **Completo**, o
  padrão e o comportamento de antes, ou **Manual**. A escolha fica no navegador e vai em cada mensagem
  (`permissionMode` no corpo do chat).
- **Manual, ações em geral.** Toda escrita do agente cria uma proposta e espera Confirmar no chat. O
  portão é único, em `runAuditedCapability` (`manualGate` / `requireManualApproval`). Confirmar roda a
  proposta e a consome; o mesmo id não roda de novo.
- **Manual, Google.** As escritas do Google passam pela proposta do próprio Google, que mostra a
  revisão antes de liberar o Confirmar.
- **Manual, notas.** As notas do caso usam a proposta revisável que o WebMCP já usava.
- **Manual, leituras.** Leituras e marcações de lido rodam direto.
- **Prompt.** As instruções do turno dizem o modo ao modelo.
- **Integrações.** A aba "Regras do escritório" saiu.
- **Migração.** `0118_google_policy_defaults.sql` apaga as regras salvas, e todo escritório volta ao
  padrão do código: todos os recursos ligados, e envios feitos pela própria pessoa na interface ainda
  pedem confirmação. O histórico (`google_policy_version`) fica.
- **Testes.** `tests/permission-mode.test.ts`.

**Pendente.**
- Remover do servidor a política do Google, que ficou sem tela: `k5_google_get_policy` /
  `k5_google_save_policy` e `readPolicy` com regras por escritório.
- A política de privacidade (`politica-privacidade/page.tsx`) ainda cita "Regras do escritório". É
  documento legal versionado, então não foi alterada sem decisão.

**Decisões.**
- **Leituras não pedem confirmação no Manual.** Depois de Confirmar, o modelo não é retomado. Uma
  leitura parada travaria qualquer pedido de mais de um passo.
- **O padrão é Completo**, para não mudar o comportamento de quem já usa.
- **O modo fica no navegador, não no servidor**, sem migração para preferências. Uma tarefa delegada
  ao Lume roda em Completo.

## Frente 7 — "Pedir ao Lume" com trecho selecionado

**Situação anterior.**
- No documento criado do modelo "Contestação cível", selecionar texto e pedir ao Lume dava "Salve o
  documento e selecione o trecho novamente antes de pedir ao Lume." e a resposta falhava.
- O editor envia o trecho em texto puro, mas o servidor comparava com `includes` contra o Markdown
  salvo, com `#`, `##`, linhas em branco e colchetes escapados (`\[`). Quase nenhuma seleção real
  batia.
- O aviso no editor dizia que "a alteração aparece aqui" mesmo para um pedido de revisão.

**Feito.**
- `selection-match.ts` converte o Markdown no texto que o editor mostra e normaliza os dois lados
  antes de checar se o trecho está contido no documento. A checagem continua exata.
- Um trecho que não está na versão salva deixa de derrubar o pedido: a seleção é descartada e o Lume
  trabalha com o documento inteiro.
- Textos: "O que pedir sobre este trecho?" e "A resposta segue no painel, e o que ele mudar aparece
  aqui."
- Testes: `tests/selection-match.test.ts`.

**Pendente.** Nada.

## Frente 8 — Microfone com modelo da Anthropic

**Situação anterior.** O relato é que o microfone fica bloqueado com o modelo da Anthropic.

**Diagnóstico.**
- O botão depende só da tarefa de transcrição (`transcription.voice_note`).
- O chat nunca recebe áudio: o áudio é transcrito antes de ir ao modelo.
- Quando o modelo do Agente não ouve áudio, a transcrição usa uma conexão OpenAI
  (`gpt-4o-mini-transcribe`) ou um Gemini. Esse comportamento existe desde `a34b71e`.
- Em produção há duas conexões OpenAI ativas e nenhuma atribuição de transcrição, então a tarefa
  deveria resolver como pronta.

**Pendente.** Reproduzir o bloqueio. Duas perguntas em aberto:
- Onde ele acontece: no ambiente local, onde pode não haver conexão OpenAI, ou em lume.software?
- O botão aparece desativado, com a dica "O Lume não aceita áudio nesta configuração.", ou é o
  navegador que nega o microfone?
