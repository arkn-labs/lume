# Plano: desempenho web (Core Web Vitals)

Auditoria de 30/10/2026 em produção (lume.software), com Lighthouse 13.6 em Chrome headless
(perfis mobile e desktop), sessão real de escritório e, para a cascata de requisições, o navegador
do T3. Os valores de LCP são os observados pelo Chrome; o LCP simulado do Lighthouse para o Início
no celular (7,9 s) é artefato do modelo e não foi usado.

| Página | FCP | LCP | TBT | CLS | Resposta do servidor |
|---|---|---|---|---|---|
| Landing, celular | 1,05 s | 1,05 s | 608 ms | 0 | 147 ms |
| Landing, desktop | 1,10 s | 1,20 s | 75 ms | 0 | 187 ms |
| Início, desktop | 1,51 s | 1,94 s | 10 ms | 0,014 | 1.027 ms |
| Início, celular | 0,84 s | 1,97 s | 1.107 ms | 0,040 | 471 ms |
| Vault, desktop | 1,01 s | 2,13 s | 20 ms | 0 | 519 ms |
| Agenda, desktop | 0,98 s | 2,61 s | 83 ms | 0,146 | 517 ms |
| Escritório, desktop | 1,23 s | 1,76 s | 35 ms | 0 | 658 ms |

## 1. CLS da Agenda

**Situação anterior.** CLS 0,146 na Agenda (limite bom: 0,1). O trace mostra o bloco inteiro do
canvas (880 px) indo 5 px para a esquerda aos 1,7 s, quando os dados chegam e a página passa da
altura do canvas, e voltando aos 3,7 s. `main#main-content` rola com `overflow-y: auto` e barra
fina clássica: a barra aparece, estreita a área e o conteúdo centralizado (`mx-auto`) recentra.

**Feito.** `.canvas-scroll` reserva a calha da barra (`scrollbar-gutter: stable`). As telas que
preenchem o canvas com rolagem própria (conversa, e-mail, WhatsApp, mensagens) voltam a
`scrollbar-gutter: auto`, sem faixa vazia. No celular as barras são sobrepostas e nada muda.

**Pendente.** Nada.

**Decisões.** A calha fica sempre reservada no desktop, mesmo em páginas curtas: são ~6 px à
direita, em troca de a página nunca deslizar quando cresce.

## 2. Saudação do Início

**Situação anterior.** O elemento de LCP do Início é a saudação "Bom dia, Douglas", que fica com
`opacity-0` até a hidratação (`inicio.tsx`), porque a hora vem do relógio do navegador. Atraso de
renderização do elemento: 1,39 s; no celular a hidratação custa ~1,9 s de script.

**Feito.** A página do Início calcula a saudação pela hora de Brasília e a passa a `Inicio`, que a
mostra visível desde o HTML do servidor; depois da hidratação vale a hora do navegador.
`greeting()` aceita um fuso opcional (teste em `tests/inicio-home.test.ts`).

**Pendente.** Nada.

**Decisões.** O servidor não sabe o fuso da pessoa; os escritórios estão no Brasil, então ele
supõe Brasília. Quem está em outro fuso vê a saudação trocar na hidratação só quando a hora cai em
outra faixa (5 h, 12 h, 18 h); o texto tem a mesma altura, então não há deslocamento vertical.

## 3. Redirecionamentos

**Situação anterior.** `/app` → `/app/command-center` custa ~450 ms; `/sign-in` com sessão faz dois
saltos (`/app`, depois `/app/command-center`); `/app/drive` → `/app/vault` mais um.

**Feito.** `APP_HOME_PATH` (`/app/command-center`, em `lib/access-paths.ts`) é o destino de quem
entra: o cartão de acesso da landing, o layout de `(auth)` com sessão, o `start_url` do manifesto
e o próprio `/app`. `moduleHref()` em `lib/navigation.ts` leva o módulo `drive` direto a
`/app/vault`, usado pelo menu de módulos, pela busca e pelas abas de módulo.

**Pendente.** Nada.

**Decisões.** `/app` e `/app/drive` continuam redirecionando, para links salvos. Trocar o
`start_url` não muda a identidade do PWA instalado, porque o manifesto declara `id: "/"`.

