# Plano: auditoria e atividade do escritório

Aberto em 22/10/2026. O plano transforma a aba **Atividade** do Escritório (`/app/agenda?view=activity`) em um registro de auditoria. Ele deve atender às obrigações legais de um provedor de aplicação que guarda dados de advogados e de clientes deles, e ser útil no dia a dia: quem acessou o quê, de onde, e o que o Lume fez.

Cada frente segue o formato dos outros planos:

- **Situação anterior** registra o diagnóstico antes da mudança.
- **Feito** lista o que está no código, com o commit ou PR.
- **Pendente** lista o trabalho restante.
- **Decisões** registra as escolhas tomadas e as que continuam abertas.

Cada frente tem um commit próprio no mesmo pull request, na ordem abaixo. As frentes 0 a 2 são a base e podem sair antes das outras.

## Estado geral

| Frente | Estado | Onde |
| --- | --- | --- |
| 0. Catálogo de eventos e regras de registro | Feita (PR de auditoria) | |
| 1. Tabela append-only e gravação | Feita (PR de auditoria) | |
| 2. Autenticação, sessões e dispositivos | Feita (PR de auditoria) | |
| 3. Acesso a conteúdo, compartilhamento e exclusões | Feita (PR de auditoria) | |
| 4. Lume e integrações | Feita (PR de auditoria) | |
| 5. Nova tela de Atividade | Feita (PR de auditoria) | |
| 6. Alertas de segurança | Feita (PR de auditoria) | |
| 7. Retenção, exclusão de conta e documentação legal | Feita (PR de auditoria): documentos escritos; falta a revisão de advogado da minuta de política | |
| 8. Integridade encadeada (opcional) | Depois do beta | |

## Situação anterior (diagnóstico de 22/10/2026)

A Atividade não é uma auditoria. `listOfficeAudit` (`apps/web/src/lib/audit.ts`) junta cinco tabelas que cada módulo mantém por conta própria:

| Fonte | Tabela | O que registra |
| --- | --- | --- |
| Processos | `judicial_access_audit` | consultas aos tribunais |
| Acessos | `collaboration_audit` | convites, inclusão e saída de participantes de casos |
| Google | `google_operation` | operações no Gmail, Agenda e Drive |
| Anúncios | `ads_connection_audit` | conexão de contas de anúncios |
| Buscas | `knowledge_retrieval_audit` | buscas do Lume no Cofre (só a quantidade de fontes) |

Lacunas:

- **Autenticação.** Nada registra entrada, falha de entrada, saída, "sair de todos os dispositivos", troca de senha ou de e-mail. A tabela `session` do Better Auth não serve de histórico: a sessão é apagada na saída (`apps/web/src/lib/auth-core.ts`, gancho de `/sign-out`), e o IP dela some junto.
- **Conteúdo.** Não registramos quem abriu, baixou ou gerou link de um documento do Cofre (`/api/vault/documents/[id]/download` e `/link`), nem exportações (`/api/office/export`) e exclusões de documento, pasta ou caso.
- **Portal do cliente.** Publicar e retirar arquivos ou cobranças do portal não aparece na Atividade.
- **Lume.** As escritas do Lume ficam em `agent_trace` e `ai_usage`, que são telemetria da plataforma (apagadas em 30 dias) e não uma trilha visível ao escritório.
- **Configurações.** Mudanças em integrações (Asaas tem `asaas_connection_audit`, fora da Atividade), na política do Lume e nas regras ficam fora.
- **Contexto.** As linhas não têm IP nem dispositivo, só ator, ação e data.
- **Tela.** Só há filtro por fonte. Não dá para filtrar por pessoa ou período, não há detalhe do evento nem exportação. A tela é um componente de servidor, então cada filtro refaz a consulta inteira. Desde 22/10 o filtro já recarrega só a lista no lugar.

Hoje, um escritório que pergunte "quem baixou a petição do cliente X?" ou "alguém entrou na minha conta de outro lugar?" não tem resposta.

## Requisitos legais e de certificação

Esses requisitos fundamentam as decisões das frentes. Não são parecer jurídico: a frente 7 inclui a revisão da política de privacidade e dos termos por um advogado.

