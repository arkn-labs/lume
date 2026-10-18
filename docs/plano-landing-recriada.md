# Landing recriada e acesso na página inicial

Plano iniciado em 17/10/2026. A referência é a landing do Hark Pro, gravada em vídeo pelo dono do produto: a mesma estrutura, com as informações do Lume. As imagens e os vídeos do sistema entram depois; até lá, cada lugar de mídia tem um placeholder sem dados.

Cada frente segue o mesmo formato:

- **Situação anterior** registra o diagnóstico antes da mudança, para comparação.
- **Feito** lista o que está no código.
- **Pendente** lista o trabalho restante.
- **Decisões** registra as escolhas tomadas e as que continuam abertas.

## Estado geral

| Frente | Estado |
| --- | --- |
| Regras da landing no `DESIGN.md` | Feito |
| Acesso na página inicial | Feito |
| Landing nova com placeholders | Feito; mídias reais pendentes |
| Testes e roteiros | Feito; execução local pendente |
| Noite e nascer do sol | Feito; aguardando revisão |
| Título do acesso: Entrar e Cadastrar | Feito; aguardando revisão |
| Arco do hero animado e entrada | Feito; aguardando revisão |

## A referência

A página do Hark, de cima a baixo:

1. Cabeçalho fixo e transparente: a marca à esquerda e uma pílula "Sign Up" à direita.
2. Hero em duas colunas: um vídeo com uma pessoa real e o balão de um pedido à esquerda; à direita, sobre um céu desfocado, a marca, duas linhas de proposta e o formulário de acesso (o e-mail primeiro, depois "Continuar").
3. Um carrossel automático de cartões em perspectiva, ainda sobre o céu: o cartão do centro mostra o agente trabalhando e o pedido num balão; os laterais mostram resultados.
4. Um vídeo de apresentação num cartão largo com degradê de entardecer.
5. Cinco blocos alternando texto e imagem: título em serifa, parágrafos curtos e a imagem num cartão arredondado com degradê e interface "de vidro" por cima.
6. Duas declarações enormes e centralizadas, cada uma com uma pílula.
7. O formulário de acesso de novo, sobre um arco de horizonte em degradê.
8. Rodapé com a marca, colunas de links, as lojas de aplicativos e o copyright.

## Regras da landing no `DESIGN.md`

### Situação anterior

A landing seguia as regras do escritório: coluna de 1152px entre duas linhas-guia, Lora em tudo, preto mais um laranja, sem degradês, sem animação de entrada, sem logos de terceiros e com figuras feitas de barras cinza. Os temas claro e escuro valiam também para ela.

### Feito

A seção da landing no `DESIGN.md` foi reescrita para a nova estrutura, e as proibições de degradê, animação de entrada e logos passaram a valer só para o escritório.

### Decisões

- Degradês e brilhos são permitidos na landing, com moderação: a cor fica nos fundos das imagens, no céu do hero e no arco final. O resto é papel.
- Movimento é permitido: entrada ao rolar, o carrossel automático e os cartões em perspectiva. Sob movimento reduzido, tudo fica parado. O carrossel tem um botão para pausar.
- Pessoas reais e logos de terceiros são permitidos. O hero usa o vídeo das telas de acesso (`public/media/acesso.mp4`).
- A landing continua sem dados inventados: nada de clientes, nomes ou números. As capturas do sistema que substituírem os placeholders virão de um escritório de demonstração e com os dados anonimizados.
- Lora continua em tudo, inclusive no corpo.
- A grade de linhas-guia sai; a página fica aberta.
- ~~A landing fica só no tema claro, sem o seletor de tema.~~ Revisto em 18/10/2026: a landing fica só no escuro, no céu noturno (ver Noite e nascer do sol).

## Acesso na página inicial

### Situação anterior

`/sign-in` e `/sign-up` eram telas próprias (`AuthShell` com `AuthForm`): um cartão com todos os campos e, no computador, o vídeo de acesso ao lado. Convites (`?invite=`) e resgates de mensagem (`?messageClaim=`) chegavam a essas telas, e cerca de 25 arquivos apontavam para elas: sessão expirada, recuperação de senha, a tela de convite, notificações, os roteiros de gravação e o teste sintético de observabilidade. A landing só tinha links para as duas telas.

### Feito

