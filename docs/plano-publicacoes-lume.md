# Plano: publicações do DJEN no Lume

Aberto em 26/10/2026. Pedimos ao Lume "um overview das últimas publicações da OAB" e ele não conseguiu resumir nenhuma. Na resposta, ainda citou a OAB de outro advogado. A tela de Processos também ficou difícil de ler. O plano tem quatro frentes, com um commit para cada uma, todas no mesmo PR.

## Frente 1: o Lume lê as publicações do DJEN

### Situação anterior

- A migration `0104_judicial_oab.sql` cadastrou a fonte `djen-public-oab-v1` com `permission_ai = 'nao_esclarecido'`, com a nota "No documents, redistribution or AI permission inferred".
- Com isso, `k5_judicial_list_publications` não devolvia nada ao agente (filtro `aiOnly`), e `k5_judicial_get_publication` recusava com FORBIDDEN.
- Para montar a resposta, o Lume só tinha os alertas, cujo texto é apenas "Publicação no DJEN para OAB 32303/PE.". Por isso respondeu com uma tabela sem conteúdo e pediu que a pessoa copiasse e colasse cada publicação.
- A descrição da tool falava só em "publicações coletadas para os casos do escritório", sem mencionar as do acompanhamento por OAB, que não têm caso vinculado.

### Feito

- `0119_djen_ai_permission.sql` muda a permissão de IA da fonte `djen-public-oab-v1` para `permitido` e registra o motivo em `permission_evidence`. Instalações do operador não mudam.
- As descrições de `k5_judicial_list_publications` e `k5_judicial_list_alerts` agora dizem que a lista inclui o acompanhamento por OAB, que o trecho é só o começo do texto e que o `subjectId` de um alerta de publicação é o id que se abre com `k5_judicial_get_publication`.
- `tests/judicial-oab.test.ts` cobre três casos: o agente lista e abre a publicação do próprio escritório; o agente de outro escritório não a vê; revogar a permissão volta a bloquear.
- O manual (`docs/manual-lume.md`) explica o acompanhamento por OAB e o resumo, e a ajuda (`content.json`) foi gerada de novo a partir dele.

### Pendente

- Depois do deploy, publicar o índice da ajuda com `pnpm --filter @k5/web help:publish`.

### Decisões

- Em 26/10/2026, o dono da plataforma autorizou enviar ao modelo o texto das publicações. Elas são atos oficiais públicos (Resolução CNJ 455/2022), e o escritório já as guarda. As permissões de documentos e de redistribuição continuam como `nao_esclarecido`.
- Não foi criada uma tool nova. `listPublications` já devolvia as publicações por OAB, porque filtra por `office_id` e não por vínculo; o bloqueio era só a permissão.

## Frente 2: a memória não guarda dados de terceiros

### Situação anterior

A OAB do outro advogado veio da memória do Lume da própria pessoa. Não houve acesso a outro escritório. A memória tinha três anotações indevidas:

- "Advogados do escritório identificados na petição: …", com nomes e OABs tirados de uma petição de um caso **compartilhado por outro escritório**, no qual a pessoa é participante. O acesso ao caso era legítimo, mas a anotação continua na memória mesmo que o dono revogue a participação.
- "A fonte NÃO autoriza enviar o texto da publicação à IA", uma limitação de momento gravada como se fosse permanente.
- Um registro datado do pedido e do resultado da conversa.

Partindo dessas anotações, o Lume concluiu que o advogado citado na petição era do escritório e escreveu que a OAB dele "pode não estar sendo acompanhada".

Verificação em produção (somente leitura, 26/10/2026): a única OAB acompanhada na plataforma é a do próprio escritório. Os trechos com a outra OAB estão em documentos do escritório que compartilhou o caso. O escritório do advogado citado tem conta própria e não foi acessado. No código, memória, Honcho, alertas e publicações filtram por `office_id` e usuário.

### Feito

- `memoryInstructions` (`src/lib/agent-memory.ts`) define o que fica fora da memória, salvo pedido expresso da pessoa: dados de casos, documentos e terceiros (com a ressalva de que um nome citado num documento não faz da pessoa alguém do escritório), limitações de ferramentas e fontes, e o registro do que foi pedido numa conversa. Também diz que, quando a memória contradiz uma ferramenta, vale a ferramenta.

