# Plano do app nativo do Lume

Plano criado em 2026-10-30, a partir da `main` em `12345127`. Os prazos são estimativas para uma pessoa dedicada.

## Decisões

- **Tecnologia:** Expo (React Native), um só código para iOS e Android.
- **Lugar:** `apps/mobile`, neste monorepo.
- **Branch:** todo o trabalho fica em `feat/app-nativo`, sem branches separadas. O worktree local é `C:\Users\Site5\k5-wt\app-nativo`.
- **Interface:** o layout segue o Lume, e os componentes vêm de bibliotecas nativas. Do web levamos cores, tipografia, raios e ícones, além das regras de texto do `apps/web/DESIGN.md`.
- **Servidor:** o app usa a API atual. Banco, IA e regras de negócio continuam no servidor.
- **Público:** só usuários de escritório. O portal do cliente fica fora.
- **Compras e cadastro:** o app não vende nada e não cria conta. Compra de plano, módulo e uso extra, e também o cadastro, continuam no site.

## O que entra na versão 1

| Área | Entra | Fica para depois |
|---|---|---|
| Acesso | Login por e-mail e senha, saída, aceite de termos | Cadastro, biometria |
| Lume | Conversa em tempo real, retomada após queda, parar, confirmações, plano, citações, anexos, foto da câmera | Áudio, canvas completo |
| Casos | Lista, busca, detalhe, tarefas e documentos do caso | Criar e editar caso |
| Documentos | Abrir no leitor nativo, enviar arquivo | Editor de texto |
| Notificações | Lista, marcar como lida, push | Preferências avançadas |
| Tablet | Funciona como celular ampliado | Lume e canvas lado a lado |

## Como o layout muda

No celular, Lume e canvas não cabem lado a lado. A navegação tem quatro abas: **Lume**, **Casos**, **Notificações** e **Perfil**. O canvas abre sobre a conversa, em tela cheia ou num painel que sobe da parte de baixo.

## Conferência visual com o site

Os tokens (`@k5/design-tokens --check`) garantem as mesmas cores, fontes e medidas, mas não garantem que as telas se pareçam. Por isso, cada fase com telas novas (3, 4 e 5) termina com uma conferência visual:

1. Capturar cada tela do site e a tela equivalente do app, no emulador Android, com os mesmos dados.
2. Comparar lado a lado a hierarquia, os espaçamentos, os textos, os ícones e os estados de carregando, vazio e erro.
3. Classificar cada diferença como **intencional**, porque é celular (abas, painel que sobe, alvos maiores), ou como **ajuste**.
4. Corrigir os ajustes antes de fechar a fase. Os que ficarem para depois viram tarefa na planilha.

O registro fica em `docs/conferencia-visual-app/fase-N.md`, com as capturas e a lista de diferenças.

## Bibliotecas

| Parte | Biblioteca |
|---|---|
| Navegação e abas | Expo Router |
| Listas | FlashList |
| Painéis | `@gorhom/bottom-sheet` |
| Gestos e animação | React Native Gesture Handler e Reanimated |
| Dados | TanStack Query, igual ao web |
| Login | `@better-auth/expo` e `expo-secure-store` |
| Conversa | `ai`, `@ai-sdk/react` e `expo/fetch` |
| Push | `expo-notifications` |

## O que o servidor precisa ganhar

Situação em `apps/web/src/lib`, conferida no código:

1. **Login.** `session.ts:11` só aceita sessão pelo cookie `better-auth.session_token`, e `auth-core.ts` não tem plugin para app. A saída é o `@better-auth/expo`, que guarda o cookie no aparelho e o reenvia. Assim, `getSession` e `apiWorkspace` continuam como estão. A fase 0 confirma esse comportamento.
2. **Escrita.** `workspace-api.ts:27` recusa escrita sem `Origin` confiável, e `trusted-origins.ts:55` recusa um esquema como `lume://`, cuja `origin` é `"null"`. O app precisa de uma entrada explícita para o esquema dele, sem afrouxar a regra do navegador. Um site não consegue enviar `Origin: lume://`, então a proteção contra CSRF continua valendo.
3. **Push.** Hoje só existe Web Push (VAPID). Faltam uma migration para guardar o token de cada aparelho, as rotas de registro e remoção e o envio pelo worker `lume-notifications`. Remover o token na saída é obrigatório. O texto do push é genérico, sem nome de cliente nem conteúdo do caso, porque aparece na tela bloqueada.
4. **Sessão.** A sessão expira depois de 8 horas sem uso (`SESSION_IDLE_SECONDS`). No celular isso pede login quase todo dia. Ver decisões em aberto.
5. **Contratos.** Os esquemas zod ficam em `apps/web/src/lib`, misturados a código de servidor em alguns casos. Os que o app usa vão para `packages/contracts`, sem dependência de servidor, e o web passa a importar de lá.
6. **Compatibilidade.** Uma rota usada pelo app não pode mudar de forma incompatível, porque há aparelhos com versões antigas. O servidor responde 426 com uma mensagem de atualização quando a versão do app não for mais aceita.