- `AccessCard` (`src/components/landing/access-card.tsx`) substitui o `AuthForm`. As abas "Criar conta" e "Entrar" ficam sobre o e-mail e "Continuar", que abre os outros campos do modo escolhido. A validação, o Turnstile, o aceite dos termos, a confirmação por e-mail e os destinos de convite e resgate são os mesmos do formulário anterior. O formulário fica desabilitado até o React carregar, para que um envio antes disso não leve os campos no endereço.
- Os links "Entrar" e "Criar conta" da página apontam para o cartão (`#acesso` com `data-access`) e trocam o modo dele.
- `/sign-in` e `/sign-up` redirecionam para `/?acesso=entrar` e `/?acesso=criar`, com os parâmetros. `accessPath` e `SIGN_IN_PATH` (`src/lib/access-paths.ts`) montam o endereço, e os redirecionamentos de sessão encerrada, a recuperação de senha, a tela de convite, o resgate de mensagem, as notificações e as páginas legais passaram a usá-los.
- A landing é renderizada a cada requisição: ela lê o modo e os tokens no endereço, a sessão e a chave do Turnstile, que vem das variáveis do ambiente em produção. Com um token no endereço, a página não envia referrer, como as telas de acesso faziam.
- ~~`.light` restaura os tokens claros sob um `html` escuro.~~ Saiu com a landing noturna; a raiz agora leva `dark` e `landing-night`.

### Decisões

- ~~A alternância define o modo, e o e-mail nunca é consultado antes do envio.~~ Revisto em 17/10/2026, depois da primeira revisão visual: o cartão não tem abas. O e-mail vai para `POST /api/auth/access/lookup`, um endpoint do Better Auth (`src/lib/auth-core.ts`), e a resposta abre a senha ou o cadastro. O endpoint revela se um endereço tem conta; o dono do produto aceitou essa troca pela simplicidade. Ele fica sob o mesmo limite por cliente do login (10 por minuto por IP, no banco), e o cadastro continua com o Turnstile.
- Sem login social por enquanto.
- O endereço do acesso é `/?acesso=entrar` ou `/?acesso=criar`, com `invite`, `messageClaim` e `returnTo` quando houver. `/sign-in` e `/sign-up` continuam existindo só como redirecionamentos, para os links já enviados por e-mail e para quem os tiver salvos.
- Quem já está conectado vê "Abrir o Lume" no lugar do formulário.
- O portal do cliente (`/client/sign-in`) e a recuperação de senha não mudam.
- `returnTo` continua sendo ignorado depois do login, como antes; ele só atravessa o redirecionamento.
- A landing deixa de ser estática. Sem o cookie de sessão, a consulta da sessão não chega ao banco. Medir o PageSpeed depois do deploy.

## Landing nova com placeholders

### Situação anterior

Hero com título, parágrafo, dois botões e o escritório desenhado (`LandingPreview`), seguido de faixas claras e escuras: formatos, uma declaração, "Como funciona", "O caso inteiro num só lugar", "O que sai do Lume", módulos, perguntas e um fechamento escuro. Tudo entre as linhas-guia, com o seletor de tema no cabeçalho.

### Feito

A página segue a estrutura da referência, seção por seção:

| Referência | Lume |
| --- | --- |
| Cabeçalho com "Sign Up" | `LandingHeader`: a marca, "Entrar" e "Criar conta". Aparece depois do céu do hero |
| Hero com vídeo e cadastro | O vídeo de acesso com o balão "Lume, redija uma petição para este caso." e "Saiba mais"; à direita, "Lume", o `h1` e o `AccessCard`, sobre a atmosfera `dawn` |
| Carrossel do agente | `TaskCarousel`: seis telas em perspectiva, cada uma com um pedido que o painel do Lume sugere de verdade, barra de progresso e botão de pausa |
| Vídeo de apresentação | `#apresentacao`: o escritório desenhado sobre a atmosfera `dusk` |
| Make everyday easier | "O dia a dia do escritório, mais leve" |
| Consider it handled | "Deixe com o Lume" |
| Secured by hark | "Nada sai sem você" |
| Tap it off your list | "Risque da lista", com as sugestões do painel |
| Thanks, it's custom | "Tudo parte do caso", com os módulos |
| Epic Capability. Enterprise Security. | "Faz o trabalho. Guarda o sigilo." |
| Manifesto | "No Lume, construímos o software jurídico que trabalha ao lado do advogado, e não no lugar dele." |
| (sem equivalente) | Perguntas frequentes, mantidas pelo SEO |
| Sign up for Hark | "Crie sua conta no Lume" sobre o arco de horizonte |
| Rodapé | Marca, Produto, Conta, Legal, "Instalar o Lume" e "© 2026 Lume" |

`LandingMotion` revela as seções ao rolar. `LoopingVideo` (`src/components/looping-video.tsx`) passou a servir o hero e as telas de recuperação. As figuras antigas (`landing-figures.tsx`) saíram; `LandingPreview` ficou como placeholder da apresentação.

### Pendente

As mídias reais. Cada lugar está marcado com `PLACEHOLDER` no código:

