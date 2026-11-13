# Declarações de dados para as lojas (T37)

Respostas para dois formulários: a **App Privacy** da App Store Connect e a **Data safety** do Google Play Console. Elas valem para o app nativo do Lume (`apps/mobile`, pacote `software.lume.app`), conforme o código da branch `feat/app-nativo` em 11/11/2026.

Os itens marcados com **[DECIDIR]** dependem do usuário. Os itens marcados com **[MUDA COM]** mudam quando outra tarefa for entregue. Nesse caso, atualize os dois formulários antes de enviar o build novo.

## 1. O que o app coleta e transmite

O app não guarda dados de negócio no aparelho. Ele chama o servidor do Lume (`https://lume.software`) e o servidor faz o resto. No aparelho ficam só:

- o cookie de sessão, no armazenamento seguro do sistema (`expo-secure-store`: Keychain no iPhone, Keystore no Android);
- os arquivos abertos ou anexados, no cache do app, até o sistema limpá-lo.

O app **não** tem SDK de anúncios, de análise ou de rastreamento. Ele não lê o ID de publicidade (IDFA ou AAID), a agenda de contatos do aparelho, a localização nem o microfone. O `app.json` define `microphonePermission: false`, e o app não usa `/api/chat/transcribe`.

| Dado | Onde aparece no app | Finalidade | Ligado à pessoa | Rastreamento | Terceiros que recebem | Criptografado em trânsito |
|---|---|---|---|---|---|---|
| Nome e e-mail da conta | `entrar.tsx`, Perfil, `/api/auth`, `/api/profile` | Login, conta, identificação nas áreas do escritório | Sim | Não | Nenhum. Os dados ficam no banco (PlanetScale) e na infraestrutura (Cloudflare) | Sim, HTTPS |
| Perfil profissional: foto, atuação, número da OAB, cidade e o texto "Sobre" (todos opcionais) | Perfil → Sobre você (`components/profile/about-section.tsx`, `PATCH /api/profile`), desde 13/11/2026. A foto é escolhida nas fotos do aparelho, reduzida a 256 px no próprio aparelho e enviada a `POST /api/profile/avatar`; pode ser removida no mesmo lugar | Apresentar a pessoa a quem pesquisa o e-mail dela para convidá-la a um caso ou como associada | Sim | Não | Nenhum | Sim |
| ID da conta e sessão (inclui IP e navegador/aparelho que o better-auth grava na sessão) | `lib/auth.ts`, `auth-core.ts` (`cf-connecting-ip`). Desde 13/11/2026, Perfil → Sessões e dispositivos lista as sessões abertas (aparelho, endereço mascarado e último uso, de `/api/session/devices`) e encerra as outras | Manter a sessão e proteger a conta | Sim | Não | Nenhum | Sim |
| Texto das conversas com o Lume | Aba Lume, `/api/chat` | Responder ao pedido | Sim | Não | Provedores de IA (OpenAI, Anthropic, Google e outros configurados, ver §5.3); Exa, se a pesquisa na web estiver ligada; Honcho, para as linhas da memória do assistente | Sim |
| Anexos: arquivos, fotos da galeria, fotos da câmera | `lib/pick-file.ts`, `/api/chat/attachments`, `/api/vault/documents` | Anexar à conversa ou ao caso, ler o conteúdo, fazer OCR e indexar para busca | Sim | Não | Provedores de IA, quando anexados à conversa ou consultados por ela | Sim |
| Trechos de documentos do Cofre e Documentos do Lume | `lib/document-passages.ts`, `documento/[id]`, editor | Responder com base no acervo, editar e versionar minutas | Sim | Não | Provedores de IA, quando a conversa consulta os trechos | Sim |
| Casos, clientes (nome, e-mail, telefone, CPF/CNPJ), tarefas, compromissos, notas, comentários | Casos, Escritório, Agenda, `cliente-form`, `caso-form`, `agenda-form` | Gestão do escritório | Sim | Não | Provedores de IA, quando a conversa ou "Delegar ao Lume" usa esses dados | Sim |
| "Descrever ao Lume" e "Delegar ao Lume" (Agenda) | `agenda-descrever.tsx`, `tarefa/[id].tsx`, `components/agenda/task-board.tsx`, `/api/agenda/proposals/interpret`, `/api/agenda/delegate` | Transformar texto em compromisso ou tarefa; iniciar uma conversa sobre a tarefa | Sim | Não | Provedores de IA, depois do aviso de IA: o app mostra o aviso da conversa antes do primeiro envio e o servidor recusa as rotas sem o aceite (ver §5.1) | Sim |
| Mensagens entre pessoas do escritório e do Portal do cliente | Mensagens, `portal-thread.tsx` | Comunicação interna e com o cliente | Sim | Não | Nenhum. O cliente convidado recebe a mensagem como destinatário | Sim |
| E-mails do Gmail (ler, rascunhos, enviar) | Mensagens → E-mails, `lib/google.ts` | Ler e responder e-mails da conta Google conectada | Sim | Não | Google (a origem). Provedores de IA só se a pessoa pedir à conversa que use um e-mail | Sim |
| Eventos do Google Calendar | Agenda pessoal, `calendar-sync`, `events` | Ver e sincronizar a agenda | Sim | Não | Google (a origem) | Sim |
| Honorários, parcelas, propostas, cobranças | Honorários, `/api/honorarios`, `/api/asaas/charges` | Controle financeiro do escritório e emissão de cobrança | Sim | Não | Asaas, quando a pessoa emite a cobrança: nome, e-mail e CPF/CNPJ do cliente, valor e vencimento (`asaas/charges.ts`) | Sim |
| Consulta e acompanhamento de OAB, publicações | Processos, `/api/judicial/oab/*` | Encontrar e acompanhar publicações | Sim | Não | Fontes públicas dos tribunais, consultadas pelo servidor | Sim |
| Buscas no app (casos, menções, e-mails, OAB) | Campos de busca | Mostrar os resultados | Sim | Não | Google, na busca de e-mails | Sim |
| Registro de atividade do escritório (ações, com IP) | Escritório → Atividade, `/api/office/audit` | Auditoria e segurança | Sim | Não | Nenhum | Sim |
| Consumo de uso do Lume | `lib/usage-limit.ts` | Aplicar o limite mensal | Sim | Não | Nenhum | Sim |
| Token de push do aparelho, um identificador aleatório da instalação e o nome do aparelho | Só quando a pessoa toca em Ativar em Perfil → Notificações neste aparelho (`lib/push-device.ts`, rota `/api/notifications/devices`). Desativar ou sair da conta revoga o registro. Até existir um build com as credenciais da Apple e do Firebase (T29), nenhum token é emitido | Entregar notificações e listar os aparelhos da conta no site | Sim | Não | Apple (APNs) e Google (FCM). O servidor criptografa o token (`subscriptions.ts`) | Sim |
| Falhas do app | **Ainda não coletado.** O código está pronto (`lib/error-reporting.ts`), mas só envia quando o build tem `EXPO_PUBLIC_SENTRY_DSN` (ver §4) | Diagnóstico | Não | Não | Sentry, quando ligado | Sim |

