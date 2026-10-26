# O aplicativo na linguagem da landing nova

Plano iniciado em 25/10/2026. A landing nova (`/`, antes `/re-home`, commit `2cd0849` no PR #74) passou a ser a única fonte de verdade para a interface, a sensação e a experiência do Lume. O `apps/web/DESIGN.md` foi reescrito com base nela, e a revisão do aplicativo inteiro (código e navegador, em desktop e em 390px, numa instância isolada) apontou o que ainda difere. Este plano reúne todos os ajustes.

Ele sucede o [plano da linguagem da landing anterior](plano-app-linguagem-landing.md), feito para a landing da noite.

Cada frente segue o mesmo formato: **Situação anterior**, **Feito**, **Pendente** e **Decisões**. A entrega é um commit por frente, todas as frentes no mesmo PR, e este documento é atualizado no commit de cada frente.

## Estado geral

| # | Frente | Tamanho | Estado |
| --- | --- | --- | --- |
| 1 | Primitivos: botão, pílula de escolha, campos, sobreposições, movimento | M | Feito |
| 2 | Logo novo, sem animação | M | Feito |
| 3 | Painel do Lume, sem o nascer do sol | M | Feito |
| 4 | Barra e abas | P | Feito |
| 5 | Telas do canvas: tipo, listas e restos da linguagem antiga | M | Feito |
| 6 | Plano e módulos extras | P | Feito |
| 7 | Caso e documento | M | Feito |
| 8 | Superfícies públicas: acesso, portal, convites, páginas legais, erros, e-mails, ícones | G | Feito |
| 9 | Tema escuro alinhado à landing | P | Feito |
| 10 | O produto cresce até a demo | G | Em andamento |
| 11 | Fechamento: DESIGN.md, demo e limpeza | P | Feito |

P, M e G são o tamanho relativo da frente. As frentes 1 a 4 vêm primeiro, porque mudam os primitivos e a moldura que as outras usam. A frente 10 é de produto: cada item tem implementação, testes e revisão próprios, e pode virar um PR à parte se crescer.

## Decisões tomadas

Decididas pelo dono do produto em 25/10/2026:

- **Tema claro e escuro.** O escritório mantém os dois temas: claro por padrão, escuro a um clique. A landing e as superfícies públicas continuam só claras.
- **Cabeçalho do painel: fica o atual.** Só o logo e os botões (Conversas anteriores, Nova conversa, Recolher). Sem o nome "Lume" e sem a linha de status que a demo desenha.
- **Sem "trabalhando" no logo.** O logo novo é sempre estático. O símbolo animado (Reflexo) sai de todo o app, e o trabalho do Lume aparece em outros sinais: a linha de trabalho na conversa, o plano, o ponto azul na aba e a faixa do caso.
- **O produto cresce até a demo.** O que `product-demo.tsx` mostra e o app ainda não faz vira trabalho de produto (frente 10), em vez de a demo ser redesenhada.
- **O nascer do sol sai.** O arco suave atrás da conversa vazia (`horizon-soft`) e os tokens `--horizon-*` deixam o app.

Decididas na revisão:

- A demo (`product-demo.tsx`) é o alvo visual do escritório, e as telas da landing são o alvo das superfícies públicas.
- Duas vozes: Geist na landing e nas superfícies públicas, Lora no escritório. Os papéis mono do escritório (datas, prazos, valores, números de processo) continuam em Geist Mono, como na demo.
- Listas de fatos (perguntas, o que um plano inclui, preços) têm linhas entre as linhas, como na landing. Listas de ação (`CanvasRow`, `DataTable`) continuam sem linhas.

## Como validar cada frente

- Rodar da raiz `pnpm lint`, `pnpm typecheck` e `pnpm test`.
- Rodar `pnpm build` nas frentes que mexem em rotas, manifesto ou configuração (frentes 2 e 8).
- Conferir no navegador, numa instância isolada do `verify-lume`, em desktop e em 390px: teclado, foco visível, estados de carregamento, vazio e erro, e os dois temas.
- Pedir aprovação antes de subir a instância ou o build. Ao final, desligar a instância e apagar o que ela criou.
- Capturas da revisão de 25/10/2026: `apps/web/.e2e/verify/20261025T090329-ab143e/`, fora do git.

---

## 1. Primitivos: botão, pílula de escolha, campos, sobreposições, movimento

### Situação anterior

- **`ui/button.tsx`.** O `default` desbota no hover (`hover:opacity-[.88]`) e desce 1px ao clicar (`active:translate-y-px`). Tem 32px e 13,5px de texto, sem altura de toque no celular, por isso as telas acrescentam alturas próprias: há 133 ocorrências de `h-11 md:h-…` e `max-md:h-11` em `Button`. O `lg` tem 34px.
  - A landing usa a pílula de tinta: `bg-primary`, `hover:bg-primary/85`, 14px de texto e `min-h-11 md:min-h-9`.
- **`Chip` (`canvas/canvas-controls.tsx:47-51`).** Desligado tem contorno; ligado, `bg-selected`. A landing usa `bg-secondary` com hover `selected` e, quando escolhido, tinta (`bg-primary text-primary-foreground`).
- **Seletores segmentados:** há cinco estilos diferentes.
  - `casos/view-toggle.tsx:18` e `agenda-filters.tsx:58-64`: trilho `bg-muted` com a opção em `bg-card`.
  - `vault-case-view.tsx:37`: botões outline colados com `-ml-px`, o escolhido em `bg-foreground`.
  - `google/email-smart.tsx:58-61`: grade quadrada.
  - `case-collaboration.tsx:104` e `:133`: `Button` outline com `aria-pressed`, que não mostra o escolhido.
- **Campos e diálogos.** `ui/input.tsx:10` tem 36px no celular, enquanto o select (`ui/select.tsx:47`) tem 44px. O botão de fechar do `ui/sheet.tsx:79` não tem 44px no celular.
- **Sobreposições.** `ui/popover.tsx:33` desliza e dá zoom. `ui/sheet.tsx:68` desliza com `duration-200 ease-in-out`. O diálogo só esmaece.
- **Paleta de comandos.** `ui/command.tsx:33-34` tem textos padrão em inglês ("Command Palette", "Search for a command to run..."). Também força `rounded-lg!` (`:23`, `:52`), usa `bg-muted` no item realçado (`:150`) e `tracking-widest` nos atalhos (`:170`).
- **Transições.** Há 48 `transition-colors` sem `ease-(--ease)` e só 6 com ele, inclusive nos primitivos (`canvas-page.tsx:50,111,118`, `canvas-controls.tsx:49,152`, `section-tabs.ts`, `office-bar.tsx:19,29`, `panel-header.tsx:8`, `composer.tsx:51,213`, `launcher.tsx:23`, `history.tsx:33`).

### Feito

- **`Button`** é a pílula de tinta da landing: `hover:bg-primary/85`, 14px, sem `opacity` nem `translate-y-px`.
  - O `default` tem 36px no computador e 44px no celular (`h-9 max-md:h-11`) e passou a ser o tamanho das ações das telas.
  - O `lg` tem 44px em qualquer largura, para os formulários públicos.
  - `sm`, `icon`, `icon-sm` e `icon-lg` chegam a 44px no celular sozinhos.
- **Alturas de toque repetidas.** Um script sobre a AST do TypeScript tirou as que as telas repetiam (`h-11`, `max-md:h-11`, `md:h-[34px]`, `size-11 md:size-8`…). Foram 431 edições em 104 arquivos, só em `<Button>` com `className` literal. No mesmo passo, os `size="lg"` das telas do escritório (34px) passaram ao `default`. As constantes `control = 'h-11 md:h-[34px]'` de Anúncios, Asaas, Integrações e WhatsApp saíram.
- **`Chip`** é a pílula da landing: 36px (44px no celular), 14px, `bg-secondary` com hover `selected` e, quando escolhido, tinta.
- **`ChoiceGroup`** (`canvas-controls.tsx`) é o único seletor segmentado. Substituiu o `Segmented` de `agenda-filters.tsx` (Agenda e Google pessoal), o `ViewToggle` de `casos/view-toggle.tsx`, os botões colados de `vault-case-view.tsx`, a grade de período de `email-smart.tsx` e os botões outline com `aria-pressed` de `case-collaboration.tsx`.
- **`Input`** com 44px no celular. O fechar do `Sheet` chega a 44px pelo próprio `Button`. O `SheetTitle` segue o `DialogTitle` (20px, 400).
- **Sobreposições.** `Popover` e `Sheet` só esmaecem, em 150ms. `DropdownMenu` e o diálogo já só esmaeciam.
- **`Command`.** Textos padrão em pt-BR ("Buscar no Lume", "Digite para buscar…"), cantos `rounded-xl`, item realçado em `accent` e atalhos sem `tracking-widest`. O `sidebar.tsx` também perdeu o "Toggle Sidebar".
- **Transições.** Os 69 `transition-colors` soltos, em 49 arquivos, ganharam `duration-150 ease-(--ease)` (só a curva onde já havia uma duração). `colorShift` em `canvas-controls.tsx` guarda a combinação para código novo.

### Pendente

- [ ] Conferir no navegador as telas com mais botões (Honorários, WhatsApp, Integrações, Perfil) em desktop e em 390px.

### Decisões

- A pílula de tinta da landing é o único primário. Não há variante "fade".
- O `lg` antigo (34px) era o tamanho de fato das ações de tela; ele virou o `default` de 36px, e o `lg` ficou com os 44px da landing.
- `xs` e `icon-xs` não crescem no celular: são para pontos densos que não são alvo de toque sozinhos.
- Os botões de envio e as `email-smart` com duração própria ficam para as frentes 3 e 5.

---

## 2. Logo novo, sem animação

### Situação anterior

- O logo novo (`LumeLogo`, Themis vendada com a faísca, máscara de `public/brand/lume-logo-claro.png`) só existe na landing, em `src/components/landing/lume-logo.tsx`.
- O app desenha o símbolo antigo (`LumeMark`, `public/lume-mark.png`) e sua animação (`LiveLumeMark`, `public/lume-reflexo.webp`). Isso acontece em:
  - Barra e celular: `office-bar.tsx:35` (aba ao vivo), `office-bar.tsx:104` (botão do Lume recolhido) e `phone-canvas.tsx:124` (pílula "Pedir ao Lume").
  - Painel: `panel-header.tsx:37` e `empty-state.tsx:144`.
  - Faixas de trabalho: `casos/case-strip.tsx:14` e `admin/admin-lume-strip.tsx:13`.
  - Outros componentes do escritório: `smart-options.tsx`, `agenda-suggestions.tsx`, `casos/item-card.tsx`, `document/rich-editor.tsx`, `office-activity.tsx`, `task-board.tsx`, `task-detail.tsx`, `nav-icons.tsx`, `logo.tsx` e `lume/lume-workspace.tsx`.
  - Superfícies públicas: `auth-shell.tsx`, `client-portal/portal.tsx` e `legal-document.tsx`.
- `lume-workspace.css:40-56` tem as regras da animação: inversão no claro, troca do símbolo parado pelo animado e a faixa que passa ao fazer hover nas Opções inteligentes.
- Ícones e arquivos de sistema ainda usam o símbolo antigo, branco sobre `#1b1b1a`: `src/app/icon.svg`, `src/app/favicon.ico`, `public/icons/*.png` (192, 512, maskable, apple-touch), `public/lume.svg`, os ícones de push em `public/sw.js:60,108` e a imagem embutida em `public/offline.html`.

### Feito

- `LumeLogo` mudou para `src/components/lume-logo.tsx`, centrado na máscara, e a landing importa de lá. Num quadrado (`size-4`), o desenho inteiro cabe dentro dele.
- O logo novo, parado, substituiu o símbolo antigo em todo o app: barra, painel, pílula do celular, faixas do caso e de Administração, Opções inteligentes, sugestões da Agenda, cartões do caso, editor, Atividade, tarefas, menu de módulos, aviso de dados da IA, acesso, portal e páginas legais.
- Os sinais de trabalho que substituem a animação:
  - aba ao vivo: ponto `bg-brand` de 8px no lugar do ícone, e ", o Lume está trabalhando" ou ", precisa de você" para leitores de tela;
  - botão do Lume recolhido: o logo com o ponto azul no canto, e o mesmo texto no nome do botão;
  - pílula do celular: "O Lume está trabalhando…" ou "O Lume precisa de você" em `brand-ink`;
  - Opções inteligentes: o logo parado, hover só de cor e o ponto azul enquanto trabalham;
  - linha de trabalho (`SmartWorking`): um spinner em `brand-ink` no lugar do símbolo.
- O avatar do estado vazio é o círculo `day-sky` de 40px com o logo branco. `--day-sky` passou a existir em `:root`.
- Saíram `lume-mark.tsx`, `live-lume-mark.tsx`, `logo.tsx` (sem uso), `public/lume-mark.png`, `public/lume-reflexo.webp`, `public/lume.svg` e as regras da animação em `lume-workspace.css`.
- Ícones novos por `scripts/generate-pwa-icons.ts`, com o logo inteiro em miniatura, sem recorte e sem fundo:
  - favicon, `icon.svg` (branco quando o navegador está escuro), `icon-192`, `icon-512` e os de push, que usam o 192;
  - o maskable e o da Apple ficam sobre o papel (`#FCFDFE`), porque as plataformas preenchem e recortam esses dois.
- O menu das Opções inteligentes perdeu o `label-mono` e o `square-dot`, e seus itens perderam o `hover-rise` de 500ms.

### Pendente

- [ ] `public/offline.html` ainda embute o símbolo antigo; sai na frente 8, junto com o resto da página.
- [ ] Conferir no navegador a barra, o painel, a pílula do celular e o favicon, nos dois temas.

### Decisões

- O logo é sempre estático, sem animação nem variante "trabalhando".
- Ícones com o logo inteiro em miniatura, sem fundo, em vez de um recorte quadrado (decisão do dono do produto, 25/10/2026).

- Os pontos azuis da aba e do botão recolhido, previstos para a frente 4, entraram aqui, porque substituem a animação que saiu.

---

## 3. Painel do Lume, sem o nascer do sol

### Situação anterior

- **Componentes não usados.** O painel vivo não usa os componentes de `lume-panel/` que batem com a demo. `agent-chat.tsx` importa só `UserMessage` de `messages.tsx` e mantém versões próprias:
  - **Aprovação.** `ApprovalStep` (`agent-chat.tsx:197-225`) tem `border-brand/40` mesmo depois da decisão, Confirmar antes de um Cancelar ghost e `size="sm"`. Não diz a quem a ação vai e não traz "O Lume só faz isso com a sua confirmação.". O `lume-panel/approval-card.tsx` está pronto e não é usado.
  - **Resposta.** Sai a 14,5px (`agent-chat.tsx:365`), e os botões (`:377`) usam `hover:bg-muted rounded-md` sem tooltip. O `AssistantMessage` de `messages.tsx` usa 15px.
  - **Passos.** Um passo isolado aparece dentro de `border-l border-brand/30 pl-3` (`agent-chat.tsx:346`), com o `ToolStep` em `text-subtle-foreground` (`:182`). O `ToolLine`, o `TurnSteps` e o `WorkingLine` de `messages.tsx` e `plan-card.tsx` não são usados.
  - **Plano.** `buildPlan` (`agent-chat.tsx:344`) é chamado sem o passo em andamento, então o plano nunca mostra o que está rodando.
- **Estado vazio** (`empty-state.tsx`):
  - o símbolo animado com 40px;
  - saudação a 28px com `leading-[1.15]` (`:145`); a demo usa 22px;
  - frase do dia a 15px (`:148`); a demo usa 14,5px;
  - sugestões em `rounded-full min-h-10 text-sm` com hover (`:154`); a demo usa linhas de 36px em 13,5px;
  - o arco do nascer do sol atrás (`ChatHorizon`, `:98-128`, `horizon-soft`).
- **Compositor** (`composer.tsx`):
  - o placeholder é "Pergunte ao Lume" (`:246`); a demo e o DESIGN.md usam "Peça algo ao Lume";
  - o envio desabilitado fica em `opacity-40`;
  - o hover do envio usa `opacity`, não `bg-primary/85`.
- **Cantos e telefone.** Os botões de ação de passos e aprovações têm quadrados `rounded-sm` no hover (`plan-card.tsx:26`, `messages.tsx:154`), e o cabeçalho do painel também (`panel-header.tsx:8`). O cabeçalho do plano fica `max-md:sr-only` no celular (`plan-card.tsx:66`), mas a demo no celular mostra "Plano do Lume · N de 4".
- **Tokens.** `--day-sky` só existe em `.landing-day` (`globals.css:366`), então `bg-day-sky` não pinta nada no app.

### Feito

- **Um só painel.** `agent-chat.tsx` passou a usar o `AssistantMessage` de `lume-panel/messages.tsx`, com `TurnSteps`, `ToolLine`, `WorkingLine` e `ApprovalCard`. Saíram as cópias locais (`ApprovalStep`, `ToolStep`, `ToolActivity`, `AssistantText`, as listas de jurisprudência, citações e fontes) e os contextos duplicados. O painel usa os de `chat-context.ts`.
- **O que só o painel vivo fazia foi para `lume-panel/`:**
  - os efeitos dos passos: abrir no canvas o que o Lume criou e recarregar o que mudou. `DocumentLinks` ganhou `step` e `changed`, e `toolStepsOf` em `plan.ts` lê os passos, com o resultado da aprovação;
  - no `ApprovalCard`, a revisão de páginas (`PageApprovalReview`), o conteúdo preparado e "Continuar esta proposta" (`SharedProposalContext`);
  - no `ApprovalCard`, a regra de revisão do Google do painel vivo: só o descarte e o fim do compartilhamento de evento dispensam revisão.
- **Plano.** Mostra o passo em andamento, porque o `useTurnPlan` passa o rótulo de trabalho ao `buildPlan`. O cabeçalho do plano aparece no celular.
- **Aprovação como na demo.** `rounded-lg`, 16px de padding, `border-brand` só enquanto espera, linha de contexto com o módulo, a frase "O Lume só faz isso com a sua confirmação.", Cancelar (outline) e Confirmar (tinta).
- **Estado vazio.**
  - O avatar `day-sky` veio da frente 2.
  - A saudação tem 22px, 400 e -0,015em, e a frase do dia 14,5px com `text-pretty`.
  - As sugestões são linhas de 36px em 13,5px.
- **O nascer do sol saiu.** Foram o `ChatHorizon`, o `horizon-soft` e os `--horizon-1/2/3` (claro e escuro). `--day-sky` existe em `:root` desde a frente 2.
- **Compositor.**
  - "Peça algo ao Lume" é o placeholder e o nome do campo. Acompanharam a sugestão do estado vazio, o atalho do caso (`vault-case-view.tsx`), o passo do onboarding e os roteiros de gravação.
  - O envio é tinta com hover `primary/85`, e fica em `primary/85` quando vazio ou indisponível, sem `opacity-40`.
  - Os controles são redondos.
- **Cantos.** Os botões de ação da resposta, do plano ("Abrir"), do histórico e das menções passaram a `rounded-full`. "Voltar ao mais recente" tem 36px sobre `card`, com hover `accent`.
- **Testes.** `tests/lume-plan.test.ts` cobre `toolStepsOf`: o passo que esperou uma aprovação confirmada vira concluído, cada chamada aparece uma vez e as chamadas sem resumo ficam de fora. `tests/agent-approvals.test.ts` testa o servidor e não mudou.

### Pendente

- [ ] Conferir no navegador uma conversa com plano, aprovação (inclusive uma página do caso e uma ação do Google), estado vazio e compositor, em desktop e em 390px.

### Decisões

- O cabeçalho mantém o desenho atual: logo e botões, sem nome nem status.
- O nascer do sol sai de vez do app. A conversa vazia fica sobre o vidro liso.

---

## 4. Barra e abas

### Situação anterior

- **Abas sobrepostas.** Com muitas abas, a faixa passa por baixo do relógio (`bar-clock.tsx`) e encosta no avatar, sem o esmaecimento do fim. Visto no navegador em 25/10/2026: "Perfil" sob "dom, 25 de out", e "Calendário" cortado colado no avatar.
- **Aba ao vivo.** A aba em que o Lume trabalha troca o ícone pelo símbolo animado (`office-bar.tsx:35`). A demo usa um ponto `bg-brand` de 8px.
- **Botão do Lume recolhido.** Mostra o símbolo animado (`office-bar.tsx:104`).
- **Busca.** Na barra, é só o ícone. A demo mostra a pílula "Buscar" com a tecla `Ctrl K`.
- **Avatar.** O gatilho tem `size-7` (`account-menu.tsx:28`), o único controle da barra abaixo de 32px.

### Feito

- **Abas.** A faixa esmaece nas duas pontas conforme a rolagem: 32px no começo quando rolada e 40px antes do relógio quando há mais abas. A aba aberta entra na vista longe dos esmaecimentos (`scroll-px-12`), e há 8px de folga antes do relógio. Na revisão, a aba Início sumia cortada sob o avatar, e a aba aberta encostava no relógio.
- **Aba ao vivo e botão recolhido.** O ponto azul e o texto para leitores de tela entraram na frente 2, junto com a saída da animação.
- **Busca.** O botão mostra a tecla `Ctrl K` (`⌘ K` num Mac) ao lado da lupa, numa pílula de 32px.
- **Avatar.** Tem 32px.

### Pendente

- [ ] Conferir no navegador com 10 ou mais abas, no claro e no escuro.
- [ ] A pílula "Buscar" completa da demo, se o lado do Lume ganhar espaço.

### Decisões

- A ordem da barra continua a atual (lado do Lume com Lume, menu, busca, sino, tema e avatar; abas; relógio). Da demo vêm o ponto da aba ao vivo e a tecla da busca.

---

## 5. Telas do canvas: tipo, listas e restos da linguagem antiga

### Situação anterior

- **Títulos em peso 500**, contra 400 na landing:
  - `case-collaboration.tsx:102,120,131` e `case-artifacts.tsx:21`;
  - `messaging/conversation.tsx:115` e `whatsapp/inbox.tsx:324`;
  - `google/drive-panel.tsx:153`, `gmail-panel.tsx:481,484` e `email-smart.tsx:54`;
  - `admin/admin-blocks.tsx:133`, `onboarding-tour.tsx:125` e `notification-panel.tsx:166`;
  - `ui/sheet.tsx:122` (`SheetTitle`).
- **Restos da linguagem antiga:**
  - `label-mono`, rótulo mono em maiúsculas: `email-smart.tsx:40,70,97,105`, `notification-panel.tsx:183` e `onboarding-tour.tsx:124` ("PRIMEIROS PASSOS");
  - `square-dot`: `email-smart.tsx:70`;
  - `page-title`: `gmail-panel.tsx:382`, `app/app/(office)/not-found.tsx:10`, `vault/files/[id]/page.tsx:41` e `[section]/page.tsx:28`;
  - `display`: `case-pages.tsx:36`, `document-workspace.tsx:365` e `document/publish-document.tsx:86`.
- **Sombras e cantos fora do padrão:**
  - anéis falsos com `shadow-[0_0_0_1px_var(--border)]` em `casos/item-card.tsx:31,46,83,114` e `casos/people-stack.tsx:13`;
  - `shadow-sm` em `admin/usage-charts.tsx:74`;
  - o holofote do onboarding com preto cru, `border-2` quadrado e escurecimento de 40% (`onboarding-tour.tsx:119`);
  - `rounded-2xl` em `notification-panel.tsx:164`, `feedback-dialog.tsx:107` e `onboarding-tour.tsx:122`.
- **Texto de leitura.** Nas telas, `text-pretty` e `text-balance` aparecem 0 vezes, `leading-relaxed` 9 vezes e larguras em `ch` 3 vezes. Os parágrafos explicativos têm 13,5px e nenhuma largura (`modules-section.tsx:58`, `billing-panel.tsx:80`).
- **Título de tela.** O `CanvasHeader` (`canvas-page.tsx:23`) usa `leading-[1.2] tracking-[-0.02em]`, mais solto que a landing, e o valor está copiado em `vault-case-view.tsx:214`, `vault-browser.tsx:65` e `vault-library.tsx:26`.
- **Listas de fatos.** Usam `border` (.09) em vez de `line` (.14): `vault-annexes.tsx:147,167`, `case-artifacts.tsx:27`, `document-workspace.tsx:508`, `feedback-dialog.tsx:197` e `notification-panel.tsx:179`.
- **Movimento.**
  - `email-smart.tsx:37-43,60,107-112` tem durações de 300ms a 500ms, `hover-rise` e uma seta que desliza.
  - `reveal.tsx` e `data-reveal` dão entrada animada em `vault-case-view.tsx:199,211`, `profile/profile-page.tsx:205` e `app/app/(office)/[section]/page.tsx:27-29`.
- **Rótulo de demonstração.** "Demonstração com dados fictícios" é texto solto em `tutorial/[videoId]/page.tsx:35`.

### Feito

- **Títulos.** Os títulos de 16px para cima (`h1` a `h3`, `DialogTitle`, `SheetTitle`) passaram a 400, com o tracking do tamanho onde faltava. Foram 28 títulos, por script. Os títulos pequenos (14px) continuam em 500, como ênfase, e os de 600 do portal passaram a 500. Os `SheetTitle` com `text-base` seguem o `DialogTitle` (20px).
- **Título de tela.** `viewTitle` em `canvas-page.tsx` (28px/34px, `leading-[1.1]`, -0,025em, `text-balance`) é usado pelo `CanvasHeader` e pelas telas que desenham o próprio `h1`: Cofre, caso, Biblioteca, arquivo do Cofre, Escritório (associados), convite de colaboração e "Página não encontrada" do escritório.
- **Restos da linguagem antiga no escritório:**
  - `label-mono` e `square-dot` saíram do onboarding ("Primeiros passos"), das notificações (a hora virou mono comum), das Opções inteligentes (frente 2) e do resumo de e-mails;
  - `page-title` e `display` saíram de E-mails, das Páginas do caso, da prévia de publicação e da página de módulo "Em breve", que passou a `CanvasPage` e `CanvasHeader`.
- **Sombras, cantos e sobreposições.**
  - O `shadow-sm` do gráfico de uso virou `--shadow-float`.
  - Notificações, feedback e onboarding passaram a `rounded-xl`, e o feedback perdeu o `backdrop-blur`.
  - O holofote do onboarding perdeu a borda quadrada e o preto a 45%: tem cantos `rounded-xl`, contorno `ring` e `overlay` a 25%, e o fundo do diálogo de boas-vindas também tem 25%.
- **Aviso de dados da IA.** Saiu a faixa `border-l-2`. O título passou a 28px, 400, e o texto a 15px com `text-pretty`.
- **Listas.**
  - Notificações: as linhas perderam as divisórias e ganharam hover `accent`, e as abas usam `sectionTab`.
  - Listas de fatos em `line`: relatos do feedback, revisão e resultado de anexos, artefatos do caso e pontos do resumo de uma conversa.
- **Movimento.**
  - O resumo de e-mails perdeu o hover de 500ms que deixava o texto branco sobre branco (`hover:text-brand-foreground` com o `hover-rise`, que nem existia mais) e a seta que deslizava. As linhas agora têm hover `accent` em 150ms.
  - As escolhas do feedback passaram a 150ms.
  - `reveal.tsx` e todo `data-reveal` saíram do escritório: Cofre, caso, Biblioteca, Perfil e página de módulo.
- **Tutorial.** "Demonstração com dados fictícios" é o `Pill` muted ao lado da nota.

### Pendente

- [ ] Parágrafos explicativos a 15px com `max-w-[60ch] text-pretty` em todas as telas. Por ora entraram no aviso da IA, no resumo de e-mails e na tela Plano (frente 6); falta uma passada tela a tela.
- [ ] Apagar `display`, `page-title`, `label-mono` e `square-dot` de `globals.css` depois da frente 8, que tira os últimos usos (páginas públicas, `TermsGate`).
- [ ] Conferir no navegador o onboarding, as notificações, o feedback e o resumo de e-mails.

### Decisões

- Os números de KPI e de tabela continuam em Geist Mono, como na demo. O `tabular-nums` em Geist é da landing.

---

## 6. Plano e módulos extras

### Situação anterior

A tela Plano (`billing-panel.tsx`, `modules-section.tsx`) mostra os mesmos dados da seção de planos da landing, mas com outra cara:

- o preço do plano fica em tiles de KPI com borda, em mono (`billing-panel.tsx:75-78`);
- os módulos extras ficam num `DataTable` sem linhas, com a coluna "Por mês" em mono (`modules-section.tsx:44-45`);
- os parágrafos têm 13,5px sem largura.

A landing usa:

- um bloco `rounded-4xl bg-muted` com o Plano Lume, o preço a 40px e o que o plano inclui numa lista com linhas e `Check`;
- um painel `rounded-xl bg-card` sem borda com os módulos extras, numa lista de fatos com "por mês" depois de cada preço.

### Feito

- **O bloco da landing.** A tela Plano tem um bloco `rounded-4xl bg-muted` com o Plano Lume:
  - preço a 40px em `tabular-nums` e "por mês, por escritório";
  - o prazo numa lista de fatos;
  - o parágrafo da cobrança a 15px;
  - o que o plano inclui, com `Check` e linhas `line`;
  - "Pagar um mês" (ou "Adicionar um mês") como pílula de tinta de 44px. Ela saiu do cabeçalho.
- **Módulos extras** no painel `rounded-xl bg-card` ao lado. É uma lista de fatos com o estado de cada módulo ("Não contratado", "Ativo até…", "Cortesia até…"), o preço com "por mês" e "Contratar mês" ou "Adicionar mês". O `id="modulos"` continua, para o link de `module-locked.tsx`.
- **Largura.** As duas colunas dependem de uma consulta de contêiner (`@4xl`), porque a coluna do canvas tem 880px: em telas comuns o painel fica embaixo do plano, e a lista do que o plano inclui fica em duas colunas a partir de `@xl`.
- **Uma fonte para o que o plano inclui.** `PLAN_NAME` e `PLAN_INCLUDES` estão em `lib/billing/plan-copy.ts`, que o navegador pode importar. A landing e a tela Plano usam essa fonte, e `office-billing.ts` reexporta `PLAN_NAME`.
- Uso e Pagamentos continuam como estavam, abaixo do bloco.

### Pendente

- [ ] Conferir com um plano ativo e com um módulo contratado, que a instância de verificação não tem (pagamentos desligados).

### Decisões

- Esta é a única tela do escritório em que preço é fato, por isso usa o padrão da landing (`tabular-nums` em Lora) e não o mono.
- Os preços dos módulos vêm da mesma consulta da página (`modulePrices()`), que lê o banco como o resto da tela; se ela falhar, a tela inteira mostra o erro dela. Por isso não há uma frase própria para preço que não carregou.

---

## 7. Caso e documento

### Situação anterior

- **Grade "Tudo" do caso** (`case-pages.tsx:43-48`): cartões com `md:rounded-xl` (24px), borda e hover no cartão inteiro, prévia de 112px em `bg-muted` com um ícone genérico grande, e linhas com `border-b` no celular. A demo (`CaseView`) usa cartões `rounded-lg border-border bg-card`, prévia de 88px em `bg-muted/70` com a miniatura da página, e `border-brand` no que o Lume leu.
- **`casos/item-card.tsx:80-82`:** prévia de 118px em `bg-canvas`, e a etiqueta do Lume em `rounded-sm` com anel falso.
- **Código morto.** A rota do caso desenha `vault-case-view.tsx` e `case-pages.tsx`. `casos/case-header.tsx` e `casos/case-sections.tsx` não são importados por ninguém.
- **Documento** (`document-workspace.tsx`), comparado com a demo (`DraftView`):
  - o título usa `display` (`:365`);
  - as abas Editar e Página têm sublinhado azul (`:398`), enquanto as abas de seção usam linha de tinta;
  - os avisos são caixas com faixa `border-l-2 border-l-brand` (`:408`, `:413`);
  - as citações ficam dentro de "Fontes e citações", fechado (`document-comments.tsx:152`).

  A demo mostra uma linha de status em `brand-ink` com ícone ("Minuta pronta para revisão · 3 citações conferidas") e a lista "Citações conferidas", com `CircleCheck` e "confere com a fonte".

### Feito

- **Grade "Tudo" do caso.** `case-pages.tsx` passou a usar o `ItemGrid` e o `ItemCard`, os mesmos da Biblioteca e das pastas. Páginas mostram as primeiras linhas (sem repetir o título). Arquivos mostram a folha, ou as imagens quando são fotos, e o mesmo `documentMeta` com a falha em vermelho. No celular, as linhas não têm `border-b`.
- **`ItemCard` no cartão da demo.**
  - `rounded-lg` com borda, prévia de 88px em `bg-muted/70`, folha de 54% com linhas de 3px em `border-strong`, nome a 12,5px e meta a 11,5px, em colunas de 200px a 12px.
  - A etiqueta do Lume virou pílula `rounded-full` em `brand-ink` sobre `card` com `--shadow-float`.
  - O ••• flutua com o mesmo `--shadow-float`.
  - Saíram os anéis falsos (`shadow-[0_0_0_1px_var(--border)]`).
- **Código morto.** Saíram `casos/case-header.tsx` e `casos/case-sections.tsx`.
- **Documento.**
  - O título perdeu o `display` e tem 22px/26px, -0,02em.
  - As abas Editar e Página usam `sectionTab` (linha de tinta), como as abas de seção.
  - Os avisos "Pedido enviado ao Lume" e "O Lume alterou este documento" viraram linhas de status em `brand-ink`, com ponto azul ou ícone, sem caixa nem faixa `border-l-2`.
- **"Citações conferidas".** O componente novo `document/checked-citations.tsx` fica no topo da coluna de comentários (e na folha do celular). Ele lê a última conferência guardada com `GET /api/artifacts/:id/citations`, rota que já existia e que a interface não usava. Mostra as citações que conferem, com `CircleCheck` em `brand-ink` e "confere com a fonte", e conta as que precisam de atenção nos comentários. Avisa quando a conferência é de uma versão anterior e relê depois de "Conferir citações".

### Pendente

- [ ] "Citações conferidas" no navegador com um documento real conferido (a instância de verificação não tem IA, então não há conferência).
- [ ] O cabeçalho da grade "Tudo" ainda põe "Nova página" numa linha própria, abaixo de "Nova pasta" e "Enviar arquivos". As três ações podem ficar na mesma linha.
- [ ] A lista de versões do documento é uma lista de ações e manteve as divisórias, à espera de revisão.

### Decisões

- Os comentários continuam sendo a forma da revisão. A lista de citações conferidas soma à coluna e não a substitui.

---

## 8. Superfícies públicas: acesso, portal, convites, páginas legais, erros, e-mails, ícones

### Situação anterior

- **`auth-shell.tsx`** (recuperação de senha, entrada e convite do cliente) ainda é o herói da landing anterior:
  - gradiente `from-[#0D5093] to-[#12569E]` (`:14`, `:17`);
  - `themis.webp` (`:16`);
  - `LumeMark` (`:22`);
  - título em 500 a 40/52px (`:26`).
- **Portal do cliente** (`client-portal/portal.tsx`): `bg-[#F1F5FA]` (`:79`), faixa em gradiente `from-[#0D5093] to-[#1F6FCC]` (`:82`) e `LumeMark` (`:87`).
- **Cartão de acesso** (`access-card.tsx:21,29,30`): hex da paleta anterior (`#0D1B2E`, `#1A2B44`).
- **Cor do navegador.** O `manifest.ts:13-14` usa `#1A1918`, então a tela de abertura do app instalado é escura. O `theme-color` das telas de acesso e do portal é branco sobre o céu (`layout.tsx`, `theme-provider.tsx:14-15`).
- **Páginas legais** (`legal-document.tsx`): `LumeMark` (`:29`), `ThemeSwitch` (`:32`), título em `display` (`:37`), barra lisa e rodapé empilhado.
- **Convite e resgate de mensagem** (`invite/[token]/page.tsx:9`, `messages/claim/[token]/page.tsx:16`): para quem não entrou, é uma página solta com `page-title` em Lora, sem logo e sem moldura, que segue o tema do escritório e pode abrir escura.
- **Erros.** `not-found.tsx:6` e `error.tsx:9` aparecem em Lora `page-title`, com botão outline e sem logo. `global-error.module.css:19,35` usa Lora, botão com `border-radius: 0` e `color-scheme: light dark`.
- **Recuperação** (`password-recovery-form.tsx:86`): `Button` padrão, sem os campos e a pílula de 44px do cartão de acesso.
- **E-mails transacionais** (`lib/auth-email.ts:22-34`, `lib/client-portal/emails.ts:22-34`): Arial, o nome "Lume" em texto no lugar do logo, faixa `#1764D2`, neutros quentes (`#FDFDFB`, `#EBEAE7`, `#1C1B19`) e botão de 6px.
- **Página offline** (`public/offline.html`): `--brand: #d97757` (terracota), fonte do sistema, variante escura e o símbolo antigo embutido.
- **Comentário desatualizado:** `globals.css:358-361` ainda cita a landing anterior.

### Feito

- **`AuthShell` como o herói da landing.**
  - `bg-day-sky` com `sky-lines`.
  - O filme (`HeroVideo`, importado de `landing-sections.tsx`, onde já era exportado) no computador, espelhado, com o azul do céu sobre o lado esquerdo.
  - O logo e "Lume" em branco.
  - O título em 400, de 28px a 40px.
  - O cartão `rounded-xl` com `--shadow-float`.
  - Os envios da recuperação de senha e do portal são `Button size="lg"` (44px).
- **Cor do navegador.** `viewport.themeColor` é `#0063B8` na recuperação, no `/client` (acesso e portal) e nos convites. O manifesto tem `background_color` `#FCFDFE` e `theme_color` `#0063B8`.
- **Portal do cliente nos tokens.** `bg-canvas`, faixa `bg-day-sky`, título em 400 e seções como pílulas de escolha.
- **Cartão de acesso nos tokens.** `text-foreground` e a pílula de tinta (`bg-primary`, hover `primary/85`) no lugar dos hex da paleta anterior.
- **Convites e resgate de mensagem dentro do `AuthShell`,** para quem entrou e para quem não entrou. Sem sessão, mostram "Entrar" (tinta) e "Criar conta" (outline) em 44px. Com sessão, o convite de colaboração (`InvitationAcceptance`) e a confirmação do endereço (`AddressClaim`) ficam no cartão.
- **Moldura pública** (`landing/public-frame.tsx`):
  - `PublicHeader`, a pílula de vidro da landing fixa no topo;
  - `PublicHeaderLinks` e `PublicFooter`, também usados pela própria landing, que perdeu as cópias;
  - `PublicPage`, que junta tudo em `landing-day` e Geist.
- **Páginas legais** em `PublicPage`.
  - Título em 400 de 40px a 64px.
  - "Documentos legais · Versão" e "Nesta página" em caixa normal, no lugar do `label-mono`.
  - Índice com números em `tabular-nums`, texto a 16px com `text-pretty` em 68ch e divisórias `line`.
  - Sem `ThemeSwitch`.
- **Não encontrada** (raiz) em `PublicPage`.
- **Erro** (raiz) na mesma luz e voz, com o logo e "Tentar novamente", mas sem "Entrar" e "Criar conta".
- **`global-error`.** Só claro, fonte sem serifa do sistema, título em 400 e botão em pílula com hover de 150ms.
- **`TermsGate`** em `landing-day` e Geist, com o logo, título em 400 e a pílula de tinta de 44px.
- **E-mails.** Moldura única em `lib/email-frame.ts`: fundo de papel, cartão branco de 24px sob uma faixa de 6px do céu, o logo em tinta ao lado de "Lume", título em 400, botão em pílula e pilha Geist com reserva do sistema. Ela serve:
  - cadastro e confirmação de troca de e-mail (`auth-email.ts`);
  - o aviso ao endereço atual e a recuperação de senha, que antes eram HTML solto em `auth.ts` e agora são `emailChangeNotice` e `passwordResetEmail`;
  - o convite e os avisos do portal.
- **`offline.html`.** Só claro, nos tokens. O logo vem do ícone de instalação que o worker guarda (`/icons/icon-192.png`), e com isso saíram 190 KB de imagem embutida.
- **Limpeza.** Saíram `public/media/themis.webp` e os utilitários `display`, `page-title`, `label-mono` e `square-dot` de `globals.css`, que ninguém mais usa. O comentário de `:root:has(.type-lora)` foi corrigido.
- **Testes.** `tests/auth-email.test.ts` cobre a moldura: o logo vem do site, a URL vai escapada no HTML e o e-mail digitado pela pessoa nunca entra como HTML.

### Pendente

- [ ] `pnpm build`, deixado para o CI por decisão do dono do produto (a máquina não aguenta o build local).
- [ ] Conferir um e-mail real num cliente de e-mail (a instância de verificação não envia e-mails).
- [ ] `public/media/lacre.webp` e `public/media/papeis.webp` não são referenciados por nenhum arquivo; confirmar com quem fez a landing antes de apagar.

### Decisões

- Toda superfície pública é só clara e fala Geist.
- Lume Labs (`/labs`) continua a exceção escura, de propósito. Só ganha o logo novo, se o dono do produto quiser.
- PDFs exportados (`lib/pdf-themes/`) são documentos do escritório e ficam fora desta frente.
- O erro da raiz não mostra "Entrar" e "Criar conta": ele também aparece para quem está no escritório, e os dois levariam a pessoa de volta ao acesso.
- O `HeroVideo` continua em `landing-sections.tsx`, onde já era exportado. Movê-lo não muda nada para quem usa.

---

## 9. Tema escuro alinhado à landing

### Situação anterior

O escuro mistura duas famílias:

- **Neutros quentes** da landing antiga: `--background #1A1918`, `--card #222120`, `--muted #2A2927` e `--foreground #E2E0DB`.
- **Azul frio** da landing nova: `--brand #6AA8F0` e o `--office-sky` noturno azul.

A landing é só clara, então não há uma referência escura direta. A tinta dela (`#121A26`) e o céu (`#0063B8`) apontam para uma noite fria.

### Feito

- **Neutros frios** derivados da tinta da landing, no lugar dos cinzas quentes:

  | Token | Antes | Depois |
  | --- | --- | --- |
  | `background` | `#1A1918` | `#0F141C` |
  | `card`, `popover` | `#222120` | `#151B25` |
  | `muted`, `secondary`, `panel` | `#2A2927` | `#1C2430` |
  | `pane` | `#1E1D1B` | `#121821` |
  | `canvas` | `#0E0D0C` | `#0A0E14` |
  | `foreground` | `#E2E0DB` | `#E3E8EF` |
  | `primary` / `primary-foreground` | `#F3F1EC` / `#161514` | `#EEF2F7` / `#0F141C` |
  | `muted-foreground` | `#A19F9B` | `#9AA6B6` |
  | `subtle-foreground` | `#8A8884` | `#8794A6` |
  | `sidebar` | `#131211` | `#0C1118` |

- **Contraste calculado.**
  - `muted-foreground`: 7,5:1 no fundo e 6,3:1 em `muted`.
  - `subtle-foreground`: 6:1 no fundo e 5,1:1 em `muted`. Antes eram 4,96:1.
  - `brand-ink`: 9,4:1.
- **Acompanharam os neutros** o `--select-chevron`, os `sidebar-*` e o `theme-color` escuro (`#0F141C`, em `ThemeColor`).
- **`--day-sky` no escuro** é o mesmo `#0063B8` (definido na frente 2): o avatar do Lume, com o logo branco, funciona sobre os dois fundos.
- **Conferido no navegador:** Início, painel, caso e Agenda no celular, no escuro.

### Pendente

- [ ] Passar as outras telas no escuro, uma a uma (E-mails, Mensagens, documento, Administração).
- [ ] Na Agenda, no celular, a barra de filtros quebra em duas linhas (`flex-wrap`); o DESIGN.md pede rolagem lateral. Isso vem de antes, e os chips maiores da frente 1 deixaram mais visível.

### Decisões

- Os dois temas ficam no escritório (decisão de 25/10/2026).
- Os cinzas frios propostos foram aprovados pelo dono do produto em 25/10/2026.

---

## 10. O produto cresce até a demo

### Situação anterior

A demo da landing mostra comportamentos que o produto não tem. O dono do produto decidiu que o produto cresce até eles:

1. **Plano antecipado.** A demo lista os quatro passos desde o começo, inclusive os pendentes. O app só conhece passos feitos, em andamento, que esperam a pessoa, que falharam ou foram cancelados (`plan.ts`). O modelo decide um passo por vez e não há uma ferramenta de plano.
2. **"Lido pelo Lume".** Na demo, os arquivos que o Lume lê acendem (`border-brand`) e ganham a pílula "Lido pelo Lume", e a página do caso mostra "atualizada pelo Lume há 1 h". No app, o comando `touch` (`canvas-protocol.ts`) só marca a aba, e só durante a vez.
3. **Escrita ao vivo.** Na demo, a minuta abre na aba, o texto aparece enquanto o Lume escreve, e a linha "O Lume está escrevendo · seção 2 de 3" acompanha. No app, o documento abre já escrito, e a etapa de redação não manda progresso.
4. **Citações ao vivo.** Na demo, cada citação é sublinhada em azul e preenchida ao ser conferida, e a lista "Citações conferidas" aparece com "confere com a fonte". No app, a conferência roda depois da resposta e só as citações com problema viram comentários.
5. **Frase do dia com publicações.** A demo diz "Chegou uma intimação nova do TJSP e a réplica do caso Silva vence na sexta." A frase do app (`empty-state.tsx:67-94`) lê só tarefas e reuniões.
6. **Celular.** Na demo, o canvas aparece enquanto o Lume escreve, com a faixa de abas, e a conversa volta quando a minuta fica pronta. No app, um lugar que o Lume abre espera atrás da conversa, e o canvas do celular não tem abas.

### Feito

5. **Frase do dia com publicações.**
   - A montagem é uma função pura, `daySentence` em `lib/day-sentence.ts`. Segue a ordem publicação nova, prazo e reunião, e junta tudo numa frase só: "Chegou uma publicação nova do caso Silva, a tarefa “Réplica” do caso Silva vence hoje e há uma reunião às 15:00.".
   - O painel lê os alertas de Processos (`k5_judicial_list_alerts`, só os `new_publication` não lidos). Quando o módulo não está disponível, a chamada é recusada e a frase o deixa de fora.
   - Lê também a tarefa mais próxima, com o nome do caso, e a próxima reunião. Uma tarefa vencida diz "está atrasada".
   - `tests/day-sentence.test.ts` cobre a ordem, as contagens, o atraso e o dia sem nada.

6. **Celular, a faixa de abas.** `PhoneTabs` (`shell/phone-canvas.tsx`) fica sob o cabeçalho do canvas do celular. É uma linha que rola de lado, com as abas do canvas em pílulas de 44px, a aberta em `muted` e o ponto azul na aba em que o Lume trabalha, com o mesmo texto para leitores de tela da barra.

1. **Plano antecipado.**
   - A ferramenta nova `k5_ui_plan` (só para o agente, sempre disponível, também nos casos compartilhados) recebe de 2 a 8 passos, cada um com título e módulo, e não executa nada.
   - O passo vira a parte `data-plan`, guardada com a mensagem.
   - `buildPlan` junta os passos declarados com as chamadas reais: cada chamada marca o primeiro passo ainda aberto do mesmo módulo e herda o título dele; chamadas que o plano não previa vêm depois. Passos declarados que nada alcançou ficam `pending` enquanto a vez roda e `cancelled` quando ela termina. O rótulo de trabalho só vira passo quando nenhuma chamada aparece em andamento.
   - O `PlanCard` mostra o passo pendente com `Circle` em `border-strong` e o título em `muted-foreground`, e o resumo conta os pendentes ("1 de 4 concluídas").
   - As instruções do agente (`toolInstructions` em `chat-turn.ts`) pedem o plano para três ou mais etapas e não para pedidos de um ou dois passos.
   - `tests/lume-plan.test.ts` cobre o plano declarado ao vivo e depois de terminado.

2. **"Lido pelo Lume", ao vivo.**
   - Do lado do servidor, `readTouches` (`canvas-protocol.ts`) transforma em `touch` cada arquivo do Cofre que uma ferramenta de leitura devolveu: o documento de `k5_vault_get_document`, a fonte de `k5_knowledge_get_source` e os documentos de onde `k5_knowledge_search` tirou trechos (até seis por chamada, sem repetir). `chat-turn.ts` manda um comando por arquivo.
   - No painel, esses `touch` vão para um estado em memória (`lume/lume-reads.ts`), separado da aba marcada, que continua sendo a do lugar em que a vez trabalha.
   - O `ItemCard` acende o arquivo lido: borda `brand` e a pílula "Lido pelo Lume", e no celular "· Lido pelo Lume" na meta.
   - As marcas duram a vez e só saem quando a pessoa sai do caso (o lugar vai para o fundo ou fecha) ou faz um novo pedido.
   - `tests/canvas-protocol.test.ts` cobre os três formatos, a repetição, o limite e as ferramentas que não marcam nada.

### Pendente

1. **Plano antecipado**
   - [ ] Conferir com conversas reais que o modelo declara o plano só quando ele ajuda (a instância de verificação não tem IA).
2. **"Lido pelo Lume"**
   - [ ] Meta persistente "atualizada pelo Lume há 1 h". Hoje não há de onde lê-la: as escritas do Lume entram na Atividade como `agent.action`, sem recurso (`office-audit/capabilities.ts`). É preciso dar recurso a esses eventos (páginas do caso e documentos), ou guardar a autoria da versão, e só então mostrar a meta.
   - [ ] Conferir no navegador com uma conversa real que lê arquivos de um caso.
3. **Escrita ao vivo no documento**
   - [ ] A redação de minuta manda progresso por seção num comando novo do `data-canvas` (por exemplo `progress`, com o documento, a seção e o total), transitório como os outros.
   - [ ] O documento abre na aba no começo da redação, em modo leitura, e recebe o texto por seção. A linha de status mostra "O Lume está escrevendo · seção N de M" com o ponto azul.
   - [ ] Ao terminar, salva como hoje e volta ao modo de edição. Reload no meio da redação mostra o que já foi salvo.
   - [ ] Testes do protocolo e do caminho de salvar.
4. **Citações ao vivo**
   - [ ] A conferência das citações de uma minuta roda logo depois da escrita, dentro da mesma vez, com progresso por citação.
   - [ ] No texto, a marca azul por baixo da citação aparece ao ser encontrada e é preenchida ao ser conferida (decorações do editor, como os comentários; nunca no Markdown nem no Word).
   - [ ] A lista "Citações conferidas" da frente 7 mostra o estado de cada uma. A linha de status fecha em "Minuta pronta para revisão · N citações conferidas".
   - [ ] Testes da conferência na vez e das decorações.
5. **Frase do dia com publicações:** feito. Os alertas não trazem o tribunal, então a frase nomeia o caso ("do caso Silva") em vez do tribunal ("do TJSP").
6. **Celular**
   - [ ] Enquanto o Lume escreve um documento, o canvas aparece no celular com o documento ao vivo. Quando a escrita termina, ou quando uma aprovação espera, a conversa volta. A pessoa pode trocar a qualquer momento.
   - [ ] Revisar o DESIGN.md (Phone) e conferir no navegador com teclado virtual e áreas seguras.

### Decisões

- O produto cresce até a demo (decisão de 25/10/2026). A demo não muda.
- Cada item pode ser entregue sozinho, nesta ordem sugerida: 5, 2, 1, 6, 3 e 4. Os dois últimos dependem do pipeline de redação e são os maiores.
- Os itens 3, 4 e a parte "ao vivo" do item 6 ficaram para depois, de propósito.
  - **Por quê.** A redação (`draftDocument` em `documents/conversation-drafting.ts`) é uma única chamada estruturada (`generateStructured`, `maxSteps: 1`) que devolve o documento inteiro de uma vez, sem transmissão. Não há seção a anunciar nem texto parcial a mostrar.
  - **O que exige.** Escrever ao vivo pede trocar essa chamada por uma transmitida ou por seção, criar o documento antes do texto, mandar o progresso num comando novo do `data-canvas` (`progress`) e só então mostrar as citações sendo conferidas.
  - **Por que não agora.** É uma mudança no modelo de redação jurídica e no custo de cada minuta. Ela precisa ser validada com conversas reais, e a instância de verificação não tem IA.
  - **Celular.** Pela mesma razão, o canvas do celular ainda não aparece sozinho durante a escrita: sem texto parcial, o documento só existe pronto.

---

## 11. Fechamento: DESIGN.md, demo e limpeza

### Situação anterior

O DESIGN.md foi reescrito em 25/10/2026 com base na landing nova. Ele lista em "What the demo shows" o que a demo promete e o produto ainda não faz.

### Feito

- **DESIGN.md em dia.** Cada frente atualizou o documento no próprio commit. Este fechamento acrescentou à lista do `brand` o arquivo lido e a linha de status do documento, e à revisão de documentos a lista "Citações conferidas". Em "What the demo shows" ficaram só os itens ainda não entregues: a meta persistente, a escrita e as citações ao vivo, e o canvas do celular durante a escrita.
- **A demo e o app** foram conferidos lado a lado: aprovação, plano (agora com os passos pendentes), compositor ("Peça algo ao Lume" e o envio em tinta), abas com o ponto azul, a faixa de abas no celular e o logo parado. A demo não mudou.
- **Plano anterior.** `docs/plano-app-linguagem-landing.md` está marcado como substituído por este, e o conteúdo dele ficou como histórico.
- **Busca final por restos.** `LumeMark`, `lume-reflexo`, `horizon`, `label-mono`, `page-title`, `display`, `square-dot`, `#0D5093`, `#0D1B2E`, `#12569E`, `opacity-[.88]`, `hover-rise` e `transition-colors` sem curva: nenhum uso no app.

### Pendente

- [ ] Os itens adiados da frente 10 (escrita e citações ao vivo, meta persistente, canvas do celular durante a escrita), quando entrarem.

### Decisões

—