| Fonte | O que exige | Onde entra no plano |
| --- | --- | --- |
| Marco Civil da Internet (Lei 12.965/2014), art. 15 | Provedor de aplicação com fins econômicos guarda os **registros de acesso a aplicações** (data, hora e IP de cada acesso) por **6 meses**, sob sigilo, em ambiente controlado e seguro. A entrega a terceiros depende de ordem judicial. | Frentes 2 e 7: IP de cada entrada guardado por 6 meses no mínimo; acesso restrito. |
| LGPD (Lei 13.709/2018), art. 37 | Controlador e operador mantêm **registro das operações de tratamento**. | Frente 7: o registro de atividades de tratamento (ROPA) passa a citar a trilha de auditoria. |
| LGPD, art. 46 | **Medidas de segurança** técnicas e administrativas: controle de acesso, menor privilégio, revisão de permissões. | Todas: a trilha é evidência dessas medidas. |
| LGPD, art. 48 e Resolução CD/ANPD nº 15/2024 | Comunicar incidente relevante à ANPD e aos titulares em **3 dias úteis**, com **registro do incidente**. | Frentes 6 e 7: alertas que detectam e trilha que reconstrói o incidente; runbook de comunicação. |
| LGPD, arts. 6º (necessidade), 16 e 18 | Guardar só o necessário e pelo tempo necessário; eliminar ao fim do tratamento, salvo obrigação legal; dar acesso ao titular. | Frente 7: retenção por categoria; exportação da trilha; o que sobrevive à exclusão de conta. |
| Estatuto e Código de Ética da OAB | **Sigilo profissional** sobre o que o cliente confia ao advogado. | Frentes 0 e 3: a trilha registra que um documento foi acessado, nunca o conteúdo. |
| Recomendação 01/2024 do Conselho Federal da OAB (IA generativa) | Confidencialidade dos dados de clientes e **supervisão humana** no uso de IA. É orientação, sem sanção. | Frente 4: o que o Lume fez, com aprovação de quem, fica visível ao escritório. |
| ISO/IEC 27001:2022, Anexo A | Controles 8.15 (registro de eventos), 8.16 (monitoramento), 8.17 (sincronização de relógio), 5.28 (coleta de evidências) e 5.24 a 5.26 (gestão de incidentes). | Frentes 1, 6 e 8: a trilha é pré-requisito da certificação. |
| ISO/IEC 27701 | Extensão de privacidade da 27001 (controlador e operador de dados pessoais). | Frente 7. |
| ISO/IEC 42001 | Sistema de gestão de IA. | Frente 4: rastreabilidade das ações do Lume. |
| SOC 2 Type II | Relatório de auditor independente sobre a eficácia dos controles ao longo de 6 a 12 meses. Não é certificação. | Frentes 1 e 6. |

### Caminho de certificação sugerido

1. **Agora (beta):** este plano, mais a revisão de acessos e o runbook de incidentes. São a base de evidência que qualquer auditoria vai pedir.
2. **ISO/IEC 27001** como primeira certificação. É a mais reconhecida no mercado jurídico brasileiro e a que escritórios maiores pedem em compras.
3. **ISO/IEC 27701** sobre a 27001, aproveitando o mesmo sistema de gestão, para tratar a LGPD de forma auditável.
4. **ISO/IEC 42001** quando o Lume passar a ser argumento de venda para escritórios grandes.
5. **SOC 2 Type II** só se houver clientes ou parceiros que o exijam (comum fora do Brasil).

## Premissas

- **Uma pessoa por escritório** (ver `docs/colaboracao.md`). "Quem fez" é o titular, um associado num caso compartilhado, um cliente pelo portal, o Lume ou um processo automático. A tela mostra quem é cada um.
- **O evento pertence ao dono dos dados.** Quando um associado de outro escritório baixa um documento de um caso meu, o evento entra na minha trilha (o escritório dono do caso). As entradas e saídas do associado entram na trilha dele.
- **Nunca registramos conteúdo.** Não entram texto de documento, mensagem, consulta digitada, senha, token, código de verificação ou chave. Entram identificadores, nomes de recursos (título do documento, nome do caso), quantidades e resultado. É a mesma regra que `knowledge_retrieval_audit` já segue ao guardar só o hash da busca.
- **O escritório é do servidor.** A gravação deriva escritório e pessoa da sessão (`requireWorkspace()`), nunca do cliente.
- **Gravar não pode derrubar a ação, exceto quando a lei exige o registro.** Uma falha ao gravar um evento de leitura vai para o Sentry e a ação segue. Ações que existem para serem auditadas (exportação da conta, exclusão de caso, compartilhamento com o portal) gravam na mesma transação e falham juntas.
- **Administradores da plataforma** continuam usando `platform_audit_log` para o que eles fazem. Eles não leem a trilha de um escritório pela interface. Em incidente, o acesso é feito pela operação e fica registrado (frente 7).