Notas:

- **Expo/EAS** só gera e assina os builds. O app não tem `expo-updates` e o servidor não usa o Expo Push Service: ele envia direto para APNs e FCM. Nenhum dado de uso passa pela Expo. Por isso, a Expo não entra nas declarações.
- **Sentry no servidor** recebe erros das rotas que o app chama. O `observability/privacy.ts` remove usuário, IP, cookies e corpo da requisição, e desliga a inferência de IP. Esses dados não identificam a pessoa e não vêm do aparelho, por isso ficam fora de "Diagnóstico" nas duas lojas.
- **HTTPS**: o build de produção aponta para `https://lume.software`. Só um build de desenvolvimento com `EXPO_PUBLIC_LUME_URL` local usa HTTP.

### Exclusão

A pessoa pode pedir a exclusão da conta e do escritório no site, em **Perfil → Seus dados → Excluir conta** (`POST /api/office/deletion`). A exclusão é agendada para 7 dias depois e a operação a executa (`docs/exclusao-de-escritorio.md`). Também pode pedir pelo e-mail info@lume.software. A memória do assistente pode ser apagada pedindo ao Lume na conversa.

**O app leva a esse caminho.** O Perfil do app tem o item "Excluir conta", que abre essa página do site no navegador. O pedido, a senha e o cancelamento continuam no site (ver §5.2).

