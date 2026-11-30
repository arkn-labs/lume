# @k5/web

Next.js App Router com Better Auth, PostgreSQL, TypeScript e Tailwind CSS.

Pesquisa tem as modalidades Marcas e Jurisprudência. Novas pesquisas de marcas usam a automação do WIPO Global Brand Database por nome ou logotipo, inclusive no Brasil. A busca Web continua disponível ao agente. O acervo importado do INPI foi removido, junto com as pesquisas feitas nele (migração 0063). A execução e os limites estão em [Pesquisa de marcas](../../docs/implementacao-pesquisa-marcas.md).

O produto e a empresa se chamam **Signum**, e o agente se chama **Sig**. Até novembro de 2026 o produto se chamava Lume. Identificadores técnicos existentes — como o pacote
`@k5/web`, variáveis `K5_*`, capabilities `k5_*`, funções SQL `lume_*`, componentes `Lume*`, o domínio `lume.software` e nomes de recursos de infraestrutura —
permanecem estáveis por compatibilidade e não aparecem como marca na interface.

## Ambiente local

Na raiz do monorepo:

```sh
pnpm install
pnpm dev
```

O script de desenvolvimento chama `db:setup` antes de iniciar o Next.js.
Configure DATABASE_URL em .env.local antes de iniciar. O setup aplica db/postgres/*.sql com transação, lock e checksum; ele preserva segredos. Não há conta ou senha padrão. Veja [PostgreSQL e Hyperdrive](../../docs/migracao-postgres.md).

### Variáveis

| Variável | Uso |
| --- | --- |
| `BETTER_AUTH_URL` | Origem confiável; padrão local `http://localhost:3000` |
| `BETTER_AUTH_SECRET` | Segredo de pelo menos 32 caracteres, gerado aleatoriamente pelo setup local |
| `DATABASE_URL` | PostgreSQL transacional para Next.js e workers Node |
| `DATABASE_URL_UNPOOLED` | Endpoint direto para migrações e importação |
| `RESEARCH_STORAGE_PATH` | Diretório dos originais públicos do acervo; padrão `.data/research-objects` |
| `SESSION_IDLE_SECONDS` | Expiração deslizante por inatividade; padrão 28800 (8 horas), mínimo 60 |
| `K5_CREDENTIALS_KEY` | Chave mestra (32 bytes, base64) das credenciais de IA; gerada pelo setup somente em desenvolvimento |
| `K5_CREDENTIALS_PREVIOUS_KEYS` | Chaves anteriores aceitas somente para leitura durante a rotação |
| `K5_CREDENTIALS_NEXT_KEY` | Nova chave preparada para [rotação em duas etapas](../../docs/rotacao-credenciais.md), mantendo a atual disponível para leitura |
| `VAULT_OCR_URL`, `VAULT_OCR_TOKEN` | Serviço externo de OCR opcional; sem ele, PDFs escaneados usam Tesseract local |
| `K5_VAPID_KEY_ID`, `K5_VAPID_SUBJECT`, `K5_VAPID_PUBLIC_KEY`, `K5_VAPID_PRIVATE_KEY` | Identidade Web Push persistente por ambiente; a chave privada fica somente no servidor/worker |

Não versione `.env.local` ou `.data/`. Para trocar a porta ou hostname, ajuste
`BETTER_AUTH_URL` também. Em produção, configure segredos pelo ambiente e execute
as migrações explicitamente; não use o gerador local de segredos.

## Autenticação

- `/api/auth/[...all]` hospeda os endpoints do Better Auth.
- Cadastro exige nome, escritório, e-mail e senha de 8 a 128 caracteres.
- Após cadastro ou login, `/app` leva ao Início em `/app/command-center`.
- O servidor valida a sessão no layout e em cada página protegida.
- Senhas usam o hash scrypt do Better Auth. Cookies são HttpOnly, SameSite=Lax e
  Secure quando a origem usa HTTPS.
- Sessões são verificadas no banco, sem cache de cookie, para revogação imediata.
- A navegação renova a sessão e o cookie; não existe polling que prolongue
  artificialmente a sessão de um usuário inativo.
- `Sair` revoga todas as sessões do usuário e limpa o cookie atual.
- Login e cadastro têm limite de tentativas persistido no PostgreSQL. Sem IP confiável
  no runtime, o Better Auth usa um limite compartilhado por endpoint. Ao configurar
  o proxy de produção, defina os proxies/cabeçalhos de IP confiáveis antes de escalar.
  Na Cloudflare usa-se `cf-connecting-ip`; fora dela, `K5_CLIENT_IP_HEADER` nomeia o
  cabeçalho que o seu proxy sobrescreve. A inicialização em produção Node/Docker
  recusa essa configuração vazia; em desenvolvimento, o limite compartilhado continua disponível.

## Escritórios e colaboração

O Better Auth mantém contas e sessões. `user.officeName` preserva o nome informado no cadastro; o nome oficial fica em `office.name`. `office_member` exige um usuário por escritório e um escritório por advogado, sem papel. O provisionamento é idempotente e atômico, serializado no usuário.

`requireWorkspace()` deriva o escritório da sessão. Dados de negócio usam `office_id` e acesso ao recurso, sem confiar em IDs do navegador. Administração da plataforma é separada.

O **Portal do cliente** (`/client`) tem sessão própria, separada da do escritório. São duas instâncias do Better Auth sobre as mesmas contas (`src/lib/auth-core.ts`, `AuthRealm`): o escritório em `/api/auth`, com o cookie do Better Auth, e o portal em `/api/portal-auth`, com o cookie `lume-portal`. Cada sessão guarda o seu lado em `session.realm` (`0109_session_realm.sql`). `getSession()` e `requireWorkspace()` só aceitam sessões do escritório, e `getPortalSession()` e `apiClientPortal()` só aceitam as do portal. As checagens de sessão viva também filtram pelo lado. O advogado logado no app não entra no portal com essa sessão. Sair do portal encerra só as sessões do portal, e sair do escritório só as do escritório. A redefinição de senha e "Sair de todos os dispositivos" encerram as dos dois lados. Uma conta criada pelo convite (`accountKind = 'client'`, sem escritório) não entra pela landing: com a senha certa, a resposta é `PORTAL_ACCOUNT`, que manda a pessoa ao portal. O portal não tem cadastro aberto: a conta só nasce do convite (`PORTAL_INVITATION_REQUIRED`).

O acesso de cada cliente ao portal é gerenciado só na página do cliente em Escritório (`/app/office/clients/[id]`, seção **Portal do cliente**; `src/components/client-portal/manager.tsx`), nunca por outra tela. As operações do escritório (`/api/client-portal/manage…`) usam `requireWorkspace()` via `apiWorkspace()`, checam a capacidade de editar o cliente (`staff()` em `src/lib/client-portal/service.ts`) e filtram por `office_id` e `client_id`. As do cliente (`/api/client-portal/[accessId]…`) autenticam só pela sessão do portal (`apiClientPortal()`): `clientAccess()` confere sessão viva do lado `portal` e a linha de `client_portal_access` da própria conta, sem revogação, e deriva o escritório e o cliente dessa linha. O `accessId`, o `requestId`, o `taskId` e o `fileId` da URL só escolhem o registro dentro do escritório e do cliente da sessão: um id alheio responde 404. As tabelas novas amarram o cliente também no banco, com chaves compostas `(office_id, client_id, …)`, de modo que uma assinatura, mensagem ou pendência nunca aponta para o arquivo ou o cliente de outro. O convite (`/client/invite/[token]`) vai por e-mail pelo transporte de [docs/mensagens.md](../../docs/mensagens.md), com um token de 256 bits guardado só como hash, uso único e validade de sete dias; o cliente escolhe a própria senha pelo Better Auth e nenhuma senha trafega por e-mail. **Desativar** o acesso (`revokePortal`) marca `revoked_at` e apaga na mesma transação as sessões `portal` da conta, então o efeito é imediato; reativar é um novo convite. O último acesso (`last_access_at`) é gravado ao abrir sessão no portal. Documentos para assinar (`portal_signature_request`, migração `0113`) usam um aceite eletrônico simples, não ICP-Brasil: nome completo digitado e "li e concordo", gravados com a data do banco, a conta e o e-mail do acesso, o IP vindo só do cabeçalho confiável (`K5_CLIENT_IP_HEADER` ou `cf-connecting-ip`), o navegador, a declaração aceita e o SHA-256 do arquivo conferido nos bytes guardados no momento de assinar. O cliente só assina depois de baixar o documento, e um registro assinado é final (gatilho; só a exclusão do escritório o remove). Mensagens (`portal_message`) e pendências (`portal_task`, com anexos em `client_portal_file.task_id`) são por cliente e escritório; o aviso ao escritório é uma notificação do tipo `portal.*` sem o conteúdo, e o aviso ao cliente é um e-mail que só diz que há algo esperando.

**Clientes**, **Associados** (com os convites enviados e recebidos) e **Atividade** ficam em Escritório (`/app/office`); **Agenda** e **Tarefas** ficam em Calendário (`/app/calendar`). Os endereços antigos `/app/agenda…` continuam abrindo e redirecionam para a nova visão (`legacyAgendaHref` em `packages/contracts/src/office-routes.ts`). **Atividade** (`/app/office?view=activity`) junta as auditorias do escritório (processos, acessos a casos, Google, anúncios e buscas no Cofre), das mais recentes às mais antigas; a consulta fica em `src/lib/audit.ts` e lê cada tabela de origem, filtrada pelo escritório da sessão. O aceite cria associação mútua sem liberar arquivos. Só o dono inclui associados em **Participantes** de um caso. Todos colaboram na raiz; subpastas são públicas, privadas ou restritas. Só o criador muda seu acesso. Listas, busca, downloads, Sig e Pesquisa respeitam também as pastas acima. Encerrar a associação retira cada advogado dos casos do outro, preservando o conteúdo.

**Meu Drive** é o espaço do próprio escritório (um advogado por escritório). As pastas fora de caso ficam em `drive_folder` (`0125_drive_folders.sql`), separadas de `vault_folder`: nenhuma função de acesso de caso as lê, então um participante de outro escritório nunca vê essas pastas nem o que está nelas. Uma pasta do Drive só organiza e não dá nem tira acesso: arquivos da Biblioteca (`vault_document.drive_folder_id`, só com `scope='library'`) continuam visíveis só ao escritório por `lume_vault_visible`, e documentos do Sig (`ai_artifact.drive_folder_id`) continuam particulares do autor pela `content_policy`; só **Liberar para o caso** leva um documento ao caso. As rotas `/api/drive…` (`src/lib/application/drive-service.ts`) usam `apiWorkspace()`, tiram o escritório e a pessoa da sessão, recusam o contexto de caso compartilhado e conferem o escritório da pasta, do item e do destino em cada escrita; mover um documento do Sig exige ser o autor e passar pela política dele. Chaves compostas `(office_id, drive_folder_id)` e gatilhos no banco impedem pasta de outro escritório, ciclo, mais de 8 níveis, item em pasta removida e remoção de pasta com conteúdo. Arquivo movido para um caso sai do Drive.

`0059_associate_access.sql` substitui os papéis e convites antigos. Antes de aplicá-la em ambiente existente, execute `pnpm --filter @k5/web db:migrate --check-associates`. Vínculos incompatíveis impedem a migração sem remoção automática de dados. Veja [colaboração e convites](../../docs/colaboracao.md).

Convites chegam à conta existente e oferecem um link. Endereços sem conta exigem esse link e login com o mesmo e-mail. Não há envio automático por e-mail. **Esqueci minha senha** abre `/recover-password`; o portal usa `/client/recover-password`. O link de uso único redefine a senha e revoga sessões. O envio depende da [configuração de mensagens](../../docs/mensagens.md); o cadastro ainda não verifica e-mail.

## Tarefas e Agenda

A [integração Google](../../docs/integracao-google.md) é opcional e usa OAuth independente
do login. A aba Google pessoal sincroniza calendários escolhidos; a agenda do escritório
continua separada. `/app/email` acessa Gmail; `/app/integrations` conecta cada serviço e reúne
as regras do administrador em uma aba própria. O Cofre seleciona arquivos Drive e importa cópias
para a Biblioteca, caso ou pasta abertos, com procedência. Execute `pnpm integrations:worker`
localmente; em Cloudflare, o Worker dedicado faz Calendar e os processadores Node fazem
importações e reconciliação de Gmail/Drive/Docs. Sem OAuth configurado a interface informa
o estado indisponível. Migrações aditivas: `db/postgres/0014` a `0019`, incluindo importação
para a Biblioteca (`0018`) e classificação de e-mails (`0019`).

As opções inteligentes de `/app/email` (`src/lib/google/gmail/insights.ts`) resumem a caixa de
entrada do dia, da semana ou do mês e, dentro de uma conversa, dão um panorama e sugerem
respostas. Leem só a caixa da própria pessoa, pela conexão dela, e não alteram o Gmail. O Jev
(TypeSafe, modo e-mail ativado) julga prioridade, se a mensagem pede resposta e que tipos de
resposta cabem; o modelo das tarefas `summary.email_digest` e `summary.email_thread` escreve o texto a
partir desses julgamentos. Sem o Jev, o resumo funciona sem esses julgamentos. O que é
gerado não é gravado: fica só na tela aberta. O HTML das mensagens chega apenas ao leitor, num
iframe isolado (sem scripts, sem formulários, imagens externas bloqueadas até a pessoa pedir),
por uma rota própria (`/api/integrations/google/mail-thread`); o agente continua recebendo só texto.

`/app/calendar` reúne tarefas e calendário com agenda do dia, e `/app/office` guarda o CRM de
clientes. A migração `0012_agenda.sql` adiciona clientes, vínculos com casos e atividades.
Dados de clientes existentes nos casos do Cofre são preservados, sem importação automática.
O cadastro de cliente aceita endereço, cidade, UF, CEP e áreas jurídicas (cível, trabalhista,
previdenciário; mais de uma é permitida), todos opcionais. A lista filtra por área.

O advogado cadastra e edita no próprio escritório. Referências
a clientes, casos e responsáveis são verificadas no escritório autenticado. Atualizações
exigem a versão lida; tarefas concluídas e reuniões canceladas permanecem no histórico.
Tarefas usam datas civis opcionais; reuniões exigem início e fim com offset, persistidos em
UTC e apresentados no fuso do navegador. Não há cálculo automático de prazos judiciais.

As capacidades `k5_crm_*` e `k5_agenda_*` usam o mesmo executor da interface,
Mastra e WebMCP. O Sig cria, altera, conclui e reagenda atividades direto, com o
acesso e o escritório da sessão; WebMCP continua preparando sugestões por `k5_agenda_interpret`.
O agente executa suas ações diretamente, incluindo exclusões, envios, compartilhamentos e
edição de documentos, sem confirmações obrigatórias no chat. As operações continuam verificando
sessão, escritório, acesso ao recurso, versão e repetição de escritas. WebMCP conserva suas confirmações.

Com modelos OpenAI, Anthropic ou CLIProxyAPI, o Sig tem a busca na web do próprio provedor. Com os demais
(Gemini inclusive, que não combina Google Search com ferramentas), `web_search` usa o Exa quando
`EXA_API_KEY` está configurada; só a consulta sai do escritório, e as páginas devolvidas entram na
conferência de citações. Sem a chave, esses modelos ficam sem busca na web. Em pedidos de
jurisprudência o modelo pesquisa com a própria `web_search` e envia os julgados encontrados a
`k5_research_score_jurisprudence`: o Jev (modo **Pesquisa** em `/app/admin/ai`) mede a aderência de
cada um ao caso (0 a 4) e se a página é decisão judicial, e o código confere se o link veio de uma
busca da conversa. Nada é descartado: o Sig apresenta cada julgado com a confiabilidade (alta,
média, baixa ou não avaliada) e o motivo.

Cada turno do chat roda fora da requisição que o pediu (`src/lib/chat-turn.ts`). No Cloudflare, o
Durable Object `LumeChatRun` (binding `CHAT_RUNS`, um por conversa) executa o agente até o fim e
guarda a resposta; fechar a página não interrompe mais o Sig. Ao reabrir a conversa, o chat se
reconecta ao turno em andamento por `/api/chat/[id]/stream`, e **Parar** chama `/api/chat/[id]/stop`.
Em Node (`pnpm dev`) e no preview, sem o binding, o próprio processo mantém o turno.

O módulo **Pesquisa** (`/app/research`) reúne Marcas e Jurisprudência, cada uma com seu histórico
pessoal. A busca pública na web continua disponível ao agente pela ferramenta `web_search`.
OpenAI e Anthropic usam a busca do provedor; modelos sem busca própria usam Exa com `EXA_API_KEY`.

Skills jurídicas (`docs/skills`) entram no prompt do chat por `src/lib/skills`; `pnpm skills:generate` recompila o texto.

A revisão de Word com controle de alterações usa o MCP `legal-dxe` do z.ai com `ZAI_API_KEY` (a chave padrão, não a do Coding Plan). Vazia, as ferramentas `k5_docx_*` respondem que a revisão não está configurada. O DOCX inteiro é enviado ao serviço do z.ai.

`k5_legislation_lookup` identifica normas federais pelo resolvedor de URN do LexML, sem chave: devolve nome, ementa e links oficiais, não o texto dos artigos.
O microfone do composer grava, mostra o nível do áudio e, ao parar, envia a gravação para
`/api/chat/transcribe`; a transcrição vira a mensagem da pessoa. A tarefa `transcription.voice_note`
decide o modelo: sem atribuição, segue o provider do Agente (`gpt-4o-mini-transcribe` numa conexão
OpenAI, o próprio áudio no Gemini, microfone desligado nos demais). Áudio anexado a uma mensagem
também passa por essa tarefa antes do envio; o modelo da conversa nunca recebe o áudio, e com a
transcrição desativada ou indisponível o envio é recusado. O áudio não é guardado.
O Sig tem uma memória de trabalho por pessoa e escritório (Mastra Memory, tabelas `mastra_*` da
migração 0023, sem criar tabelas em tempo de execução). O modelo decide quais preferências, correções e aprendizados guardar e os considera nas conversas seguintes. `k5_memory_get` mostra e `k5_memory_clear`
apaga a memória (`/api/agent/memory`). O histórico das conversas continua só em `ai_conversation`.
Com `HONCHO_API_KEY`, o Sig também aprende com essa memória (`src/lib/honcho-memory.ts`, migração 0066).
Depois de cada turno, as linhas novas da memória de trabalho vão para o Honcho, por uma outbox com reconciliação por `event_id`; documentos, anexos, resultados de ferramentas e
a conversa não são enviados. Antes da resposta, o Sig lê o que o Honcho concluiu (até 1,5 s; sem
resposta, segue sem) e inclui os aprendizados no contexto do agente. `k5_memory_clear` também troca a geração da memória
e pede a exclusão do workspace antigo; excluir uma conversa pede a exclusão da sessão dela. O cron e os turnos seguintes reenviam o que ficou pendente. Sem a chave, nada é enviado e vale só a memória de trabalho.
O chat entrega os resultados das ferramentas ao modelo sem classificador de injeção, sem ocultação
de conteúdo e sem bloqueio de consultas repetidas. O modelo decide o conteúdo e as ações; a duração
da execução e os limites técnicos dos serviços continuam controlados pelo runtime.
Rotas autenticadas ficam em `/api/agenda/[resource]/[operation]`;
escritas verificam origem e acesso. Chaves de idempotência evitam criação duplicada em
repetições, inclusive simultâneas. `k5_ui_open_resource` abre no canvas do escritório um caso, uma página do
Sig, um arquivo do Cofre, um cliente, uma atividade ou um módulo pelo nome (`packages/contracts/src/canvas-protocol.ts`).
O botão **Atualizar** recarrega alterações realizadas pelo agente ou por outro integrante.

Escopo e próximas etapas: [plano de Tarefas e Agenda](../../docs/plano-tarefas-agenda.md).

## CLIProxyAPI e conversas simultâneas

Em **Administração → IA → Conexões**, o administrador pode cadastrar **CLIProxyAPI (Signum)**
com uma chave própria desse serviço. A conexão usa exclusivamente `https://api.lume.software/v1`
pela API Responses. A chave fica cifrada no banco e não volta ao navegador. Redirecionamentos
do endpoint são recusados. Ao trocar de ou para esse provider, informe uma chave nova.

Escolha a conexão explicitamente em **Modelos por tarefa**. Criar ou editar uma conexão
CLIProxyAPI não altera o padrão nem as atribuições existentes. O catálogo inclui `gpt-6-luna`
e `gpt-6.1-sol`. Tarefas de documentos preservam o provider fixado quando entraram na fila.
OpenAI direta continua usando sua conexão e credencial próprias.

A busca web do proxy usa a ferramenta nativa do SDK OpenAI, com fontes na resposta.
As chamadas usam `store: false`, pois o serviço não conserva os itens de resposta que
o SDK referenciaria nos próximos passos de uma chamada com ferramentas.
Imagens estão habilitadas somente em `gpt-6-luna`, verificado com uma requisição real.
Outros modelos do proxy não recebem imagens. PDF direto, áudio, transcrição e embeddings
não estão habilitados no proxy, mesmo quando o administrador digita outro ID de modelo.
Textos já extraídos do Cofre continuam disponíveis. Mantenha embeddings e transcrição
em conexões compatíveis com essas funções.

Cada pessoa pode manter até três respostas do Sig em execução, somando chat e
**Delegar ao Sig**, qualquer que seja o provider. A quarta recebe HTTP 429 antes de
guardar uma pergunta ou alterar a tarefa. Outra mensagem na mesma conversa recebe 409.
Concluir, parar ou falhar libera a vaga. Depois de uma queda do executor, a vaga expira
em até cinco minutos. Uma execução antiga não pode substituir o histórico nem liberar
a vaga de uma execução mais nova. O número de conversas salvas continua ilimitado.

O servidor deriva um `Session-Id` opaco por escritório, pessoa e conversa. Ele permanece
estável entre turnos e não contém o identificador da sessão de login. O histórico continua
na Signum, sem depender de um histórico local do Codex.

Os testes de contrato e concorrência rodam sem uma chave externa. A [receita verify-lume](../../.agents/skills/verify-lume/features/cliproxyapi.md) descreve
a configuração isolada, as evidências e os limites da prova local.

## Processos e modelos de petição

**Processos** (`/app/publications`) busca publicações do DJEN por OAB/UF e
permite acompanhamento recorrente pelo processador judicial existente. A consulta usa a
API pública oficial, sem fornecedor pago. Busca avulsa e acompanhamento são ações separadas.
Não há descoberta de carteira histórica, andamentos completos nem cálculo de prazos.

**Modelos de petição** (`/app/petition-models`) reúne bases originais e modelos pessoais
versionados. Usar um modelo cria uma cópia privada no editor, preservando o fluxo de
exportação e timbrado. A biblioteca não consome IA para criar essa cópia.

Configuração, limites e operação estão em [Publicações DJEN e modelos](../../docs/publicacoes-djen-e-modelos.md).

## IA e documentos

O plano está em [`docs/plano-ia-mvp.md`](../../docs/plano-ia-mvp.md).

Alterações de documentos que ainda não foram salvas permanecem na memória da sessão
ao navegar dentro do aplicativo, inclusive com Voltar/Avançar. O menu tenta salvar
antes de sair do editor; falhas oferecem **Tentar salvar novamente**. Trocar de
escritório exige salvar os documentos pendentes. Sair tenta salvar; se falhar, a pessoa
escolhe continuar editando ou descartar os rascunhos e encerrar todas as sessões. Recarregar ou fechar o
aplicativo continua exigindo salvar antes: rascunhos privados não são gravados no navegador.

- **Administração:** módulo `/app/admin`, visível só para administradores da plataforma, com
  as abas Feedback, Clientes, Financeiro, IA, Execuções, Credenciais e Auditoria. A aba Auditoria
  (`/app/admin/audit`) lista `platform_audit_log`, com filtros por grupo de ação e por escritório. A aba IA (`/app/admin/ai`) configura uma vez,
  para todos os escritórios, as conexões de IA da plataforma (OpenAI, Anthropic, Google,
  DeepSeek, Inception, OpenRouter, AI Gateway e CLIProxyAPI) e a TypeSafe. Em **Modelos por tarefa** o
  administrador escolhe conexão, modelo e esforço de raciocínio por grupo (Agente, Redação
  jurídica, Extração de documentos, Resumo e texto curto, Classificação e segurança, Transcrição)
  e, quando precisar, por tarefa; o catálogo fica em `src/lib/ai-tasks.ts` e a resolução em
  `src/lib/ai-assignments-core.ts` (migração 0030). Sem escolha própria, a tarefa segue o grupo e
  o grupo segue o pai; modelo e esforço são herdados separadamente, e um esforço escolhido para um
  provider não passa para outro. Uma conexão escolhida que foi desativada ou excluída interrompe a
  tarefa com o motivo, sem trocar de provider sozinha. Cronologias e minutas fixam os modelos ao
  entrar na fila (`ai_run.model_plan`); a conexão de uma tarefa na fila não pode ser excluída nem
  mudar de provider. Cada chamada grava em `ai_usage` a tarefa, o esforço, a origem do modelo e do
  esforço, a duração, a classe de erro e sinais de qualidade (como citações sem trecho literal na
  cronologia). O modelo de embeddings continua na conexão, e trocá-lo reindexa o Cofre de todos os
  escritórios.
  O agente do chat não redige o texto dos documentos: `k5_artifacts_draft` e `k5_artifacts_revise`
  recebem o pedido e o material consultado e chamam a tarefa `drafting.document` (Redação jurídica),
  que não vê a conversa. `k5_artifacts_create`, `k5_artifacts_edit` e `k5_artifacts_update` gravam
  texto pronto e não são ferramentas do agente; a confirmação de uma alteração proposta ainda
  executa `k5_artifacts_edit`. Resumos de e-mail pedidos no chat usam `k5_gmail_summarize`, as
  tarefas `summary.email_*` da caixa de entrada.
  A migração 0022 adotou as conexões do escritório configurado por último; as conexões antigas
  por escritório ficam guardadas, mas não são mais lidas. Clientes é a lista de escritórios.
  O roteador do Mastra resolve endpoint e protocolo do provedor. O usuário do escritório não
  escolhe nem vê o modelo no chat. O acesso à configuração vem da
  tabela `platform_admin`, independente do papel no escritório, e só é concedido pela linha
  de comando: `pnpm platform:admin grant --email usuario@exemplo.com` (`revoke` retira).
  Chaves ficam cifradas com AES-256-GCM e nunca voltam ao navegador; operações são auditadas.
  Só providers que aceitam esforço o recebem (OpenAI e CLIProxyAPI); os demais usam o próprio padrão. A
  migração 0030 manteve o esforço de antes: `xhigh` no Agente, na Redação e na Extração, `medium`
  no panorama de e-mails, `low` nas respostas rápidas e na guarda contra injeção. O modelo
  escolhido precisa aceitar o esforço; o botão **Testar** confere a combinação.
- **Rotação da chave mestra:** siga os comentários de `.env.example` e execute
  `pnpm platform:admin rotate-key --email <administrador da plataforma>`.
- **Cofre (`/app/vault`):** casos e biblioteca; PDF (com OCR), DOCX, EML, XLSX, CSV e TXT
  com referências estáveis por página, parágrafo, mensagem ou célula.
  Cada arquivo pode ter até 100 MB. A interface envia o arquivo no corpo da solicitação, com
  `x-k5-file-name` codificado por `encodeURIComponent` e os metadados em `x-k5-upload-scope`,
  `x-k5-upload-caseid` e `x-k5-upload-folderid`. Isso evita acrescentar multipart ao limite de
  100 MB da Cloudflare. As rotas de upload também aceitam multipart para clientes existentes.
  O binding R2 recebe o File sem cópia em ArrayBuffer e transmite downloads como stream.
  A biblioteca e cada nível de pasta exibem 50 arquivos por página, com Anterior/Próxima e o total.
  `/api/vault/documents` e `k5_vault_list_documents` aceitam `limit` (1–50) e `offset` (a partir de 0)
  e devolvem `{ documents, total }`, respeitando os mesmos filtros e permissões. A ordem é
  criação decrescente, com o ID como desempate; alterações concorrentes podem deslocar páginas.
  Os seletores de anexos, e-mail e versões do Drive percorrem automaticamente as páginas de 50
  até cobrir o total; uma falha permite repetir a consulta sem perder as opções já carregadas.
- **Anexos da petição:** na aba **Anexos** do caso, a pessoa escolhe o PDF digitalizado com todos
  os documentos (já lido pelo OCR) e a petição (arquivo do caso ou texto colado). O modelo da tarefa
  `extraction.annex_plan` propõe os documentos e as páginas; o código ordena pela primeira citação na petição
  e deixa desmarcados os não citados. Depois da revisão, `pdf-lib` recorta os intervalos e salva
  cada anexo numa nova pasta do caso, numerado e sem acentos (`01_procuracao.pdf`). Nada é gerado
  sem confirmação; o Sig usa as mesmas capacidades (`k5_vault_plan_annexes`, `k5_vault_generate_annexes`).
- **Sig (`/app/agents`):** conversa com histórico por usuário. O botão **+** envia documentos
  e imagens privados para a conversa, com prévia, remoção antes do envio e acesso no histórico.
  Aceita até seis anexos por mensagem, escolhidos de uma vez, com documentos de até 25 MB e imagens de até 10 MB. Eles não criam documentos no Cofre.
  **Fontes** seleciona arquivos existentes do Cofre e referências do caso. Cronologia e minuta rodam como tarefas duráveis e abrem no
  editor em `/app/documents/[id]`, com exportação PDF e DOCX no timbrado do modelo.
- **Câmera:** **+ → Tirar foto** abre a câmera do dispositivo após a permissão do navegador,
  permite conferir ou repetir a foto e a anexa à mensagem. Exige HTTPS (ou localhost) e um
  modelo com visão. A alternativa **Escolher foto** permanece disponível quando a câmera
  não pode ser aberta. Para listas fotografadas, o Sig prepara uma sugestão de Agenda por
  item solicitado; a pessoa confere os campos e salva na Agenda.
- **Worker:** processamento de documentos, cronologias e minutas roda fora da requisição.
  Em outro terminal, execute `pnpm worker` na raiz. Sem ele, os itens ficam na fila.
- **TypeSafe/Jev:** uma única conexão da plataforma atende todos os escritórios; configure-a
  em `/app/admin/ai`. O custo é da plataforma e a reserva diária de tokens soma todos os
  escritórios. Enquanto nenhuma conexão da plataforma for salva, a primeira leitura adota a
  conexão de escritório mais recente que tenha chave (bancos migrados ou importados continuam
  funcionando sem redigitar a chave). Reranking do Cofre e da Pesquisa, avaliação de pertinência,
  verificação documental, sugestões da Agenda e triagem de feedback possuem modos independentes:
  desligado, avaliar sem aplicar e ativado. A triagem de feedback começa ativada; as demais, desligadas.
  A chave usa a mesma cifra/rotação das demais conexões; não existe chave global
  de produção em variável de ambiente. Jev não é um modelo de conversa do Sig.
  A verificação documental roda no worker e nunca aprova uma minuta automaticamente.
  Veja [operação e validação TypeSafe](../../docs/typesafe-implementacao.md).
- **Feedback:** o ícone de inseto ao lado de Instalar abre um diálogo para qualquer papel do
  escritório: problema ou melhoria, onde aconteceu (pré-selecionado pela tela atual), o texto e uma
  imagem opcional (até 5 MB). O que a pessoa escolheu fica guardado à parte e serve de pista ao
  worker, que classifica cada relato com o TypeSafe (tipo, módulo, gravidade de problemas,
  relevância de melhorias, sinais de segurança e de dados pessoais); a prioridade é calculada em
  código e a confiança baixa marca o ticket para revisão. Sem TypeSafe, o ticket chega com o tipo e o
  módulo informados. A fila fica em `/app/admin/feedback`, ordenada por prioridade e impacto;
  resolver um ticket notifica o autor, que vê a resposta em "Seus relatos", no mesmo diálogo. Correções manuais nunca apagam a resposta do modelo.
- **Infraestrutura judicial (fundação):** vínculo de processos, coleta de publicações,
  proveniência e caixa interna de eventos. A coleta roda em um worker próprio,
  `pnpm judicial:worker`, separado do worker de documentos porque OCR e coleta competem por
  recursos diferentes. Nenhuma fonte contata um tribunal antes de ser habilitada por um
  operador; veja [a nota de implementação](../../docs/infra-judicial-implementacao.md).

## Exemplos privados de avaliação

Em **Enviar feedback → Avaliar a Signum**, a pessoa confere candidatos coletados no uso normal:
pedidos de conversas concluídas, correções de datas no editor de cronologias e julgados que ela
adicionou manualmente a um caso. Uma edição ou seleção é uma pista; só a conferência explícita
entra no JSON de exemplos aprovados. Conferir uma preferência não altera a memória da conversa.

Os exemplos pertencem à pessoa e ao escritório atual. A coleta guarda referências, versões e
hashes, sem copiar o texto original. A lista, a conferência e a exportação revalidam a sessão e o
acesso às fontes; mensagens alteradas e fontes removidas ou inacessíveis deixam de aparecer.
Excluir o documento ou a conversa remove seus exemplos. Esquecer a memória também apaga os
exemplos de memória. Falhas da coleta não desfazem uma edição, seleção ou resposta concluída.

A fila conserva até 250 candidatos sem conferência por tipo e mostra até 150 exemplos, priorizando
os pendentes. O arquivo exportado contém apenas as conferências aprovadas, com as fontes e suas
versões, o modelo solicitado, a versão das perguntas e uma divisão estável entre desenvolvimento
e validação por conversa/documento ou questão e fatos da pesquisa. Julgados da mesma pesquisa
ficam no mesmo grupo. Entradas repetidas são deduplicadas;
respostas contraditórias ficam fora do arquivo e são contabilizadas. O conjunto é privado, e a
exportação não envia conteúdo a provedores nem inicia treinamento automático.

## Pesquisa de jurisprudência

`/app/research` consulta o acervo por tema, identificador exato ou peça salva no Cofre/editor. A
pesquisa documental prepara até três questões para revisão e confirma a recuperação em uma
ação. O worker `pnpm worker` processa planejamento e comparação; configure a tarefa
`extraction.research_questions` em IA da plataforma. Sem modelo ou créditos, a operação registra
falha explícita. Mais detalhes, limites e validações ficam na
[nota de implementação documental](../../docs/jurisprudencia-lume-2026-10-13/implementacao.md).

A busca por tema pode solicitar páginas da fonte TJDFT
quando uma instalação apta estiver habilitada. A pesquisa, os jobs e o perfil do caso pertencem
ao escritório e ao usuário; julgados e materiais oficiais admitidos formam o acervo público
compartilhado. O advogado lê o acervo e pode iniciar coleta,
avaliar pertinência e vincular versões de material a casos. A busca pelo tema no STJ usa os
recursos já ingeridos no acervo; ela não consulta o CKAN a cada pesquisa de usuário.

Em desenvolvimento local, rode `pnpm db:setup`, `pnpm judicial:worker` para consultas e downloads,
e `pnpm worker` para extrair PDFs, OCR e avaliar materiais. O worker judicial também atende o DJEN;
nenhuma instalação nova acessa a rede só por estar cadastrada. O operador registra uma ficha
com as condições de consulta, cache e redistribuição, habilita a instalação e só depois libera
`--live` quando as condições necessárias estiverem documentadas. Documentos e envio à IA têm
permissões próprias. Sem fonte temática habilitada, a tela mostra os resultados conhecidos do
acervo e informa que a consulta externa não ocorreu.

```sh
pnpm judicial:admin register --file db/sources/tjdft.example.json
pnpm judicial:admin list
# Após documentar as condições de uso na ficha e registrá-la novamente:
pnpm judicial:admin enable <id> --live
pnpm judicial:worker
pnpm worker
```

Para o STJ, o operador descobre recursos CKAN e escolhe explicitamente cada recurso a ingerir:

```sh
pnpm judicial:admin register --file db/sources/stj-ckan.example.json
# Após documentar as condições de uso na ficha e registrá-la novamente:
pnpm judicial:admin enable <id> --live
pnpm judicial:admin stj-discover <id> --dataset espelhos-de-acordaos-segunda-turma --email <admin-da-plataforma>
pnpm judicial:admin stj-enqueue <id> --dataset <slug> --resource <UUID CKAN> --email <admin-da-plataforma>
pnpm judicial:worker
```

Espelho e inteiro teor STJ só são associados mediante evidência explícita:

```sh
pnpm judicial:admin stj-link <id> --mirror-id <ID-nativo> --document-id <SeqDocumento> --evidence <URL-oficial> --note <justificativa> --email <admin-da-plataforma>
```

Os recursos têm limite
de 50 MB e ingestão em lotes com checkpoint. Arquivos originais, hashes e versões ficam em
`RESEARCH_STORAGE_PATH`; no Docker, `web`, `worker` e `judicial-worker` compartilham
`/data/research-objects` e o mesmo PostgreSQL. Na Cloudflare, originais da Pesquisa usam o bucket R2 `VAULT`, com prefixo `research/`. O comando `docker compose down` preserva o volume.
`stj-enqueue ... --force` permite reprocessar um recurso de mesmo hash após registrar um vínculo;
nenhum vínculo entre espelho e inteiro teor é inferido pelo número do processo.
Para regras de fonte, limites, aceite e lacunas do piloto, veja
[o plano da Pesquisa](../../docs/plano-pesquisa-jurisprudencia.md).

## PWA e temas

O seletor **Tema** oferece **Sistema**, **Claro** e **Escuro** na tela de acesso,
no rodapé da sidebar, em **Mais** no celular e no cabeçalho da plataforma.
A escolha fica neste navegador e acompanha as outras abas; **Sistema** segue as
mudanças de aparência do dispositivo. A preferência é aplicada antes da hidratação.

Use **Instalar Signum** para instalar em navegadores compatíveis. No iPhone/iPad, use
Safari → Compartilhar → Adicionar à Tela de Início. O manifesto define abertura em
janela própria, ícones normais/maskable e atalhos para Sig, Cofre e Agenda.
Instalação e service worker exigem HTTPS em produção (localhost funciona para testes).

O service worker é registrado somente no build de produção. O build gera
`public/sw.js` a partir de `scripts/service-worker.js`, com uma versão nova a cada
build; o Turborepo restaura esse arquivo junto com os demais artefatos. Não edite
o arquivo gerado. Para recriar os ícones a partir da marca vetorial, execute
`pnpm --filter @k5/web exec tsx scripts/generate-pwa-icons.ts` na raiz.

O cache contém somente recursos públicos: tela offline, ícones e arquivos estáticos
do Next.js. Páginas autenticadas, respostas RSC, APIs, documentos e operações de
escrita não são armazenados nem repetidos em segundo plano. Sem conexão, uma página
já aberta mostra um aviso; uma nova navegação completa mostra **Você está sem conexão**
com **Tentar novamente**. Trabalhar com os dados do escritório exige internet.
Notificações usam o mesmo service worker e nunca armazenam dados do escritório no Cache Storage.
O payload exibido na tela bloqueada é genérico; abrir o aviso volta ao servidor para revalidar a
sessão, o destinatário e o acesso ao registro de origem.

## Notificações

`/app/notifications` oferece uma caixa pessoal, leitura independente por integrante, preferências,
horário de silêncio e adesão Web Push por dispositivo. A caixa funciona sem permissão de push.
Alterações relevantes da Agenda são gravadas na mesma operação atômica da atividade; lembretes de
tarefas usam 09:00 da data civil no fuso salvo, e reuniões usam 30 minutos antes do instante UTC.

Em desenvolvimento ou Docker, rode `pnpm notifications:worker`. O processo aceita `--once` no
script do workspace web. Em Cloudflare, `wrangler.notifications.jsonc` define um Worker separado,
Cron por minuto e Queue; os secrets VAPID devem ser configurados nesse Worker. O banco continua a
fonte de verdade, e o Cron recupera dicas de fila perdidas. A entrega aceita pelo provedor não
significa exibição nem leitura e não substitui o acompanhamento de prazos.

Uma nova versão aguarda a ação **Atualizar agora**. Salve alterações antes de aceitar;
outras abas não são recarregadas automaticamente. Os caches de versões anteriores
são preservados enquanto houver clientes abertos, e arquivos estáticos com hash
podem ser lidos desses caches mesmo se já tiverem saído do servidor. A limpeza ocorre
somente em uma ativação sem clientes; não há limite por idade ou quantidade de versões
que possa interromper uma aba antiga. A tela offline e os ícones usam a versão atual.
Recursos nunca armazenados ainda dependem do servidor e da retenção dos arquivos no deploy.
O servidor entrega `/sw.js` sem
cache HTTP. Preserve esse comportamento no proxy/CDN.

Para validar, rode `pnpm db:setup`, `pnpm build` e `pnpm --filter @k5/web start`.
No navegador, confira Application → Manifest e Service Workers; após a primeira
visita online, simule modo offline e recarregue uma rota de `/app`. Confira que o
Cache Storage contém apenas recursos públicos e teste **Tentar novamente** ao reconectar.
O teste isolado `pnpm --filter @k5/web exec tsx scripts/verify-pwa-update.ts` inicia
um servidor temporário e verifica duas atualizações com abas abertas: remove os JS/CSS
antigos do servidor e confirma carregamento pelo cache, sem perder o formulário.

## Plano e pagamentos (Asaas)

Cada advogado administra a mensalidade do seu escritório em **Plano** (`/app/billing`).
O pagamento usa o [Asaas Checkout](https://docs.asaas.com/docs/checkout-asaas), a página
hospedada pelo Asaas: o avulso (um mês do plano, uso extra ou módulo) aceita PIX e cartão,
e a assinatura é recorrente no cartão. Quem paga preenche os dados na página do Asaas; o
A Signum não pede CPF/CNPJ. `POST /api/billing/checkout` abre o checkout e devolve a URL.
Um checkout pendente é reaproveitado por 30 minutos — o checkout expira em 60 minutos
(`minutesToExpire`), então o link reaproveitado tem sempre ao menos meia hora — inclusive
quando chegam pedidos simultâneos do mesmo escritório (lock transacional no PostgreSQL).
Cada pagamento confirmado soma um mês a `office_billing.paid_until`, a partir do fim do
prazo atual quando o plano ainda está ativo; um reembolso remove exatamente o mês daquele
pagamento. Depois do primeiro pagamento, o `customer` da cobrança fica em
`office_billing.asaas_customer_id` e os checkouts seguintes do escritório o reaproveitam.

### Teste grátis e acesso

O escritório funciona enquanto tem um mês pago (`paid_until`) ou está no teste grátis
(`src/lib/billing/plan-access.ts`). O teste é de 14 dias, sem cartão, e começa com o
escritório: vale `office.created_at` + 14 dias, uma vez por escritório. Os escritórios que
já existiam quando a regra chegou têm `office_billing.trial_ends_at`, gravado pela migração
`0137` com 14 dias a partir dela. Um mês pago durante o teste começa no pagamento, como
antes, porque traz junto o limite de uso do plano. Administradores da plataforma não são
bloqueados, como no limite de uso.

Sem mês pago e sem teste, o servidor recusa com 402 as rotas do escritório
(`apiWorkspace`, `apiPersonalWorkspace` e o Cofre). Continuam abertos `/api/billing/*`, o
perfil, as sessões, os termos, o onboarding e a exportação e a exclusão dos dados do
escritório. Na interface, o layout do escritório mostra a tela de plano no lugar do app:
assinar, pagar um mês, continuar um pagamento aberto, exportar os dados ou sair. Antes
disso, o layout relê no Asaas os pagamentos pendentes, então voltar de um checkout pago já
abre o app. Os dados do escritório ficam guardados; os workers de fundo (publicações,
notificações) não olham o plano.

O primeiro acesso mostra o teste e o plano na boas-vindas do tutorial. Em Plano, o próprio
advogado do escritório assina (`POST /api/billing/subscription`, checkout recorrente no
cartão) e cancela (`DELETE /api/billing/subscription`), com o mesmo registro auditado
das ações da plataforma. Cancelar preserva o prazo já pago.

A confirmação chega por dois caminhos, e o mês é creditado uma única vez. O webhook
`POST /api/billing/webhook` só aponta o que mudou: a Signum relê a cobrança
(`GET /payments/{id}`) ou a assinatura antes de creditar ou estornar, confere se o valor
pago bate com o da cobrança e se o ambiente bate com o da linha, e ignora cobranças que
não são da Signum. A própria página Plano faz a mesma conciliação ao abrir
(`syncPendingCheckouts`), inclusive das renovações sem webhook. Por isso o fluxo também
funciona localmente, onde nenhum webhook chega: basta voltar a `/app/billing` depois de
pagar para a baixa acontecer pela releitura. Passado `expires_at` sem cobrança paga, a
cobrança vira `EXPIRED`, qualquer que seja a idade.

Configure `BILLING_ASAAS_API_KEY` (o prefixo define o ambiente: `$aact_prod_` cobra em
produção, `$aact_hmlg_` usa o sandbox; outro prefixo desativa os pagamentos),
`BILLING_ASAAS_WEBHOOK_TOKEN` (32 a 255 caracteres) e, se quiser,
`BILLING_PLAN_PRICE_CENTS` (padrão R$ 199,00; é o valor do item do checkout e mudar o
preço afeta somente checkouts novos). A conta Asaas da Lume Labs precisa ter uma chave
Pix cadastrada, senão o checkout com PIX é recusado. Com `NODE_ENV=production`, uma chave
de sandbox só vale com `BILLING_ALLOW_SANDBOX=true` (só para homologação); sem isso, o
cartão de teste nunca libera nada na produção por engano. Cadastre o webhook na conta com
`pnpm --filter @k5/web billing:webhook`: o script cadastra ou atualiza, de forma
idempotente, o webhook "Signum — Plano" em `<BETTER_AUTH_URL>/api/billing/webhook`, com
`sendType: SEQUENTIALLY` e os eventos de [checkout](https://docs.asaas.com/docs/eventos-para-checkout),
de [cobrança](https://docs.asaas.com/docs/webhook-para-cobrancas) e de
[assinatura](https://docs.asaas.com/docs/eventos-para-assinaturas). A entrega autentica
pelo header `asaas-access-token`, é at least once e o `id` do evento identifica a entrega.
`BILLING_ASAAS_RETURN_BASE_URL` é a base HTTPS pública dos retornos do pagador
(`successUrl`, `cancelUrl`, `expiredUrl`); vazia, vale `BETTER_AUTH_URL`. O Asaas recusa
URLs `http://localhost`, então abrir pagamentos num ambiente local exige uma URL pública
(por exemplo, um túnel temporário) nessa variável.

Sem chave configurada, a página Plano mostra os pagamentos como não configurados. A
produção cobra pelo Asaas desde 05/11/2026, com a conta da Lume Labs; a validação antiga,
com a AbacatePay em Dev mode, está registrada como histórico em
[validação AbacatePay](../../docs/validacao-abacatepay.md).

### Administração financeira

`/app/admin/finance` reúne somente cobranças criadas pela Signum, com filtros de cliente, período,
situação e ambiente (Teste ou Produção). Os totais são brutos, antes das taxas,
e o valor após reembolsos não representa saldo disponível no Asaas. A lista de Clientes abre
`/app/admin/clients/[officeId]`, com histórico paginado, comprovantes, assinaturas e ações auditadas.

Além do próprio escritório, administradores **da plataforma** podem gerar/copiar um link avulso ou de assinatura mensal,
reembolsar integralmente qualquer pagamento pago do Asaas — inclusive cobranças de
assinatura, que o Asaas permite [estornar](https://docs.asaas.com/reference/estornar-cobranca) —,
atualizar as cobranças e cancelar uma assinatura ativa. As mutações verificam sessão, papel de plataforma, origem e vínculo do recurso
com o escritório. O responsável selecionado precisa ser o advogado dono daquele escritório;
o cliente do Asaas já conhecido do escritório é reutilizado. Não há envio automático de mensagens.

A assinatura é um checkout recorrente no cartão, com `cycle: MONTHLY` e primeira cobrança
no dia. Só fica ativa após a adesão do cliente. Não se abre outro link enquanto houver assinatura
ativa ou aguardando adesão. O cancelamento apaga a assinatura no Asaas
(`DELETE /subscriptions/{id}`) e preserva o prazo pago; retomar requer nova adesão.
Cada cobrança paga da assinatura credita um mês; as renovações viram linhas próprias, com
o link da fatura quando ainda não pagas. Cobranças antigas da AbacatePay aparecem no
histórico, mas não oferecem reembolso (`refundable` exige cobrança do Asaas com
`payment_id`). Solicitações de reembolso/cancelamento são gravadas antes do envio;
em caso de timeout, o botão de atualização consulta o resultado sem repetir a operação.

Se a resposta da criação de um checkout se perder, a reserva é liberada na hora
(`FAILED`) e o escritório pode tentar de novo: sem consulta de checkout no Asaas, um
checkout cuja resposta se perdeu não tem link conhecido, então ninguém consegue pagá-lo,
e ele expira sozinho. Pedidos de reembolso/cancelamento gravados, mas ainda não
despachados, são retomados ao atualizar. Depois da marca de despacho, a Signum somente
consulta o resultado. Se uma ação continuar em "Aguardando confirmação", confira o ID da
cobrança/assinatura no painel do Asaas antes de qualquer ação manual; após confirmação no
provedor, atualize novamente na Signum. Não apague registros de auditoria nem libere uma
tentativa incerta por tempo decorrido. Um cancelamento necessário pode ser concluído no
painel do provedor após conferir o estado; a atualização importará a confirmação.

Links de assinatura pendentes são consultados sem limite de idade e só substituídos
quando o provedor confirma expiração/cancelamento. Uma falha de consulta de uma ação não impede a
reconciliação das demais; erros internos de banco ou programação continuam sendo propagados.

### Uso e limite de uso

IA e OCR contam no limite de uso do escritório (`src/lib/billing/usage.ts`, migração
`0102_usage_limits.sql`, que substituiu os créditos de `0061_credits.sql`). Cada chamada de
modelo concluída é cobrada em `recordUsage`, na mesma transação que grava `ai_usage`, pelo custo
real no preço de tabela do provedor, em micro-dólares: entrada, cache lido e escrito, saída (com
raciocínio), contexto longo por chamada e buscas web. Chamadas que falham são registradas sem
cobrança. Cada página lida por OCR conta uma vez por documento e página. No limite, chat, tarefas
em segundo plano, transcrição e OCR são recusados (HTTP 402) com a data de renovação; a última
chamada pode passar um pouco do limite.

- Janelas: cada mês pago do plano (o período do checkout pago) é uma janela com
  `plan_usage_micro` (US$ 20). Fora de qualquer mês pago, o escritório tem uma única janela com
  `initial_usage_micro` (US$ 5) para experimentar. O uso zera na renovação do plano.
- Uso extra: +25%, +50% ou +100% do limite mensal, checkouts avulsos (`kind = 'CREDITS'`,
  `extra_usage_micro`) que somam ao limite da janela em que são pagos. O preço sai do custo em
  reais com margem (30%), imposto (6%), taxa de pagamento (3%) e dólar (R$ 5,50) de
  `usage_settings`. Um reembolso retira o uso extra; um mês reembolsado deixa de ser janela.
- Preços: `ai_model_price` guarda os preços oficiais por modelo (Opus 5.5, Sonnet 5.5 e Haiku 5.5
  incluídos); a linha `*` cobra modelos sem preço próprio pela tabela mais cara em uso. Ajuste os
  valores por SQL; não há tela.
- O que cada um vê: a pessoa vê só a barra (quanto do limite já usou e quando renova) em Perfil e
  em Plano, nunca valores. Administração → Clientes → escritório → Uso mostra a janela em dólares
  e adiciona uso extra com motivo, auditado e idempotente. Administradores da plataforma usam a IA
  sem contar no limite; o custo continua em `ai_usage`.

## Observabilidade (Sentry)

Erros de navegador, Next.js, Workers Cloudflare e filas Node são enviados ao projeto
`lume-wr/lume`; traces usam amostragem de 10%, exceto as respostas do chat (`invoke_agent Lume chat`),
sempre enviadas, com um span por etapa do modelo e por ferramenta, inclusive a busca do provedor.
Desenvolvimento/testes ficam desativados por padrão. Veja [configuração, privacidade, source maps
e verificação](../../docs/sentry.md).

O conteúdo desses turnos não vai ao Sentry. Entradas e saídas das ferramentas, fontes das buscas,
avaliações do Jev e erros ficam em `agent_trace` e `agent_trace_event` (migração 0025), por
escritório, apagados com a conversa e varridos pelo worker após 30 dias. Administradores da
plataforma os consultam em **Administração → Execuções** (`/app/admin/traces`), com o link para o
trace correspondente no Sentry.

## Verificação

```sh
pnpm --filter @k5/web test
pnpm --filter @k5/web lint
pnpm --filter @k5/web typecheck
pnpm --filter @k5/web build
pnpm --filter @k5/web build:vinext
```

O CI roda em jobs paralelos: lint e typecheck; `pnpm test`; o build do Next.js com um PostgreSQL
descartável; e o build Cloudflare/vinext, que usa a configuração de Workers e não publica uma
versão nem provisiona recursos.

Os testes usam os endpoints reais do Better Auth e PostgreSQL com esquemas isolados para validar
autorização da plataforma, isolamento de credenciais, histórico de conversas, cronologia,
exportação DOCX, cadastro, senha, duplicidade, isolamento de escritórios, tentativa de injetar papel,
expiração, renovação, cookies forjados, logout global, origem e limite de tentativas.

O comando de produção é `pnpm --filter @k5/web start`, após setup e build.
A UI usa Inter e Newsreader, baixadas por `next/font/google` durante o build e
servidas pela própria aplicação. A variante itálica da Newsreader só é carregada
pelo navegador quando usada; as variantes normais recebem preload.

Os scripts em `scripts/` que ainda usam a biblioteca `playwright` não são testes: gravam o
tutorial (`record-tutorial.ts`, `tutorial-*.ts`, `record-system-live.ts`), conferem ambientes
publicados (`verify-sentry-browser.ts`, `verify-monitoring-browser.ts`) e reproduzem a
atualização do service worker com várias abas (`verify-pwa-update.ts`).

## Visão geral e validação de interface

O Início reúne tarefas pendentes até hoje, próximas reuniões, clientes ativos, casos e conversas pessoais. Permite concluir tarefas e abrir os formulários existentes. Calendário (`/app/calendar`) aceita `?view=tasks` e abre na agenda; Escritório (`/app/office`) aceita `?view=associates` e `?view=activity` e abre em Clientes. `action=new` abre o cadastro correspondente para quem pode editar. Clientes têm uma página própria em `/app/office/clients/[id]`, e tarefas em `/app/calendar/tasks/[id]`.


## Kanban e delegação de tarefas

Em Calendário → Tarefas, alterne entre Lista e Kanban. O quadro reúne todas as tarefas dos filtros selecionados em A fazer, Em andamento, Concluídas e Canceladas. Cada cartão tem uma alça, "Arrastar <título>", para mover a tarefa de coluna: arraste com o mouse ou o dedo, ou, pelo teclado, foque a alça e use Espaço ou Enter para pegar, as setas para a esquerda e para a direita para escolher a coluna, Espaço ou Enter para soltar e Esc para cancelar. O cartão muda de coluna na hora e cada tarefa é salva sozinha; se o salvamento falha, o cartão volta e um aviso explica o motivo, sem recarregar o quadro. Mover só altera a situação: a ordem dentro da coluna segue o prazo. O título do cartão abre a página da tarefa. `?layout=kanban` abre o quadro diretamente.

O advogado pode usar **Delegar ao Sig** em uma tarefa aberta. A ação cria uma conversa pessoal com título, observações, prazo e vínculos da tarefa, inicia o agente e coloca a tarefa em andamento. **Abrir sessão do Sig** retorna à mesma conversa. Cada usuário vê somente a própria conversa. A Agenda inicia em Manual; uma delegação feita no chat Manual conserva esse modo, inclusive nas respostas seguintes da conversa. Confirmar a delegação não confirma as ações que o Sig venha a propor.

Se o primeiro turno sofrer timeout ou uma falha transitória reconhecida, o Sig pode retomar uma vez, dentro do mesmo lease e com a sessão original ainda válida. A retomada usa o resultado parcial já registrado e só consulta fontes; não repete gravações, envios, cobranças ou confirmações. Se houver uma decisão pendente, pedido de parada, tarefa encerrada ou ação sem resultado comprovado, não há retomada automática. Confira ações incertas no destino. Uma resposta no chat não conclui por si só a tarefa. Reiniciar o servidor não dispara outra execução.

## Cache das opções inteligentes de email

Os panoramas por período e os resumos com sugestões de resposta são persistidos por conexão Google, geração de autorização e versão da análise. Cada pedido confere o conteúdo atual no Gmail. Sem mudanças, reutiliza a análise, inclusive depois de recarregar a página. Marcar como lido atualiza a apresentação sem chamar a IA.

Quando chegam mensagens, o panorama usa a análise anterior e somente as conversas novas ou alteradas. Conversas removidas da caixa ou do período saem das referências. O resumo individual usa o resumo anterior e as novas mensagens; remoções exigem reconstrução do resumo. Permanecem os limites de 30, 50 e 80 conversas para dia, semana e mês, e a indicação de resultados limitados. Uma solicitação simultânea recebe uma orientação para aguardar; falhas não substituem o último resultado salvo. A autorização é verificada antes de qualquer leitura do cache.


## Autonomia, revisão e organização de e-mails

A aba Revisão dos artefatos mostra um kanban com Para revisão, Em revisão e Revisado. Cada card
abre motivo, trecho, fontes e observações. A decisão persiste por versão; o resultado automático
continua disponível no detalhe. A migração 0103 adiciona o estado Em revisão sem alterar decisões anteriores.
O agente pode registrar apontamentos estruturados em `validationIssues` ao criar ou editar um artefato.
A composição de minutas e cronologias preserva o conteúdo do modelo e registra lacunas para revisão.

No Gmail, as opções são Resumo e Classificar. Resumo abre a escolha do período antes de chamar a IA.
`k5_gmail_classify_threads` consulta o Jev, `k5_gmail_summarize` faz o panorama ou o resumo de uma
conversa com o modelo de Resumo e `k5_gmail_modify_thread` arquiva, marca, move para a lixeira
ou restaura conversas. O modelo decide como usar a classificação. Operações ficam em `google_operation`
e resultados incertos são reconciliados antes de repetir uma escrita. Excluir move para a lixeira do Gmail.
Conexões anteriores continuam lendo e enviando, mas precisam reconectar para conceder `gmail.modify`
antes de organizar ou excluir mensagens. Veja [escopos do Gmail](https://developers.google.com/workspace/gmail/api/auth/scopes).