Não precisam de mudança: envio de arquivos (`/api/vault/uploads` e `/api/chat/attachments`, multipart pelo servidor), notificações in-app, confirmações e retomada do chat (`/api/chat/[id]/stream`).

## Fases

Cada fase termina num estado verificável e vira commits locais em `feat/app-nativo`.

### Fase 0: provar os riscos (1 semana)

Um protótipo mínimo, que não fica no produto, responde quatro perguntas:

- O Expo instala com o linker atual do pnpm, sem `nodeLinker: hoisted`, e sem mudar o React do web? A versão do Expo é escolhida aqui.
- O `@better-auth/expo` faz login com sessão aceita pelo `apiWorkspace`?
- `useChat` com `expo/fetch` recebe o stream do `/api/chat` no iPhone e no Android?
- Depois de minimizar o app, a retomada pelo `/api/chat/[id]/stream` funciona?

**Saída:** as quatro respostas registradas neste documento. Se o stream falhar, o plano do chat muda antes de começar a construir.

#### Resultados até 2026-10-30

- **Instalação: aprovada no Android, iOS ainda não testado.** Expo SDK 58 (`expo` 58.0.21, React Native 0.88.1, React 19.3.0) instalou no linker atual do pnpm, sem `nodeLinker: hoisted`. O web continuou no React 19.2.8, e o lockfile não removeu nenhum pacote. `expo export --platform android` e `tsc --noEmit` passaram em `apps/mobile`.
- **Login: aprovado no servidor, sem o plugin e sem aparelho.** Um cliente Node, sem navegador, chamou uma instância isolada do Lume:

| Chamada | Resultado |
|---|---|
| Login sem `Origin` | 403 `MISSING_OR_NULL_ORIGIN` |
| Login com `Origin: lume://` | 403 `INVALID_ORIGIN` |
| Login com `Origin` confiável | 200, com os cookies `better-auth.session_token` e `k5_device` |
| Leitura de `/api/vault/cases` só com `Cookie` | 200 |
| `/api/chat` com `Cookie`, sem `Origin` | 403 |
| `/api/chat` com `Cookie` e `Origin: lume://` | 403 |
| `/api/chat` com `Cookie` e `Origin` confiável | Passa pela origem e responde 404, porque a conversa do teste não existia |

Isso confirma que a sessão por cookie serve ao app sem mudar `getSession`, e que as duas recusas de origem precisam ser resolvidas no servidor. O `@better-auth/expo` 1.7.5 guarda o cookie no aparelho e expõe `getCookie()`, mas o `expo-origin` só resolve a origem nas rotas do Better Auth. O app também precisa guardar e enviar o cookie `k5_device`, além do envio de `Cookie` por `fetch` no React Native ser testado em aparelho real.

- **Login e stream no iPhone 16: aprovados.** Com `@better-auth/expo` no servidor e `lume://` como origem confiável do Better Auth, o app entrou, leu casos e recebeu o `/api/chat` por `expo/fetch`: 13 pedaços em 2,7 s, ao custo de US$ 0,0021 com `claude-haiku-5-5`. O teste leu o SSE direto, sem `useChat`, que fica para a fase 3. As rotas do Lume aceitaram o `Origin` do servidor, enviado pelo protótipo como atalho, então o item 2 da seção do servidor continua pendente.
- **Retomada: não testada.** Depende de repetir o teste no iPhone.
- **Android: emulador pronto, app com pendência.** O emulador roda neste computador, e o app abre no Expo Go, mas no Android os toques seguintes não atualizam a tela depois da primeira chamada, e o login não chega ao servidor. A causa é desconhecida e precisa ser investigada na fase 1, em um development build.
- **Expo Go:** exige login no Expo Go e no Expo CLI. No Windows, `npx expo login` só funciona com `$env:BROWSER = 'none'`.
- **Protótipo:** guardado no stash `fase0-prototipo`, fora da branch, porque tem credenciais de teste e atalhos de autenticação.

### Fase 1: base do monorepo (1 semana)

- Criar `apps/mobile` com Expo Router e EAS Build.
- Criar `packages/contracts` e migrar os contratos de chat, casos, uploads e notificações.
- Criar `packages/design-tokens`, gerado a partir do `globals.css`, com modo `--check`, como já faz `help:check`. Isso impede que os valores divirjam do web.
- Fazer o CI da Depot rodar lint e typecheck do mobile sem builds nativos, e impedir que mudanças só em `apps/mobile` disparem deploy do web.