## 2. App Store Connect: App Privacy

Caminho: App Store Connect → o app → **App Privacy** → Get Started.

### 2.1 Coleta

**Do you or your third-party partners collect data from this app?** → **Yes, we collect data from this app**.

Para a Apple, "coletar" é transmitir o dado para fora do aparelho de forma que você ou um parceiro possa acessá-lo depois do tempo necessário para atender o pedido. Por isso, entram aqui os dados que o servidor guarda e os que vão aos provedores de IA.

### 2.2 Tipos de dados a marcar

Marque estes tipos:

| Categoria | Tipo | Marcar |
|---|---|---|
| Contact Info | Name | Sim |
| Contact Info | Email Address | Sim |
| Contact Info | Phone Number | Não. O app não pede o telefone da pessoa. O telefone de clientes entra em Other User Content |
| Contact Info | Physical Address, Other User Contact Info | Não |
| Health & Fitness | — | Não |
| Financial Info | Payment Info, Credit Info | Não. Não há compra no app; a assinatura é paga no site |
| Financial Info | Other Financial Info | Sim **[DECIDIR]**. Honorários e cobranças são dados do escritório, não renda da pessoa. Marcar é a opção conservadora e recomendada |
| Location | Precise, Coarse | Não. O IP não é usado para localizar a pessoa |
| Sensitive Info | — | Não. O app não pede dado sensível. Se um documento contiver dados sensíveis, isso fica em Other User Content |
| Contacts | — | Não. O app não lê a agenda de contatos do aparelho |
| User Content | Emails or Text Messages | Sim (Gmail, Mensagens, Portal do cliente) |
| User Content | Photos or Videos | Sim (câmera e galeria nos anexos) |
| User Content | Audio Data | Não **[MUDA COM]** a decisão sobre áudio da T43. Se o app passar a gravar áudio, marque Sim |
| User Content | Gameplay Content | Não |
| User Content | Customer Support | Não. O app não tem canal de suporte |
| User Content | Other User Content | Sim (conversas, documentos, casos, clientes, tarefas, notas, comentários) |
| Browsing History | — | Não |
| Search History | — | Sim |
| Identifiers | User ID | Sim |
| Identifiers | Device ID | Sim, a partir do build com push (T29): o token de push é enviado quando a pessoa ativa as notificações no Perfil. Vinculado à conta, sem rastreamento, finalidade App Functionality. Enquanto o build enviado à loja não tiver as credenciais de push, marque Não |
| Purchases | — | Não |
| Usage Data | Product Interaction | Sim (registro de atividade do escritório) |
| Usage Data | Advertising Data | Não |
| Usage Data | Other Usage Data | Sim (consumo para o limite mensal) |
| Diagnostics | Crash Data, Performance Data, Other Diagnostic Data | Não por enquanto **[MUDA COM]** T32. Ver §4 |
| Surroundings, Body | — | Não |
| Other Data | — | Não |

### 2.3 Respostas para cada tipo marcado

A Apple faz três perguntas para cada tipo: as finalidades, se o dado fica ligado à pessoa e se é usado para rastreamento.