## Frente 0. Catálogo de eventos e regras de registro

**Situação anterior.** Cada módulo inventa suas ações (`officeAuditLine` em `apps/web/src/lib/audit-format.ts` traduz uma por uma). Não há categorias, sensibilidade ou retenção por tipo de evento.

**Pendente.**
- `apps/web/src/lib/office-audit/catalog.ts` com o catálogo tipado. Cada ação tem:
  - `category`: `acesso` (conta e sessões), `conteudo` (documentos e páginas), `compartilhamento` (portal, associados), `exclusao`, `lume`, `integracoes` ou `configuracoes`;
  - `sensitivity`: `normal` ou `sensivel`. Sensíveis são falha de entrada, nova sessão em dispositivo desconhecido, download, exportação, exclusão, compartilhamento externo e mudança de senha ou e-mail;
  - `retention`: a classe de retenção da frente 7;
  - a frase pt-BR da linha, por exemplo "baixou {documento}" ou "entrou de um novo dispositivo".
- Esquema `zod` dos `details` por ação, com uma lista do que pode entrar. O que não está no esquema é descartado antes de gravar.
- Teste que falha se uma ação do catálogo não tiver frase, categoria ou retenção.

**Decisões.**
- O catálogo é a fonte da tela, dos filtros, da exportação e da retenção. Nada é texto livre.

## Frente 1. Tabela append-only e gravação

**Situação anterior.** Sem tabela comum. As tabelas por módulo aceitam `UPDATE` e `DELETE` como qualquer outra.

**Pendente.**
- Migration nova em `apps/web/db/postgres/` (próximo número livre; hoje a última é `0106`), com a tabela `office_audit_event`:
  - `id`, `office_id`, `occurred_at timestamptz` (relógio do banco, em UTC);
  - `actor_kind` (`owner`, `associate`, `client`, `agent`, `system`), `actor_user_id`;
  - `action`, `category`, `sensitivity`;
  - `resource_kind`, `resource_id`, `resource_label` (o nome na hora do evento, para sobreviver a renomeações e exclusões), `case_id`;
  - `outcome` (`ok`, `denied`, `error`);
  - `ip_address` (texto, até 64 caracteres), `user_agent` (até 300), `device_id` (hash estável do navegador, frente 2), `session_id`, `request_id`;
  - `details jsonb` (validado pela frente 0).
- Proteção append-only:
  - gatilho que rejeita `UPDATE` e `DELETE`, a não ser que a transação ative `SET LOCAL k5.audit_retention = 'on'`, o que só a função de retenção da frente 7 faz;
  - `REVOKE UPDATE, DELETE` do papel da aplicação, se o PlanetScale permitir papéis separados (ver Decisões).
- Índices pensados para a tela, que só lê páginas com cursor:
  - `(office_id, occurred_at DESC, id DESC)` para a lista;
  - `(office_id, category, occurred_at DESC, id DESC)` para o filtro por categoria;
  - `(office_id, actor_user_id, occurred_at DESC)` para o filtro por pessoa;
  - `(office_id, resource_kind, resource_id, occurred_at DESC)` para "histórico deste documento".
- `apps/web/src/lib/office-audit/record.ts`:
  - `recordAudit(tx, event)` grava na transação de quem chama;
  - `recordAuditLater(context, event)` grava fora da transação, com `captureOperationalError` em caso de falha;
  - o IP vem dos mesmos cabeçalhos que o Better Auth usa (`ipHeaders`, padrão `cf-connecting-ip`); o user agent é cortado em 300 caracteres;
  - os campos passam pelo esquema da frente 0 e por limpeza de quebras de linha e caracteres de controle, contra injeção em log (OWASP).
- Testes em `apps/web/tests/` contra PostgreSQL:
  - a tabela rejeita `UPDATE` e `DELETE`;
  - `details` fora do esquema é descartado;
  - a gravação usa o escritório da sessão;
  - a paginação por cursor não pula nem repete eventos com o mesmo instante.