| Lugar | Hoje | Substituir por |
| --- | --- | --- |
| Hero | `acesso.mp4` (720x1280), recortado no quadro, sem texto por cima | O vídeo definitivo, de preferência em retrato |
| Carrossel, seis telas | Desenhos em `landing-media.tsx` (`DraftScreen`, `CitationsScreen`, `DeadlinesScreen`, `AnnexesScreen`, `ResearchScreen`, `InstallmentsScreen`) | Capturas 4:3 de cada tela com o Lume trabalhando |
| Apresentação | `LandingPreview` | O vídeo de apresentação, incorporado com `strict-origin-when-cross-origin` |
| Cinco blocos | `ConversationMedia`, `HandoffMedia`, `ApprovalMedia`, `SuggestionsMedia`, `ModulesMedia` | Capturas recortadas para caber no cartão 4:3,2 |
| Logos de serviços | Ícones do lucide nas sugestões | Logos de Gmail, PJe e outros, se fizer sentido |

### Decisões

- Os pedidos do carrossel e as sugestões de "Risque da lista" são as sugestões reais do painel do Lume (`src/components/lume-panel/empty-state.tsx`), mais a divisão de anexos para o PJe.
- As duas pílulas das declarações apontam para `/politica-privacidade`, com nomes que dizem o destino.
- O cabeçalho fica escondido enquanto o céu do hero ocupa o topo, como na referência; o hero já tem a marca e o acesso.
- Hero mais enxuto, em 18/10/2026: o acesso à esquerda e o vídeo à direita, um pouco mais estreito que a metade da tela (1,3 : 1). A marca fica no canto superior esquerdo do hero, em tinta e parada (a versão branca e animada acima do cartão foi testada e descartada); o título e a proposta saíram da tela e ficam no `h1` só para busca e leitores de tela. O vídeo não tem nada por cima, nem "Saiba mais". Depois, ainda em 18/10/2026, o vídeo ficou menor: 80% da altura da tela (até 760px), centralizado, com 40px da borda direita (64px em telas largas); no celular, 480px de altura (600px a partir de `sm`). Logo em seguida, um pouco mais alto: 90% da tela (até 820px), e no celular 520px (640px a partir de `sm`). O nome "Lume", só o nome, voltou em 28px logo acima do cartão de acesso, sem a marca.

## Testes e roteiros

### Situação anterior

Os e2e abriam `/sign-in` e `/sign-up` como telas, preenchiam e-mail e senha juntos e conferiam os títulos "Entre no Lume" e "Crie sua conta". O e2e do site público esperava `200` e `noindex` nas duas telas e alternava os temas da landing. O teste sintético de observabilidade e os roteiros de gravação entravam pelo formulário antigo.

### Feito

- `tests/access-paths.test.ts`: os endereços do acesso e os parâmetros que atravessam o redirecionamento.
- `e2e/auth-screens.e2e.ts`: os redirecionamentos, o e-mail primeiro, a troca de aba, o convite e a recuperação com o vídeo.
- `e2e/landing.e2e.ts`: o hero com o cartão, as seções, a pausa do carrossel, as perguntas e o cabeçalho que troca o modo do cartão.
- `e2e/public-site.e2e.ts`: `/sign-in` e `/sign-up` redirecionam, a página inicial continua canônica com `?acesso=`, fica no céu noturno com qualquer tema salvo e leva ao portal do cliente pelo rodapé.
- `e2e/support/sign-in.ts`, `e2e/editor-repair.e2e.ts` e `e2e/password-recovery.e2e.ts` seguem o fluxo novo.
- O teste sintético (`src/lib/observability/browser-journeys.ts`) espera o formulário ser habilitado, preenche o e-mail, continua e envia a senha pelo `#access-form`.
- `scripts/tutorial-account.ts`, `tutorial-colleague.ts`, `verify-sentry-browser.ts` e `record-system-live.ts` entram pelo cartão. O roteiro do tutorial passou a marcar o aceite dos termos, que o cadastro exige.
- `README.md` e o manual descrevem o acesso na página inicial.

Executados: `pnpm lint` (sem erros; dois avisos anteriores), `pnpm typecheck` e os testes unitários sem banco (`access-paths`, `labs-host`, `security-headers`, `pwa`).

### Pendente

- `pnpm test` completo, os e2e afetados e `pnpm build`, que dependem de banco e servidor locais.
- A conferência visual no computador e no celular.

## Noite e nascer do sol

### Situação anterior

A landing era só clara: papel, com céus suaves de amanhecer (`atmosphere-dawn`, `dusk`, `ember`, `mist`) no hero e nas mídias, e um arco de horizonte em degradê, como um sol nascendo, atrás do cadastro final.

### Feito