| Tipo | Finalidades (marcar) | Linked to user? | Used for tracking? |
|---|---|---|---|
| Name | App Functionality | Yes | No |
| Email Address | App Functionality | Yes | No |
| Other Financial Info | App Functionality | Yes | No |
| Emails or Text Messages | App Functionality | Yes | No |
| Photos or Videos | App Functionality | Yes | No |
| Other User Content | App Functionality, Product Personalization | Yes | No |
| Search History | App Functionality | Yes | No |
| User ID | App Functionality | Yes | No |
| Product Interaction | App Functionality | Yes | No |
| Other Usage Data | App Functionality | Yes | No |

Por que essas finalidades:

- **Product Personalization** em Other User Content: a memória do assistente (Honcho) guarda preferências tiradas das conversas para personalizar respostas futuras. Esse é o único uso além do próprio recurso.
- Nenhum tipo tem **Analytics**, **Developer's Advertising or Marketing** nem **Third-Party Advertising**. Não há SDK de análise nem de anúncios. O registro de atividade e o consumo de uso servem ao produto e à segurança.
- **Tracking: No** em todos. O app não cruza dados com apps ou sites de outras empresas para publicidade e não fala com corretores de dados. Por isso, o app também não precisa do pedido de rastreamento (App Tracking Transparency).

### 2.4 Campos fora do questionário

| Campo | Resposta |
|---|---|
| Privacy Policy URL | `https://lume.software/politica-privacidade` |
| User Privacy Choices URL (opcional) | Deixe vazio, ou use `https://lume.software/app` se o caminho de exclusão for documentado (§5.2) |
| Vendedor (Seller) e nome do desenvolvedor | **[DECIDIR]** A política diz que o Lume é um serviço da WEB STAR STUDIO DESENVOLVIMENTO DE SOFTWARE LTDA, CNPJ 57.717.768/0001-06. A conta de desenvolvedor da Apple deve estar no nome dessa empresa, com D-U-N-S. Se outra empresa publicar o app, a política precisa citá-la |

## 3. Google Play Console: Data safety

Caminho: Play Console → o app → **Conteúdo do app** (App content) → **Segurança dos dados** (Data safety).

### 3.1 Coleta e segurança

| Pergunta | Resposta |
|---|---|
| Seu app coleta ou compartilha algum dos tipos de dados obrigatórios? | Sim |
| Todos os dados coletados são criptografados em trânsito? | Sim |
| Você oferece uma forma de os usuários pedirem a exclusão dos dados? | Sim |
| URL para pedir a exclusão da conta | **[DECIDIR]** Precisa ser uma página pública que explique como pedir. Sugestão: uma seção nova da política, por exemplo `https://lume.software/politica-privacidade#direitos`, que cite "Perfil → Seus dados → Excluir conta" e o e-mail info@lume.software (ver §5.2) |
| Login: o app permite criar conta? | Não. O app só entra numa conta criada no site. Confirme essa resposta se a tela de cadastro for para o app |

### 3.2 Compartilhamento: regra aplicada

Para o Google, transferir dados a um **prestador de serviço** que os processa em seu nome **não** é compartilhar. Também não é compartilhar o envio que a própria pessoa inicia, quando ela espera o envio (por exemplo, emitir cobrança no Asaas ou enviar um e-mail).

Os provedores de IA atuam como prestadores de serviço do Lume. A Honcho, porém, pode usar dados desidentificados para melhorar os próprios serviços (seção "inteligência-artificial" da política). Alguns provedores de IA também guardam dados para prevenir abuso.

**[DECIDIR]** Recomendação: marque **Compartilhado** nos tipos que vão à IA (mensagens, fotos, arquivos e outro conteúdo). É a resposta mais segura, porque é coerente com o aviso "Antes de usar o Lume". Se a revisão jurídica considerar todos os provedores como operadores, desmarque e anote o motivo.

### 3.3 Tipos de dados