**Decisões.**
- Uma tabela nova, sem migrar as cinco tabelas antigas. A tela lê a tabela nova e as antigas lado a lado (como hoje) até a retenção esvaziar as antigas. Depois as fontes antigas saem da consulta (frente 5).
- **Em aberto:** papel de banco separado só com `INSERT` na tabela. O gatilho já cobre o caso comum; o papel protege contra um bug que rode SQL arbitrário. Depende do suporte do PlanetScale Postgres e do Hyperdrive.
- **Em aberto:** particionar por mês. Só vale acima de algumas dezenas de milhões de linhas; no beta, os índices bastam.

## Frente 2. Autenticação, sessões e dispositivos

**Situação anterior.** Nenhum evento de conta é registrado. Sair apaga as sessões (`deleteUserSessions` no gancho de `/sign-out`) e, com elas, o único IP guardado. O Marco Civil pede os registros de acesso por 6 meses.

**Pendente.**
- Ganchos `after` no `createAuth` (`apps/web/src/lib/auth-core.ts`) para:
  - `/sign-in/email`: sucesso e falha. A falha guarda o e-mail tentado só quando ele pertence a uma conta do escritório, para não virar uma lista de e-mails de terceiros;
  - `/sign-out` e o "sair de todos os dispositivos" (`/api/session/global-logout`, via `revokeSessions`);
  - `/change-password`, `/reset-password` e `/request-password-reset`;
  - `/change-email` e a verificação de e-mail;
  - criação da conta e aceite dos termos. `recordAcceptance` já guarda IP e user agent em `legal_acceptance`; o evento aponta para esse registro.
- Identificador de dispositivo: um hash do user agent normalizado mais um cookie `k5_device` aleatório e de longa duração, sem dado pessoal. Serve para dizer "novo dispositivo" (frente 6).
- Bloco "Sessões e dispositivos" no Perfil, ou na própria Atividade:
  - as sessões abertas com dispositivo, cidade aproximada (opcional, ver Decisões), IP mascarado e último uso;
  - "Encerrar esta sessão", além do "Sair de todos os dispositivos" que já existe;
  - encerrar uma sessão também é um evento.
- Testes em `apps/web/tests/auth.test.ts`, contra os endpoints reais do Better Auth:
  - entrada e falha geram um evento cada;
  - a falha com um e-mail que não existe não guarda o e-mail;
  - "sair de todos" grava antes de apagar as sessões;
  - a revogação imediata continua funcionando.

**Decisões.**
- O IP completo fica guardado por 6 meses por obrigação legal. A tela sempre mostra o IP mascarado (`189.40.x.x`). O IP completo só sai na exportação feita pela própria pessoa (frente 5) ou por ordem judicial.
- **Em aberto:** cidade aproximada por IP. O Cloudflare entrega `cf-ipcity` e `cf-ipcountry` sem serviço externo. Ajuda a reconhecer um acesso estranho, mas aumenta o dado pessoal guardado. Recomendação: guardar só país e estado.

## Frente 3. Acesso a conteúdo, compartilhamento e exclusões

**Situação anterior.** Abrir, baixar e gerar link de documentos, exportar a conta e excluir documento, pasta ou caso não deixam rastro. Compartilhar pelo portal do cliente também não. A colaboração tem sua própria tabela.

**Pendente.**
- **Conteúdo:**
  - `GET /api/vault/documents/[id]/download`: baixou;
  - `/link`: gerou link temporário, com a validade;
  - abrir o documento no canvas: abriu, só a primeira vez por sessão e documento, para não inundar a trilha;
  - exportações de página de caso e de documento do Lume (PDF/DOCX);
  - a exportação da conta (`/api/office/export`), gravada na mesma transação que inicia o ZIP.
- **Compartilhamento:**
  - portal do cliente: convidar, revogar, publicar e retirar arquivo ou cobrança (`k5_portal_*` e `/api/client-portal/manage`);
  - associados e participantes de caso: a colaboração passa a gravar também na tabela nova;
  - pastas com acesso restrito (`vault-folder-access`).
- **Exclusões:** documento, versão, pasta, caso, página, cliente, honorário, mais o pedido e o cancelamento de exclusão da conta (`/api/office/deletion`). O `resource_label` guarda o nome, para a linha continuar legível depois que o recurso some.
- Testes de serviço:
  - cada rota gera um evento com o escritório dono dos dados;
  - um associado que baixa um documento de caso compartilhado aparece na trilha do dono como `associate`;
  - nenhum evento leva conteúdo do documento.