**Saída:** o app abre em aparelho real com as cores e a fonte do Lume, e `pnpm lint` e `pnpm typecheck` passam na raiz.

### Fase 2: acesso (1 semana)

- Mudanças de servidor dos itens 1 e 2, com testes em `apps/web/tests/auth.test.ts`.
- Login, saída, aceite de termos, sessão expirada e conta de cliente recusada.
- Estrutura das quatro abas.

**Saída:** login e saída funcionam, e a revogação imediata e o logout global continuam derrubando o app.

**Resultado (03/11/2026, emulador Android):** login, erro de senha em português, sessão mantida ao reiniciar, Perfil e Sair funcionam. A saída só apaga a sessão local depois que o servidor revoga todas; sem rede, a pessoa continua dentro e pode tentar de novo. Sessão encerrada em outro aparelho leva o app ao login quando ele volta do segundo plano. Falta ver a tela de termos no aparelho e decidir a duração da sessão.

### Fase 3: conversa com o Lume (3 a 4 semanas)

É a maior fase, porque o chat precisa de renderização própria:

- Mensagens em tempo real e reconexão, com a mesma regra do web: até 4 quedas seguidas e mensagem em pt-BR no lugar do erro cru.
- Markdown nativo a partir do `marked`, sem HTML.
- Partes personalizadas: `approval`, `plan`, `status`, `tool`, `citations`, `web-sources`, `attachment`, `scope` e `canvas`.
- Campo de mensagem com teclado, anexos, câmera, menções e parar.
- Histórico de conversas.
- Aviso de limite de uso sem link nem menção a compra.
- Conferência visual com o site: conversa, campo de mensagem, cartões de plano, confirmação, citação e fontes, histórico e aviso de limite.

**Saída:** um turno real com ferramenta, confirmação e citação funciona até o fim, mesmo com o app minimizado no meio.

### Fase 4: casos e documentos (2 semanas)

- Lista com busca, detalhe, tarefas e documentos.
- Abrir o Lume no contexto do caso.
- Leitor nativo para os documentos e envio de arquivos.
- Levantar as telas que hoje leem dados só no servidor. O catálogo de tutoriais e a visão de cobrança já têm essa limitação, mas estão fora da versão 1.
- Conferência visual com o site: lista e busca de casos, detalhe, tarefas e leitor de documentos.

**Saída:** do caso ao documento aberto, com estados de carregando, vazio e erro.

### Fase 5: notificações (1 a 2 semanas)

- Lista e leitura.
- Mudanças de servidor do item 3.
- Toque no push abre o caso ou a conversa certa.
- Push de "resposta pronta" quando o app estiver em segundo plano.
- Conferência visual com o site: lista de notificações e Perfil.

**Saída:** push chega nos dois sistemas, e nenhum aparelho recebe depois de sair da conta.

### Fase 5b: áreas do escritório no app (10 a 14 semanas)

Decidido em 2026-11-05: o app passa a ter também as áreas do escritório que antes ficavam só no site. Todas já têm API, porque as páginas da web carregam os dados pelo navegador. Os esquemas ainda estão só em `apps/web/src/lib` e vão para `@k5/contracts`, área por área, como nas fases anteriores.

| Área | Entra | Fica no site |
|---|---|---|
| Navegação | Aba **Mais** com as áreas novas; Agenda ganha aba própria | |
| Casos | Criar e editar caso | Excluir caso, pessoas do caso |
| Agenda | Semana e mês, tarefas por situação, detalhe, criar, editar, concluir, delegar ao Lume, sugestões do Lume | Quadro de arrastar (vira menu de situação), Google Agenda pessoal |
| Clientes | Lista, busca, filtros, detalhe, criar, editar, arquivar | |
| Portal do cliente (lado do escritório) | Acesso, pendências, mensagens, documentos e assinaturas | |
| Honorários | Parcelas, recebimentos, cancelamento, cobrança (PIX, boleto, portal, Asaas), propostas | Conectar o Asaas |
| Publicações | Consultar e acompanhar OAB, ler publicações | |
| Pesquisas | Jurisprudência e marcas, se o módulo for lançado no site | |
| Documentos do Lume | Leitor, versões, comentários, exportar, publicar no caso, editor | |
| Mensagens | Conversas entre pessoas, compartilhar documento | |
| E-mail (Gmail) | Ler, responder, rascunhos, anexos | Conectar a conta Google |
| WhatsApp | Conversas e envio | Conectar o número |

**Pontos difíceis:**
- O editor do site usa TipTap, que não existe para React Native. O caminho é rodar o TipTap numa WebView (por exemplo, `@10play/tentap-editor`), mantendo o texto em Markdown e a regra de versão do site.
- Conectar Google, WhatsApp e Asaas usa redirecionamento para a web, por isso fica no site.
- Mensagens, WhatsApp e o portal hoje se atualizam por consulta a cada 8 segundos; no app, a consulta para em segundo plano, e o push avisa.
- Pesquisas está desligado no site (`unreleasedModules`), e Publicações é um módulo pago em beta.