Para cada tipo marcado, o formulário pergunta: coletado, compartilhado, processado só de forma temporária (efêmera), obrigatório ou opcional e as finalidades. Nenhum tipo abaixo é efêmero, porque o servidor guarda os dados.

| Categoria → tipo | Coletado | Compartilhado | Obrigatório? | Finalidades |
|---|---|---|---|---|
| Informações pessoais → Nome | Sim | Não | Obrigatório | Funcionalidade do app; Gerenciamento da conta |
| Informações pessoais → Endereço de e-mail | Sim | Não | Obrigatório | Funcionalidade do app; Gerenciamento da conta |
| Informações pessoais → IDs de usuário | Sim | Não | Obrigatório | Funcionalidade do app; Gerenciamento da conta; Prevenção de fraudes, segurança e compliance |
| Informações pessoais → Outras informações | Sim (dados de clientes: telefone, CPF/CNPJ) | Não (o envio ao Asaas é iniciado pela pessoa) | Opcional | Funcionalidade do app |
| Informações financeiras → Outras informações financeiras | Sim **[DECIDIR]**, como na Apple | Não | Opcional | Funcionalidade do app |
| Informações financeiras → Informações de pagamento do usuário, Histórico de compras | Não | — | — | — |
| Mensagens → E-mails | Sim | Sim **[DECIDIR §3.2]** (IA, quando a conversa lê o e-mail) | Opcional | Funcionalidade do app |
| Mensagens → Outras mensagens no app | Sim (conversas com o Lume, mensagens internas e do portal) | Sim **[DECIDIR §3.2]** | Opcional | Funcionalidade do app; Personalização |
| Mensagens → SMS ou MMS | Não | — | — | — |
| Fotos e vídeos → Fotos | Sim | Sim **[DECIDIR §3.2]** | Opcional | Funcionalidade do app |
| Fotos e vídeos → Vídeos | Não. O seletor aceita só imagens (`mediaTypes: ['images']`) | — | — | — |
| Arquivos de áudio | Não **[MUDA COM]** T43 (áudio) | — | — | — |
| Arquivos e documentos | Sim | Sim **[DECIDIR §3.2]** | Opcional | Funcionalidade do app |
| Agenda → Eventos da agenda | Sim (Agenda do Lume e Google Calendar) | Sim **[DECIDIR §3.2]** ("Descrever ao Lume" e "Delegar ao Lume") | Opcional | Funcionalidade do app |
| Contatos | Não. O app não lê a agenda de contatos do aparelho | — | — | — |
| Atividade no app → Interações com o app | Sim (registro de atividade) | Não | Obrigatório | Funcionalidade do app; Prevenção de fraudes, segurança e compliance |
| Atividade no app → Histórico de pesquisa no app | Sim | Não | Opcional | Funcionalidade do app |
| Atividade no app → Outro conteúdo gerado pelo usuário | Sim (casos, tarefas, notas, comentários, minutas) | Sim **[DECIDIR §3.2]** | Opcional | Funcionalidade do app; Personalização |
| Atividade no app → Outras ações | Sim (consumo de uso) | Não | Obrigatório | Funcionalidade do app |
| Atividade no app → Apps instalados | Não | — | — | — |
| Navegação na Web | Não | — | — | — |
| Informações e desempenho do app → Registros de falhas, Diagnóstico | Não por enquanto **[MUDA COM]** T32. Ver §4 | — | — | — |
| IDs do dispositivo ou outros IDs | A partir do build com push (T29): Coletado Sim (token de push e ID de instalação do Firebase, só quando a pessoa ativa as notificações no Perfil), Compartilhado Não (APNs e FCM são prestadores), Obrigatório Não, Funcionalidade do app. Enquanto o build enviado à loja não tiver as credenciais de push, marque Não | — | — | — |
| Local, Saúde e fitness | Não | — | — | — |

Notas do Android:

- Quando o app registrar o push, o `expo-notifications` passa a usar o Firebase Cloud Messaging. Pela orientação do Google, o FCM gera o ID de instalação do Firebase. Isso também entra em "IDs do dispositivo ou outros IDs".
- Os dados de clientes digitados pela pessoa são dados de terceiros. As duas lojas perguntam pelos dados "do usuário", mas o Lume os guarda e os envia à IA. Por isso, a recomendação é declará-los.

## 4. Quando o Sentry entrar no app (T32) [DECIDIR]

A T32 deixou o Sentry pronto no app, na configuração da primeira linha da tabela, mas desligado. Ele só envia quando o build tem `EXPO_PUBLIC_SENTRY_DSN`. Nenhum build atual tem essa variável nem o módulo nativo do SDK, então hoje nada é coletado. Atualize os formulários quando o primeiro build com o DSN for enviado.

O que o app envia quando ligado (`apps/mobile/src/lib/error-reporting.ts` e o filtro em `packages/contracts/src/mobile-error-privacy.ts`, coberto por `apps/web/tests/mobile-error-privacy.test.ts`):

- Só erros e travamentos. Não há sessão, desempenho, replay, captura de tela nem hierarquia de telas.
- Sem `setUser` e sem `sendDefaultPii`. O filtro remove usuário, requisição e dados extras, e pede ao Sentry que não infira o IP.
- Do aparelho ficam só modelo, fabricante, sistema e versão do app. O nome do aparelho sai.
- Das chamadas ao servidor ficam só a rota, o método e o status. Os IDs e a busca saem da URL.
- A mensagem de um erro que veio do servidor é trocada por um texto fixo, porque pode citar um cliente ou um caso.

**Conferir antes de preencher as lojas:** uma falha nativa (fora do JavaScript) é enviada pelo SDK nativo e não passa pelo filtro do app. Com o primeiro build que tiver o DSN, provoque uma falha e leia o evento no painel do Sentry. O Android costuma incluir um ID aleatório da instalação. Se esse ID aparecer, ele não identifica a pessoa, e Linked continua No.

| Configuração do Sentry no app | App Store | Google Play |
|---|---|---|
| Sem `setUser`, sem `sendDefaultPii`, sem Session Replay (recomendado, como no servidor) | Crash Data e Performance Data: App Functionality, Linked = No, Tracking = No | Registros de falhas e Diagnóstico: Coletado Sim, Compartilhado Não (prestador), Obrigatório, Análise e Funcionalidade do app |
| Com `setUser` (ID ou e-mail) | Mesmos tipos, mas Linked = Yes | Mesmas respostas |

## 5. Diferenças entre o app e a Política de privacidade

### 5.1 Aviso de IA cobre a conversa e a Agenda

A diretriz 5.1.2(i) da App Store pede que o app diga com clareza quando dados pessoais vão a uma IA de terceiros e peça permissão explícita antes. O aviso "Antes de usar o Lume" é um só, com um só registro de aceite, e vale para os três caminhos pelos quais o app envia conteúdo à IA:

- A conversa. O servidor recusa `/api/chat` e `/api/chat/transcribe` sem o aceite (commits 14d8ced1 e b2a190e9).
- "Descrever ao Lume", na Agenda. A tela mostra o aviso no lugar do formulário até o aceite, como a aba Lume (commit 9c8a56b7).
- "Delegar ao Lume", na tela da tarefa e no quadro de tarefas. O toque consulta o aceite, mostra o aviso sobre a tela quando ele falta e segue depois de "Entendi". "Agora não" desiste da ação (commit 9c8a56b7).

O servidor recusa com a mesma resposta da conversa (403, "Antes de usar o Lume, leia o aviso sobre o uso de inteligência artificial.") as rotas `/api/agenda/delegate`, `/api/agenda/proposals/interpret` e `/api/capabilities/k5_agenda_interpret` e `/api/capabilities/k5_agenda_delegate_task` (commit 42a06096). Uma versão antiga do app, sem o aviso nesses fluxos, recebe essa mensagem como erro e a pessoa aceita o aviso na aba Lume.