**Decisões.**
- Visualização ("abriu") é registrada uma vez por documento e por sessão. Download, link e exportação são registrados sempre.

## Frente 4. Lume e integrações

**Situação anterior.** As ações do Lume aparecem só nos traces da plataforma, por 30 dias, e não para o escritório. Integrações (Asaas, WhatsApp) e configurações do Lume não aparecem na Atividade.

**Pendente.**
- **Lume:**
  - cada ferramenta de escrita que o Lume executou (as capabilities com `effect: 'write'`, já listadas em `apps/web/src/lib/capabilities/write-capabilities.ts`) gera um evento `agent`, com a pessoa que conversava como responsável e a conversa como recurso;
  - aprovações: quem aprovou ou recusou uma ação pendente do Lume;
  - leituras do Lume no Cofre: mantém a busca agregada que já existe (quantas fontes) e acrescenta quais documentos foram usados como fonte, só os identificadores e nomes.
- **Integrações:** conectar e desconectar Google, Asaas, WhatsApp e anúncios. As tabelas atuais continuam por módulo; a tabela nova recebe o evento resumido.
- **Configurações:** regras e conhecimento do Lume, modelos por tarefa, aceite do aviso de IA e notificações.

**Feito.** As escritas e aprovações passam por `runCapability` (`office-audit/capabilities.ts`). As fontes da busca: a migração `0108_knowledge_source_documents.sql` acrescenta `source_documents` a `knowledge_retrieval_audit`; `searchKnowledgeEngine` grava os documentos do Cofre usados (só id e nome, sem duplicar a linha agregada que a tela já mostra) e o detalhe da Atividade lista essas fontes com link para o arquivo. Testes em `tests/office-audit.test.ts` e `tests/capabilities.test.ts`, ainda não rodados com banco.

**Decisões.**
- O evento do Lume diz o que mudou ("criou a tarefa X no caso Y"), nunca o prompt nem a resposta. Isso atende à supervisão humana da recomendação da OAB sem expor o conteúdo da conversa.

## Frente 5. Nova tela de Atividade

**Situação anterior.** A lista é renderizada no servidor a cada filtro. Há filtro por fonte e "Mais antigos". As linhas não têm detalhe nem exportação, e não dá para filtrar por pessoa ou período.

**Pendente.**
- `GET /api/office/audit?category&actor&from&to&resource&cursor` com paginação por cursor, escopo pelo escritório da sessão e limite de 50 por página.
- Componente cliente sobre o cache do workspace (`useInfiniteQuery` de `apps/web/src/lib/query`): voltar à aba ou trocar de filtro mostra a página em cache na hora e revalida em segundo plano.
- Layout, seguindo `apps/web/DESIGN.md`:
  - **Resumo dos últimos 7 dias** em blocos de KPI: entradas, dispositivos, downloads e exportações, ações do Lume. Eventos sensíveis levam o ponto da marca;
  - **filtros numa linha:** Categoria (chips), Pessoa (menu com titular, associados, clientes do portal e o Lume) e Período (7, 30 ou 90 dias, ou intervalo);
  - **lista agrupada por dia** ("Hoje", "Ontem", "20/10"), com ícone da categoria, frase do catálogo, resultado e hora em mono;
  - **detalhe** em painel lateral (folha no celular): quem, o quê, recurso com link quando ainda existe, IP mascarado, dispositivo, sessão e resultado;
  - **"Histórico deste documento"**: o detalhe do documento no Cofre ganha a lista de eventos daquele recurso, via filtro `resource`;
  - **"Exportar CSV"** do recorte filtrado, até 90 dias por vez, com IP completo (é a trilha da própria pessoa). A exportação também é um evento.
- Estados vazio, carregando e erro com as frases curtas do DESIGN.md. Teclado em todos os controles e no painel.
- e2e em `apps/web/e2e/office-activity.e2e.ts`, em 1280px e 390px:
  - entrar gera um evento visível;
  - o filtro por categoria recarrega só a lista;
  - o painel de detalhe abre pelo teclado;
  - o CSV baixa com o cabeçalho esperado.