## 4. Dados do dia só depois da hidratação

**Situação anterior.** Na Agenda o documento chega aos 0,57 s, mas as 15 chamadas de API só
começam aos ~1,6 s (depois da hidratação, porque `useNow()` é `null` no servidor e as consultas de
"hoje" esperam por ele) e levam de 0,5 s a 1,9 s cada; o conteúdo fica pronto aos ~3,5 s.
`/api/auth/get-session` é chamado duas vezes na mesma rajada. O HTML do Início levou até 1,03 s.

Medição com curl (de Uberlândia, colo UDI; o Worker roda em `aws:sa-east-1`): uma rota
que não toca o banco (404, `robots.txt`) leva ~100 ms depois do TLS; qualquer rota de sessão ou de
dados leva 300–450 ms, e `/api/home` ~1 s. Disparar as 13 chamadas da Agenda juntas não deixa
nenhuma mais lenta: o custo é fixo por requisição, não disputa.

**Feito.**
- `homeOverview` lia as tarefas caso a caso, um depois do outro, cada um na sua transação (~8 idas
  ao banco por caso). Agora lê até 4 casos ao mesmo tempo (`mapLimit`, movido de
  `google/gmail/insights.ts` para `lib/concurrency.ts`), pelo mesmo `listCaseTasks` e com as
  mesmas verificações de acesso; a ordem final continua a mesma, porque a lista é ordenada no fim.
- A sessão era conferida duas vezes a cada navegação: `useNavigationSession` em `LumeWorkspace` e
  `useSessionWatch` em `OfficeShell`, que só existe dentro do workspace. Ficou só o primeiro, que
  já reage a mais mudanças (endereço inteiro, não só o caminho).

**Pendente.**
- Começar os dados antes da hidratação. Exige saber o fuso da pessoa no servidor (por exemplo um
  cookie gravado pelo navegador) e passar esse fuso a todo formatador de hora: hoje eles usam o fuso
  do runtime, e o servidor (UTC) geraria HTML diferente do navegador na hidratação. Decisão de
  arquitetura, não feita nesta rodada.
- Descobrir os ~250 ms fixos de cada rota autenticada (sessão, `assertWorkspaceSession`, advisory
  lock), com `Server-Timing` ou spans do Sentry.
- Conferir `/api/home` em produção depois do deploy.

**Decisões.** O paralelismo fica em 4 para um escritório com muitos casos não abrir dezenas de
transações de uma vez. Nada de consulta única por todos os casos: reescreveria a verificação de
acesso de `listCaseTasks`, que é o que garante que um convidado só vê os casos dele.

## 5. Vídeo do hero e cache de `/media`

**Situação anterior.** `themis-nuvens.mp4` tem 5,6 MB, toca sozinho e carrega com `preload="auto"`
em qualquer aparelho (`landing-sections.tsx`); a landing soma 7,1 MB. `/media` responde
`Cache-Control: public, max-age=0, must-revalidate`.

**Feito.** O filme foi reencodado em H.264 (CRF 27, preset slow, sem áudio, `faststart`):
`themis-nuvens.mp4` em 1080p com 2,2 MB, e `themis-nuvens-720.mp4` em 720p (CRF 28) com 0,9 MB. Os
336 quadros e os 14 s ficam iguais, então o laço continua sem emenda (SSIM contra o original:
0,992 no 1080p e 0,985 no 720p ampliado). `HeroVideo` escolhe com `<source media="(min-width:
1024px)">`: computador recebe o 1080p, celular e tablet o 720p. `public/_headers` dá a `/media/*`
`max-age=86400, stale-while-revalidate=604800`. Os `.mp4` de `/media` passam antes pelo Worker
(`run_worker_first`, para responder a `Range`), então `tutorialVideoResponse` põe o mesmo
`Cache-Control` neles; os vídeos do tutorial ficam com os cabeçalhos do asset.

**Pendente.** Nada.

**Decisões.** Ficou em H.264, não AV1 nem VP9: o Safari só decodifica AV1 com hardware e a
economia já vem do bitrate. O navegador que ignora `media` em `<source>` pega o primeiro, o 1080p,
como antes. O cache de `/media` é de um dia porque os nomes não têm hash; o showreel
(`preload="metadata"`, abaixo da dobra) não foi mexido. Na tela de recuperação (`AuthShell`) o
filme fica oculto no celular mas ainda baixa o 720p.