No site, "Delegar ao Lume" no quadro de tarefas e "Pedir ao Lume" na tarefa do caso mostram o mesmo aviso em um diálogo antes de delegar (commit 15a7f092). O formulário "Descrever ao Lume" do site não é aberto por nenhum botão hoje.

Conferido em 12/11/2026:

- `tsc` em `apps/mobile`, `packages/contracts` e `apps/web`, e lint do site nos arquivos alterados.
- Servidor, na instância local, com uma conta sem o aceite: as quatro rotas acima responderam 403 com a mensagem do aviso, e `/api/agenda/activities/list` respondeu 200.
- Emulador Android, mesma conta. "Descrever ao Lume" mostrou o aviso no lugar do formulário; depois de "Entendi" o aceite foi gravado e o `POST /api/agenda/proposals/interpret` saiu e voltou 201. "Delegar ao Lume" na tela da tarefa mostrou o aviso sobre a tela e nenhum pedido de delegar saiu; "Agora não" fechou o aviso sem enviar; depois de "Entendi" saíram o aceite e o `POST /api/agenda/delegate`.
- O pedido de delegar foi retido por um substituto na frente da instância, que respondeu no lugar dela. A instância tem uma conexão de IA ativa, e o pedido real iniciaria uma conversa paga.
- `apps/web/tests/agenda-ai-notice.test.ts`, rodado sozinho em um banco descartável: os 3 testes passaram (recusa de delegar nas duas entradas sem iniciar nada, recusa de descrever nas duas entradas sem preparar sugestão, e as outras operações da Agenda sem o aviso).

Não conferido: a suíte completa `pnpm test`; "Delegar ao Lume" no quadro de tarefas do app, que usa o mesmo código da tela da tarefa; o diálogo do site no navegador; iPhone, TalkBack e VoiceOver.

Fica de fora: confirmar em `/api/chat/approvals/[id]` uma delegação proposta antes de uma nova versão do aviso não pede o aceite de novo.

### 5.2 Exclusão de conta: o app abre a página do site

O site permite pedir a exclusão (Perfil → Seus dados → Excluir conta). O Perfil do app tem o item "Excluir conta" (`apps/mobile/src/app/(app)/perfil.tsx`). Ele abre `https://lume.software/app/profile#profile-data` no navegador do aparelho, com um texto que diz que a exclusão é pedida no site, fica agendada e pode ser cancelada até a data marcada. O app não chama `POST /api/office/deletion`: a senha, o prazo de 7 dias e o cancelamento ficam no site.

**A pessoa não chega logada** (conferido em 11/11/2026 no emulador Android e na instância local). A sessão do app fica no armazenamento seguro do aparelho e o navegador não a recebe.

**O site leva a pessoa até "Seus dados" nos dois casos** (feito em 11/11/2026 no site, commit `e92effc7`, conferido na instância local em viewport de celular, 375x812).

- Sem sessão no navegador, `/app/profile#profile-data` redireciona para `/?acesso=entrar&returnTo=%2Fapp%2Fprofile#profile-data`. Depois do login o site abre `/app/profile#profile-data`, com "Seus dados" e o botão "Excluir conta" na tela.
- Com sessão no navegador, o endereço abre o Perfil já rolado até "Seus dados".

Como funciona: `apps/web/src/proxy.ts` informa aos layouts de `/app` o endereço pedido, e eles o enviam ao login no parâmetro `returnTo`. `returnPath` (`apps/web/src/lib/access-paths.ts`) aceita só caminhos internos que começam com `/app/`. Um destino externo ou malformado leva ao Início, e o login normal continua indo para o Início. O Perfil rola até a seção da âncora (`apps/web/src/components/profile/use-section-anchor.ts`). O app já enviava a âncora, então aproveita a mudança sem build novo, assim que o site for publicado.

