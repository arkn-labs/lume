# Execução do Lume, plano do turno e editor no celular

Ajustes pedidos em 2026-10-29 a partir de um teste no iPhone. O usuário pediu para gerar a petição inicial do caso BERNADETE, e a execução falhou com "Load failed".

## Frente 1: plano do turno (ordem e spinner)

### Situação anterior
- Cada passo real marcava o primeiro passo previsto do mesmo módulo, e os passos que nenhum previsto cobria iam para o fim da lista. Exemplos: "Listou documentos do Cofre" e "Consultou as preferências do Lume". Na tela, os itens de baixo concluíam enquanto os de cima continuavam pendentes, e a lista parecia andar de baixo para cima.
- `vault` e `knowledge` aparecem ambos como "Cofre" (e `runs` e `artifacts` ambos como "Documentos"), mas não casavam entre si. Uma busca no Cofre não marcava o passo "Ler os documentos… no Cofre" quando ele tinha sido declarado como `vault`.
- A linha de status ("Pensando…", "Consultando o Cofre…") virava um passo com spinner dentro do card do plano.
- Quando o stream caía, o passo que estava rodando ficava girando para sempre.

### Feito
- Um passo imprevisto entra onde aconteceu: depois do último passo previsto alcançado até aquele momento. A lista lê de cima para baixo.
- Módulos com o mesmo nome na tela contam como o mesmo módulo para o plano.
- Com plano declarado, a linha de status fica fora do card, abaixo dele, e só aparece enquanto nenhum passo do card está rodando.
- Quando o turno acaba, um passo ainda marcado como rodando passa a ler como interrompido.
- Testes atualizados em `apps/web/tests/lume-plan.test.ts`.

## Frente 2: queda do stream no celular

### Situação anterior
- A trace `e6599ce8-43aa-4c6f-a483-f87732b1c0ac` (`agent_trace`, produção) terminou em `timeout` aos 236 s. O servidor tratou o caso e gravou "A resposta demorou demais…". O celular, porém, já tinha perdido a conexão do stream (o Safari mostra a queda de rede como "Load failed"). O cliente exibia o erro cru e não voltava ao turno, que continua no Durable Object.

### Feito
- Uma queda de conexão (`TypeError` de rede) não vira mais erro na tela. O chat se reconecta ao turno pelo `/api/chat/[id]/stream`, que reenvia o turno do começo sobre a resposta parcial, porque o `messageId` é o mesmo. Com a página em segundo plano ou sem rede, a reconexão espera a página voltar e a rede estar ativa.
- Se o turno já terminou (204), a conversa salva é recarregada. Ela traz a resposta ou o erro real do servidor.
- Depois de 4 quedas seguidas, aparece uma mensagem em pt-BR no lugar de "Load failed".

## Frente 3: redação fora do turno

### Situação anterior
- O turno tem 240 s (lease de 300 s menos uma margem de 60 s). Na trace acima, a leitura das fontes levou cerca de 180 s. As ferramentas estavam lentas: `vault_list_documents` e `agent_settings_get` levaram 13 s, e cada `knowledge_search` levou de 18 a 36 s. Depois, o modelo do chat passou 62 s escrevendo um briefing de 7,3 mil tokens para `k5_artifacts_draft`, e a ferramenta ainda redigia a peça inteira com o modelo de redação dentro do mesmo turno. O turno estourou e nenhum documento foi criado.

### Decisões
- A redação roda em segundo plano. A ferramenta cria o documento como "Redigindo…" e retorna na hora, e o documento se preenche quando o job termina.

### Pendente
- Implementação (subagente) e a ligação no editor.

## Frente 4: editor no celular

### Situação anterior
- No celular, as abas Ver e Editar ficavam em branco, e o cabeçalho e a linha informativa saíam pela direita da tela. Algo deixa o layout mais largo que a viewport.

### Feito
- Causa: no shell do escritório, a linha que contém o painel e o canvas (`office-shell.tsx`) é um item flex sem `min-w-0`. Por isso ela crescia até a largura mínima do cabeçalho do documento (552px numa tela de 390px). O texto e a página, centralizados nessa largura, ficavam fora da área visível.
- Correção: `min-w-0` nessa linha. Verificado com verify-lume no WebKit (iPhone 13, 390px): Ver mostra a página em escala, Editar mostra o texto, `scrollWidth` é 390 e a barra de formatação rola dentro dela. O desktop (1440px) não mudou.

## Fora do escopo, para acompanhar
- Em produção, `knowledge_search` voltou degradado: "Nenhuma conexão de IA compatível com embeddings está ativa na plataforma".
- As ferramentas de leitura estão lentas: 13 s para listar documentos ou ler preferências.