**Saída:** cada área com as ações principais do site, estados de carregando, vazio e erro, e conferência visual registrada em `docs/conferencia-visual-app/fase-5b.md`.

### Fase 6: teste com o escritório (2 semanas)

- Sentry no app, e aviso de versão desatualizada.
  - O aviso é checado no layout raiz (`apps/mobile/src/app/_layout.tsx`), antes do login, e não no `AccessGate`, que só roda com sessão. O app pergunta a `/api/mobile/version` ao abrir e a cada volta ao primeiro plano. Sem resposta, o app abre normalmente.
  - A versão mínima e o link da loja vêm do ambiente do servidor, por plataforma: `MOBILE_MIN_VERSION_IOS`, `MOBILE_MIN_VERSION_ANDROID`, `MOBILE_STORE_URL_IOS` e `MOBILE_STORE_URL_ANDROID` (`apps/web/.env.example`). Vazio não bloqueia ninguém.
  - O Sentry (`apps/mobile/src/lib/error-reporting.ts`) só liga quando o build tem `EXPO_PUBLIC_SENTRY_DSN`. Um build de desenvolvimento também precisa de `EXPO_PUBLIC_SENTRY_ENABLED=true`. A variável vai no ambiente do EAS, porque o `.easignore` deixa os arquivos `.env` fora do build. O `@sentry/react-native` é um módulo nativo: precisa de um build novo do EAS.
  - Falta para ligar: criar o projeto mobile no Sentry, definir o DSN no EAS e gerar o build. Os mapas de código (plugin `@sentry/react-native/expo`, `metro.config.js` e `SENTRY_AUTH_TOKEN`) ficam para quando o projeto existir. Sem eles, os erros de um build de produção chegam com a pilha minificada.
- Acessibilidade: alvos de 44px, leitor de tela, texto ampliado.
- Distribuição pelo TestFlight e pelo teste interno do Google Play.

**Saída:** escritório usando por uma semana, sem erro grave aberto.

### Fase 7: lojas (1 a 2 semanas)

- Ícone, capturas, textos e política de privacidade.
- Declaração de dados e do envio a serviços de IA.
- Conta de demonstração para a revisão da Apple.
- Merge da branch na `main`, antes da publicação do app, porque o servidor precisa estar em produção.

**Saída:** app aprovado nas duas lojas.

**Total estimado:** 12 a 16 semanas. Esse total substitui a primeira estimativa de 2 a 3 meses, feita antes de analisar o código. Ela não considerava o push nativo nem o chat próprio.

## Riscos

| Risco | Como tratar |
|---|---|
| Branch longa diverge da `main` | Merge de `origin/main` no começo de cada tarefa, como já pede o fluxo do repositório. |
| PR único e enorme no fim | Revisar por fase, e separar `packages/contracts` em commits próprios. |
| Servidor mudado só na branch | Testar com `pnpm preview:deploy`, sem depender de produção. |
| Deploy da `main` não é bloqueado pelo CI | Mudanças de autenticação e de origem passam por revisão do Codex e pelos testes antes do merge. |
| iPhone encerra a conexão em segundo plano | O turno continua no Durable Object, e o app retoma ao voltar. Push avisa quando terminar. |
| Sem Mac na máquina atual | Builds de iOS pelo EAS, na nuvem, e testes em iPhone real com development build. |
| Apple rejeitar por compra fora do app | Nenhuma tela de compra, preço ou link para comprar. |
| Dados de casos no aparelho | Sessão só no `expo-secure-store`, sem cache persistente de conteúdo de casos na versão 1. |

## Decisões em aberto

1. **Conta nas lojas:** qual empresa publica o app? A conta de organização da Apple exige número D-U-N-S e pode levar dias, por isso vale iniciar já.
2. **Identificador do app:** proposta `software.lume.app`, com o esquema `lume://`. Depois da publicação, ele não pode ser trocado.
3. **Duração da sessão:** manter 8 horas, como no web, ou aumentar no app? Proposta: manter 8 horas na versão 1 e avaliar biometria com sessão mais longa depois, porque isso muda o modelo de segurança.

## Como validar

- Lint e typecheck na raiz em todo commit.
- Testes do `apps/web` em toda mudança de servidor, perguntando antes de rodar localmente.
- Telas verificadas em iPhone e Android reais, incluindo carregando, vazio e erro.
- Conferência visual com o site no fim das fases 3, 4 e 5, sem ajuste pendente para fechar a fase.
- Revisão do Codex nas mudanças de autenticação, schema, contrato de API e CI.