Falta conferir no site de produção, que roda em outro runtime (vinext na Cloudflare), no Safari do iPhone e no Chrome Custom Tabs. O texto do item no app continua valendo: ele diz que a exclusão é pedida no site.

A política só cita o e-mail info@lume.software. Ela não fala do autoatendimento.

- **Apple (5.1.1(v))**: a regra vale para apps que criam conta. O Lume não cria conta no app. Mesmo assim, a revisão costuma pedir esse caminho, e o item do Perfil o atende. Nas notas para a revisão, diga onde ele fica: menu → Perfil → Excluir conta.
- **Google**: o formulário pede uma URL pública para pedir a exclusão. `/app/profile` exige login, então não serve. Essa URL continua pendente (§3.1).
- **Política**: acrescente em "Seus direitos" o caminho Perfil → Seus dados → Excluir conta, o prazo de 7 dias para cancelar e o que fica guardado.

### 5.3 Provedores de IA que a política não cita

A política cita OpenAI, Anthropic, Google Gemini, OpenRouter, TypeSafe, Exa e Honcho. O código (`apps/web/src/lib/ai-providers.ts`) também aceita **DeepSeek**, **Inception Labs** e **Vercel AI Gateway**, além de um proxy próprio (`cliproxyapi`). **[DECIDIR]** Confirme quais estão ligados em produção. Se algum desses três estiver ligado, ele precisa entrar na política.

O aviso do app cita "como OpenAI, Anthropic e Google". Como é uma lista de exemplos, ele não precisa mudar.

### 5.4 A política fala de navegador, não de app

- **Escopo**: a política abrange "o site lume.software, seus subdomínios operacionais e os recursos do Lume". Ela não cita os apps para iPhone e Android. Recomendação: cite-os no primeiro parágrafo.
- **Sessão**: a seção de cookies fala de cookies e armazenamento do navegador. No app, a sessão fica no armazenamento seguro do aparelho (Keychain ou Keystore). Recomendação: uma frase sobre isso.
- **Notificações**: a política diz que as notificações "dependem de permissão" do navegador. No app, elas passam pela Apple (APNs) e pelo Google (Firebase Cloud Messaging). A lista de destinatários não cita esses dois para push. Recomendação: cite-os em "Destinatários" antes de ligar o push (T29).
- **Câmera e microfone**: a política cita os dois. O app usa só a câmera e a galeria. Não é um erro, porque a política vale também para o site.

### 5.5 Pontos que batem

- A política cita Sentry para diagnóstico. O servidor remove usuário, IP e cookies dos eventos.
- A política diz que não há publicidade comportamental nem rastreamento opcional. O app não tem SDK de anúncios ou análise.
- A política cita o Asaas para cobranças e a Google API Services User Data Policy para Gmail, Agenda e Drive. Isso cobre o que o app faz nessas áreas.

## 6. Pendências antes de enviar

1. **[DECIDIR]** Empresa que publica o app nas duas lojas e conta de desenvolvedor (§2.4).
2. **[DECIDIR]** Compartilhamento com a IA no Google Play: marcar como compartilhado (recomendado) ou não (§3.2).
3. **[DECIDIR]** Declarar "Other Financial Info" (§2.2).
4. **[DECIDIR]** Quais provedores de IA estão ligados em produção (§5.3).
5. Aviso de IA antes de "Descrever ao Lume" e "Delegar ao Lume": feito no app, no site e no servidor, conferido no emulador e coberto por teste (§5.1).
6. **[DECIDIR]** URL pública de exclusão para o formulário do Google (§3.1 e §5.2). O caminho de exclusão no app está feito: Perfil → Excluir conta abre a página do site.
7. Ajustes da política: app nativo, sessão no aparelho, APNs e FCM, exclusão por autoatendimento (§5.2 e §5.4).
8. **[MUDA COM]** T29–T31 (token de push), T32 (Sentry), T43 (áudio): reveja §2.2, §3.3 e §4 antes de cada envio.
