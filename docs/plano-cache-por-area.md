# Cache do navegador: invalidação por área e escritas otimistas

Pedido em 2026-10-29, depois de avaliar o TanStack DB. A conclusão foi corrigir antes o cache que já existe (TanStack Query, em `apps/web/src/lib/query`), que dá a maior parte do ganho sem nova dependência.

## Frente 1: invalidação por área

### Situação anterior
- Qualquer escrita bem-sucedida invalidava o cache inteiro (`invalidateWorkspaceData()` sobre a chave `['k5']`). Isso valia para três caminhos: capabilities de escrita, o `fetch` vigiado pelo provider em qualquer rota `/api/` e as ferramentas que o Lume rodava no chat.
- Toda leitura na tela buscava de novo, e cada busca passa por Worker → Hyperdrive → PlanetScale. Na Início, concluir uma tarefa refazia 8 leituras: tarefas, reuniões, honorários, publicações, notificações, casos, `/api/home` e mais. A maioria não muda com uma tarefa.
- As leituras fora da tela ficavam vencidas, e abrir qualquer outra tela depois de uma escrita buscava tudo de novo.

### Feito
- `src/lib/query/areas.ts` divide os dados do escritório em áreas: agenda, casos, clientes, honorários, processos, notificações, documentos e outras.
  - Cada escrita diz o que muda: capabilities pelo módulo (`k5_agenda_*` → agenda), rotas pelo caminho.
  - Cada leitura diz o que mostra, pela chave.
  - Só as leituras que se cruzam com a escrita são invalidadas.
- Os dois lados podem dizer `all`.
  - Leituras que juntam o escritório inteiro buscam de novo depois de qualquer escrita: Início (`/api/home`), atividade, busca, aprovações, a página do caso e onboarding.
  - Escritas que renomeiam o que outras telas mostram invalidam tudo: criar, renomear ou excluir um caso ou um cliente, e o logout global.
  - O que o mapa não conhece também é `all`. Uma tela ou rota nova nunca fica desatualizada; no máximo busca mais do que precisa.
- `invalidateWorkspaceData()` continua invalidando tudo. Os botões "Tentar novamente" e "Atualizar" o usam. A invalidação por área é `invalidateWorkspaceAreas()`.
- O provider (`workspaceWriteAreas`), `capabilityCompleted` e o chat do Lume passaram a invalidar por área.
- Saíram as invalidações globais repetidas depois de escritas que o `fetch` vigiado já cobria: notas do caso, excluir documento, Drive e colaboração. As que sobraram nomeiam a área.
- Testes: `apps/web/tests/workspace-cache.test.ts` (novo) e `apps/web/tests/write-requests.test.ts`. Eles rodam sem Postgres: `node --import tsx --test tests/workspace-cache.test.ts tests/write-requests.test.ts`.

### Decisões
- Mapa central por área, e não chaves por tela: as telas não precisam saber quem escreve, e o desconhecido cai em `all`.
- Casos e clientes invalidam tudo porque o nome deles aparece em quase todas as listas (agenda, honorários, processos). Renomear é raro; concluir tarefas, ler eventos e mexer em honorários é o caminho frequente.
- Escritas feitas no servidor (workers de processos, publicações, integrações) continuam chegando como antes: pelo `refetchOnWindowFocus` e pelo `staleTime` de 30 s.

## Frente 2: escritas otimistas

### Pendente
- Mostrar na hora as ações mais usadas e desfazer se o servidor recusar.