**Decisões.**
- O nome da aba continua "Atividade" (é o que a pessoa procura), com o subtítulo "Acessos, documentos, compartilhamentos e ações do Lume no seu escritório".
- Desempenho: consulta por índice com `LIMIT`, sem `COUNT(*)` da trilha inteira. O resumo de 7 dias usa um `GROUP BY` limitado ao período, que cabe no índice por categoria.

## Frente 6. Alertas de segurança

**Situação anterior.** Nenhum alerta. Uma entrada de um lugar estranho ou um download em massa só seria notado olhando a trilha, que hoje não existe.

**Pendente.**
- Regras avaliadas na gravação, sem job à parte:
  - **novo dispositivo:** entrada com `device_id` nunca visto. Notificação no app e e-mail ("Sua conta foi acessada de um novo dispositivo"), com link para encerrar a sessão;
  - **falhas de entrada repetidas:** 5 falhas em 15 minutos na mesma conta geram uma notificação. O bloqueio continua sendo o rate limit do Better Auth;
  - **download ou exportação em volume:** mais de 30 documentos em 10 minutos geram uma notificação, e mais nada no beta;
  - **troca de senha ou de e-mail:** e-mail para o endereço anterior, com instrução do que fazer se não foi a pessoa.
- As notificações usam o módulo de notificações existente (`docs/plano-notificacoes.md`) e entram na trilha como evento `system`.
- Os limites ficam em configuração, com teste para cada regra.

**Decisões.**
- **Em aberto:** quem recebe os alertas de plataforma, como uma onda de falhas de entrada em muitas contas. Recomendação: um evento no Sentry com o padrão agregado, sem e-mails de pessoas.

## Frente 7. Retenção, exclusão de conta e documentação legal

**Situação anterior.** Não há política de retenção para trilhas. A exclusão de escritório (`docs/exclusao-de-escritorio.md`) não diz o que acontece com os registros de acesso, que o Marco Civil manda guardar por 6 meses.

**Pendente.**
- Classes de retenção, definidas no catálogo:

  | Classe | Eventos | Guarda |
  | --- | --- | --- |
  | `acesso` | entradas, saídas, sessões, IP e dispositivo | 6 meses completos. Depois, IP e user agent são apagados e o evento fica até 12 meses. |
  | `conteudo` | aberturas, downloads, links, exportações | 12 meses |
  | `governanca` | compartilhamentos, exclusões, permissões, integrações, ações do Lume | 5 anos, por servirem de prova em disputa com cliente ou associado |

- Retenção por função `office_audit_retention()`, que ativa `k5.audit_retention` e apaga ou anonimiza em lotes. Roda no mesmo agendador dos expurgos existentes.
- Exclusão de conta:
  - os eventos `acesso` dos últimos 6 meses sobrevivem à exclusão, como obrigação legal (LGPD art. 16, I, e Marco Civil art. 15), desvinculados do escritório apagado e acessíveis só por ordem judicial;
  - o resto da trilha é apagado com o escritório;
  - atualizar `docs/exclusao-de-escritorio.md`.
- Exportação da conta (`apps/web/src/lib/office-export.ts`) passa a incluir `dados/auditoria.jsonl`.
- Documentação:
  - `docs/auditoria-e-registros.md`: o que registramos, por que, por quanto tempo e quem acessa;
  - política de privacidade e termos (`docs/documentos-legais.md`): a seção de registros de acesso e retenção, revisada por advogado antes de publicar;
  - registro de atividades de tratamento (art. 37) com a trilha como atividade;
  - runbook de incidente em `docs/incidents/`: como usar a trilha para reconstruir o incidente e o fluxo de comunicação à ANPD e aos titulares em 3 dias úteis (Resolução CD/ANPD nº 15/2024);
  - acesso operacional à trilha: quem da equipe pode consultar, em que situação, e como esse acesso fica registrado em `platform_audit_log`.

**Feito.** Retenção, expurgo e exportação no código (frentes anteriores). Documentos: `docs/auditoria-e-registros.md` (inclui o registro de atividades de tratamento e o acesso operacional registrado em `platform_audit_log`), o runbook `docs/incidents/runbook-comunicacao-anpd.md`, a atualização de `docs/exclusao-de-escritorio.md` e a minuta de política em `docs/documentos-legais.md`. Falta só a revisão de advogado da minuta e dos prazos antes de publicar nova versão dos textos legais.