- A raiz da landing leva `dark` e `landing-night`: os tokens do tema escuro sobre um chão azul profundo (`#0B0E16`), com qualquer tema salvo. O `html` toma o mesmo chão e `color-scheme: dark`, e a página define `theme-color` com essa cor. O Turnstile, que só aparece aqui, passou a usar o tema escuro.
- Os céus claros saíram. No lugar, os arcos do nascer do sol em `globals.css`: `horizon-arc` (o arco sozinho, que some na noite no pé) e `sunrise` (o arco numa caixa de céu noturno), com as variantes `sunrise-rose`, `sunrise-gold` e `sunrise-tide` e as variáveis `--sun-w`, `--sun-h` e `--sun-x`.
- O arco aparece no céu do hero, nascendo atrás do carrossel (e o céu desce para a noite embaixo dele), na apresentação, em cada mídia das linhas com um tom próprio, atrás da primeira declaração e, mais forte, no cadastro final.
- As pílulas das declarações viraram vidro. O balão do pedido em "O dia a dia" deixou de depender do tema claro.
- `DESIGN.md` e `e2e/public-site.e2e.ts` descrevem e conferem a landing noturna.

### Pendente

A revisão do dono do produto na instância.

### Decisões

- O céu noturno do tema escuro do app é o padrão da landing, e ela fica só no escuro, sem seletor de tema, como antes ficava só no claro.
- O céu do hero, onde fica o acesso, é o cinza quente dos cartões do tema escuro (`sky-warm`, de `#222120` para baixo), como eram as telas de acesso, e não o azul da noite. O arco do hero é o maior da página: sobe de baixo do carrossel até o topo do hero, e o cartão de acesso fica sobre o brilho; o cinza quente sobra nos cantos de cima, e o pé do céu desce para a noite da página.
- O arco do horizonte é o motivo da página. Nenhum título fica sobre a borda iluminada: os títulos ficam na noite acima dela, e o que fica sobre o brilho é vidro.

## Título do acesso: Entrar e Cadastrar

### Situação anterior

O cartão de acesso não tinha título na etapa do e-mail. Depois do e-mail, mostrava "Que bom ter você de volta." (senha) ou "Crie sua conta no Lume." (cadastro), e o nome "Lume" ficava no canto, com a marca. Na primeira revisão da noite, o nome "Lume" foi para cima do cartão, sem a marca.

### Feito

- O cartão mostra um título em 26px, Lora, centralizado, que é "Entrar" enquanto o endereço tem conta e "Cadastrar" quando não tem. "Que bom ter você de volta." e "Crie sua conta no Lume." saíram do cartão.
- Quando o título muda, ele entra com um movimento curto (subida e desfoque, GSAP, 0,6s), e os campos da nova etapa entram em sequência (`data-enter`, 60ms entre eles). Sob movimento reduzido, a troca é imediata. A animação só roda quando a etapa muda, não no carregamento.
- O nome "Lume" saiu de cima do cartão e voltou ao canto superior esquerdo, ao lado da marca, em Lora peso 500 e 24px.

### Pendente

- A revisão do dono do produto na instância.
- O título "Crie sua conta no Lume" continua como título da seção de cadastro, e o cartão de baixo mostra "Entrar" ou "Cadastrar" sob ele. Se preferir outra forma para a seção final, é uma mudança pequena.

### Decisões

- Pediu-se "Entrar" no primeiro formulário e "Cadastrar" quando o e-mail não existe. A etapa da senha também mostra "Entrar", já que a pessoa está entrando; o texto de boas-vindas saiu.
- A animação usa GSAP, que já está no projeto (`reveal.tsx`), com o mesmo registro e a mesma checagem de movimento reduzido.

## Arco do hero animado e entrada

### Situação anterior

O arco do hero era parte do fundo do céu (`sunrise`), parado, e a página aparecia de uma vez.

### Feito

- O céu do hero virou duas camadas: o céu (`night-sky` com `sky-warm`) e o arco (`hero-arc`), numa camada própria que o GSAP move (`HeroSunrise`, `src/components/landing/hero-sunrise.tsx`).
- Na primeira visita da sessão, a página espera no escuro enquanto o arco nasce de baixo (1,8s); a partir de 1s, a marca, o cartão de acesso, o vídeo e o carrossel entram em sequência (`data-intro`). Um script que roda durante a leitura do HTML (`introScript`, pelo `BootScript`) esconde essas partes antes da primeira pintura; se ele não rodar, o CSS mostra tudo depois de 4s. A entrada espera a Lora carregar, no máximo 0,6s.
- Depois da entrada, o arco respira devagar (7s, até 4% maior a partir do pé) enquanto o hero está na tela.
- Recarregar na mesma sessão, voltar à landing por navegação do app e o movimento reduzido pulam a entrada; sob movimento reduzido o arco fica parado.

### Pendente

- A revisão do dono do produto na instância.
- Medir o LCP depois do deploy: na primeira visita, o cartão de acesso aparece por volta de 1,5s a 2s depois da pintura.

### Decisões

- A entrada roda uma vez por sessão (`sessionStorage`), para não atrasar quem volta à página.