## 6. Imagens da landing

**Situação anterior.** 263 KB a mais em imagens: `nuvens-dia.webp` tem 2220 px e aparece com
1217 px; o pôster do showreel tem 1920 px e aparece com 679 px; os papéis decorativos têm 2–3× o
tamanho exibido.

**Feito.** Nenhuma mudança de código, depois de medir as variantes.

**Pendente.** Nada.

**Decisões.** A estimativa do Lighthouse usa a densidade do celular emulado (1,75×). A faixa de
nuvens é dimensionada pela altura (`min(38vh, 34vw)`) e num celular de 3× ou num desktop de 1080p
precisa dos 2220 px; a versão de 1280 px gerada para teste tinha 102 KB contra 112 KB do original,
que já é bem comprimido. As versões com metade da largura dos papéis só seriam escolhidas por telas
de ~1×: em 1,75× ou mais o `srcset` voltaria aos arquivos atuais. O pôster do showreel não aceita
`srcset`. Nenhuma das três paga o custo de manter arquivos a mais.

## 7. Thread principal da landing no celular

**Situação anterior.** TBT 608 ms e 5,5 s de trabalho na thread principal (CPU 4× mais lenta),
com uma tarefa longa de 630 ms em `framework.js`.

Atribuição num trace do Lighthouse com o perfilador de CPU do V8 (sem limitação de CPU): quatro
tarefas longas (77, 61, 198 e 392 ms), com ~307 ms de React em `framework.js` hidratando a página
num só passo, 217 ms de recálculo de estilo e 111 ms de layout; o resto (`lit.rollup.js`,
`bindings.js`) é a interface do próprio Chrome headless. A inicialização do Sentry custa ~16 ms.

**Feito.** Abaixo do hero, `LandingStages`, `LandingDemo`, o showreel e `LandingManifesto` ficam
cada um no seu `<Suspense>`. Todos continuam no HTML do servidor e nenhum suspende; o React hidrata
um limite de cada vez e cede a thread entre eles, em vez de uma tarefa só para a página inteira.

**Pendente.** Medir o TBT depois do deploy (não houve build local). Se o recálculo de estilo
continuar alto, olhar o CSS global (158 KB, com seletores `:has()` do app inteiro) que a landing
também carrega.

**Decisões.** As seções não usam `pin` do ScrollTrigger: cada uma cria o seu gatilho e chama
`ScrollTrigger.refresh()`, então hidratá-las alguns milissegundos depois umas das outras não muda as
posições. O hero e o cartão de acesso ficam fora dos limites e hidratam primeiro.

## 8. JavaScript do app

**Situação anterior.** Toda página do app carrega `lume-workspace` (545 KB), `index` (465 KB) e
`icons` (358 KB) decodificados; o Lighthouse estima 147 KB de JS sem uso no Início.

**Feito.** O chunk `icons` (78 KB em brotli, carregado em toda página, landing incluída) tinha os
140 ícones do Phosphor em seis pesos cada; o escritório desenha só `regular`, e `fill` no botão de
parar do composer. O plugin `scripts/phosphor-weights.ts` (registrado em `vite.config.ts`) tira os
outros pesos de `@phosphor-icons/react/dist/defs/*.es.js` no build. `AppIcon` restringe `weight` a
`"regular" | "fill"`, então um peso removido falha no typecheck em vez de desenhar um ícone vazio.
`tests/phosphor-weights.test.ts` roda o recorte em todos os ícones do pacote e confere que cada
Map fica com `fill` e `regular` e continua executável.

**Pendente.** Conferir o tamanho do chunk `icons` no primeiro deploy (não houve build local).
`lume-workspace` (158 KB em brotli) e `index` (105 KB) não foram mexidos.

**Decisões.** Um plugin no build, e não um arquivo gerado de ícones: o código continua importando
o Phosphor normal e uma atualização do pacote não exige regenerar nada. Se o formato dos arquivos
mudar, o plugin devolve o código intacto e o teste falha. No `next dev` as dependências vêm
pré-empacotadas e ficam com todos os pesos, o que não muda nada na tela.
