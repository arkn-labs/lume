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

### Pendente

- Agrupar por processo; mostrar tribunal, vara e tipo de ato; destacar o que é de hoje e o que não foi lido.
- Guardar os campos que hoje se perdem e avaliar se os snapshots brutos permitem reprocessar o que já foi coletado.

## Frente 4: resumo do dia no Início

### Pendente

- Um bloco "Publicações de hoje", com uma linha por processo e link para Processos.