**Decisões.**
- **Em aberto:** os prazos de 12 meses e de 5 anos. A lei fixa só o mínimo de 6 meses para registros de acesso. Os outros prazos vêm da necessidade de prova (prescrição de pretensões contratuais) e precisam do aval jurídico na revisão da política.

## Frente 8. Integridade encadeada (opcional)

**Situação anterior.** Mesmo com o gatilho append-only, quem tivesse acesso de superusuário ao banco poderia alterar uma linha sem deixar rastro.

**Pendente.**
- Coluna `chain_hash` = SHA-256 de (`chain_hash` anterior do escritório + campos do evento), calculada na gravação, com bloqueio por escritório para a ordem ser única.
- Verificação periódica que recalcula a cadeia e registra no Sentry qualquer quebra.
- Ancoragem diária do último hash fora do banco (por exemplo, em R2 com retenção bloqueada), para provar que a cadeia não foi refeita.

**Decisões.**
- Fica para depois do beta. Pesa mais quando houver auditoria ISO 27001 ou SOC 2, ou disputa judicial em que a trilha seja prova.

## Validação

- Por frente: `pnpm lint`, `pnpm typecheck` e `pnpm test` na raiz. As frentes 1 a 3 estendem `apps/web/tests/auth.test.ts` e os testes de serviço contra PostgreSQL.
- Frente 5: e2e da Atividade em desktop e celular, mais conferência no `verify-lume`.
- Segurança: revisão com a skill `security-audit`, focada em vazamento entre escritórios (o escopo sempre pela sessão), injeção em `details` e exposição de IP na interface.
- Desempenho: `EXPLAIN` das consultas da tela num banco com 1 milhão de eventos sintéticos; a página deve ler só pelo índice.

Executada em 22/10/2026, no PR de auditoria: `pnpm test` na árvore completa com 1213 de 1214 testes (a falha restante é de trabalho não relacionado, `usageByDay` em `platform-usage.ts`, fora do PR); no conjunto isolado do PR, `typecheck` e lint verdes e 65 testes focados verdes. O `EXPLAIN` com 1 milhão de eventos em 20 escritórios lê lista, categoria e recurso por índice e o resumo por bitmap do índice, sem varredura sequencial. Os e2e `office-activity.e2e.ts` (desktop, 390px e sessões) e `auth-screens.e2e.ts` passaram na instância isolada do `verify-lume`. A rodada também achou e corrigiu o cadastro quebrado pelo cookie de dispositivo acima de 400 dias, com teste de regressão em `office-audit.test.ts`.

## Fontes

- [Marco Civil da Internet, art. 15](https://modeloinicial.com.br/lei/27460/marco-civil-internet/art-15)
- [STJ, REsp 1.859.665/SC: registros de conexão e de acesso a aplicações](https://informativos.trilhante.com.br/julgados/stj-resp-1859665-sc)
- [Mattos Filho: ANPD publica regulamento de comunicação de incidente de segurança](https://www.mattosfilho.com.br/unico/regulamento-incidente-seguranca/)
- [Teletime: ANPD aprova novo regulamento para incidentes de segurança](https://teletime.com.br/26/04/2024/anpd-aprova-novo-regulamento-para-incidentes-de-seguranca/)
- [Confidata: documentações obrigatórias da LGPD](https://confidata.com.br/blog/18-documentacoes-obrigatorias-lgpd)
- [Confidata: LGPD comentada, controlador, operador e registros](https://confidata.com.br/blog/lgpd-comentada-20-controlador-operador-registros)
- [OAB SP: OAB divulga recomendações para uso da IA na prática jurídica](https://www.oabsp.org.br/jornaldaadvocacia/24-11-27-1725-oab-divulga-recomendacoes-para-uso-da-inteligencia-artificial-ia-na-pratica-juridica)
- [Correio Braziliense: OAB Nacional aprova recomendações para uso de IA](https://blogs.correiobraziliense.com.br/cbpoder/oab-nacional-aprova-recomendacoes-para-uso-de-ia-na-pratica-juridica/)
- [Prevail: padrões de segurança em legal tech](https://blog.prevail.ai/security-standards-for-legal-tech)
- [Daily Jus: Jus Mundi e a ISO 27001](https://dailyjus.com/news/2025/01/securing-trust-in-legal-tech-jus-mundis-journey-to-iso-27001-certification)