### Pendente

- Limpar as três anotações da memória atual na página Memória. As instruções novas não reescrevem o que já foi gravado.

### Decisões

- A regra fica nas instruções, sem filtro no servidor. Um filtro precisaria reconhecer dados de terceiros em texto livre e erraria nos dois sentidos.

## Frente 3: tela de Processos mais clara

### Situação anterior

- Cada comunicação aparece sozinha, com o número CNJ sem máscara e o botão "Ler publicação". Dois itens do mesmo processo parecem duplicados, mas são comunicações diferentes (por exemplo, uma intimação e um aviso de distribuição).
- O conector (`connectors/djen.ts`) guarda corpo, número e datas, e descarta tribunal, órgão ou vara, tipo de comunicação e classe.

- O formulário de busca ocupava o topo, e as publicações só apareciam depois de clicar na OAB. A tela tinha título, subtítulo e parágrafo de aviso, mais três linhas de estado por OAB e por consulta.

### Feito

- Migration `0120_judicial_publication_details.sql`: `judicial_publication` ganha `court_acronym`, `organ_name`, `class_name`, `communication_kind` e `document_kind`. O backfill tira esses campos do JSON bruto guardado em cada snapshot e pula payloads que não são objeto JSON com `items`. Uma consulta de leitura em produção (26/10/2026) casou as 55 publicações existentes com seus snapshots.
- O conector do DJEN (`djen-2026-10-detalhes`) guarda esses campos na coleta. O fingerprint usa o id da fonte, então nada é duplicado.
- `k5_judicial_list_publications` passa a devolver os campos novos e aceita `from` e `to` (dia de disponibilização). O Lume pode pedir "as de hoje" direto.
- O alerta de publicação por OAB diz o que saiu, onde e em qual processo ("Notificação no TRT19 (Vara do Trabalho de São Luís do Quitunde), processo 0000614-70.2026.5.19.0056. Publicação no DJEN para OAB 32303/PE.").
- `lib/judicial/publication-display.ts` ajusta o texto que a fonte manda: classe em caixa alta vira frase ("Ação trabalhista - rito ordinário"), "Despacho_Intimação_Intimação (Outros)" vira "Despacho" e o número sai formatado. Também agrupa por processo.
- Tela de Processos (`publications/panel.tsx`):
  - Abre direto nas publicações da primeira OAB, agrupadas por dia e por processo, com o ato de cada uma; o texto abre no próprio item.
  - A busca avulsa e a ativação foram para o diálogo "Consultar OAB".
  - O acompanhamento virou uma lista de fatos no fim da página, e o estado da coleta só aparece quando há problema.
- DESIGN.md descreve a tela.

### Decisões

- Os links do DJEN para o sistema do tribunal ficam fora da tela, pela cautela registrada em `lib/judicial/contracts.ts` (Resolução CNJ 455/2022: acessar o conteúdo pode aperfeiçoar a intimação).
- Não há estado de "lida" por publicação. O ponto `brand` marca as de hoje.

## Frente 4: resumo do dia no Início

### Situação anterior

O Início só mostrava, em "Para hoje", alertas de publicação ligados a um caso do Cofre (`publicationItem` descartava os outros). As publicações do acompanhamento por OAB, que não têm caso, nunca apareciam.

### Feito

- Seção "Publicações de hoje" (`inicio/today-publications.tsx`), depois de "Para hoje": uma linha por processo com o caso ou a classe, os atos, o tribunal e a vara, e a contagem quando há mais de uma publicação. Depois de seis linhas, mostra "Mais N em Processos". A linha abre o caso ou Processos já no processo (`?processo=`).
- A seção usa `k5_judicial_list_publications` com `from` e `to` iguais a hoje. Sem o módulo Processos, ela não aparece.
- As publicações saíram de "Para hoje" para não aparecerem duas vezes.
- DESIGN.md e o manual atualizados; testes em `tests/inicio-today.test.ts` e `tests/publication-display.test.ts`.

### Decisões

- "Hoje" é o dia de disponibilização no DJEN, não o dia da coleta nem o estado de lido do alerta. Uma publicação de ontem não lida não aparece no Início; ela continua em Processos.
- Sem resumo por IA no Início: o resumo é pedido ao Lume no chat, que agora lê o texto (frente 1).
