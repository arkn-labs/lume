# O aplicativo na linguagem da landing

> Substituído em 25/10/2026 pelo [plano do aplicativo na landing nova](plano-app-na-landing-nova.md). Este documento fica como histórico da linguagem da landing anterior.

Plano iniciado em 18/10/2026, depois da revisão da landing recriada ([plano da landing](plano-landing-recriada.md)). O dono do produto pediu que o escritório inteiro adote a linguagem de design da landing, inspirada no Hark.

Cada frente segue o mesmo formato: **Situação anterior**, **Feito**, **Pendente** e **Decisões**.

## Estado geral

| Frente | Estado |
| --- | --- |
| Fundação: tipo, cantos, céu, vidro, pílulas, shell, painel e canvas | Feito; aguardando revisão |
| Noite e nascer do sol no app | Feito; aguardando revisão |
| Telas, uma a uma | Pendente |

## Decisões tomadas

- Fonte: Lora em todo o escritório, como na landing. Os papéis mono (datas, prazos, valores, números de processo) continuam em Geist Mono, para alinhar em colunas.
- Fundo: o céu da landing, bem suave, atrás do painel e do canvas no computador. O painel do Lume é vidro; o canvas é papel com cantos de 28px. No celular o fundo continua liso.
- Tema escuro: continua, com um céu noturno sobre uma brasa baixa e o vidro escuro.
- Entrega: a fundação primeiro, revisada na instância, e depois as telas.

## Fundação

### Situação anterior

Geist em tudo, títulos em peso 600, cantos de 6px a 16px, o escritório sobre `canvas` (cinza quente liso), o painel em `pane` com borda e sombra, o canvas com borda, botões e campos retangulares.

### Feito

- `globals.css`: `font-sans`, `font-serif` e `font-heading` em Lora, sem tracking extra no corpo; cantos novos por papel (12px linhas, 18px cartões, 24px diálogos e compositor, 28px painel e canvas); `--office-sky` e `--glass-edge` nos dois temas; `glass` com borda por tema; `page-title` em Lora 400; selects nativos em pílula.
- `layout.tsx`: o Geist sans saiu; ficam Lora e Geist Mono.
- Shell (`office-shell.tsx`, `office-bar.tsx`, `lume-workspace.css`, `panel-motion.ts`): o céu como fundo, o painel em vidro, o canvas em papel com sombra, abas e botões da barra em pílula, a aba ativa em vidro.
- Primitivos (`button`, `input`, `textarea`, `select`, `picker-trigger`, `input-group`): botões e campos em pílula.
- Canvas e painel: títulos de tela em 34px peso 400, seções em 17px, diálogos em 20px, a saudação do painel em 28px, o compositor e a mensagem da pessoa com cantos maiores, `Chip` e os seletores segmentados em pílula.
- Todos os `font-semibold` do app viraram `font-medium`; os títulos de tela que desenham o próprio `h1` seguem o `CanvasHeader`.
- `DESIGN.md` descreve a fundação.

### Pendente

A revisão do dono do produto na instância.

## Noite e nascer do sol no app

### Situação anterior

A landing passou a ser só noite, com o arco do nascer do sol como motivo (ver o [plano da landing](plano-landing-recriada.md)). O app abria no tema claro, e o céu escuro do escritório era azul sobre uma brasa baixa, sem o arco.

### Feito

- O app abre no tema escuro (`defaultTheme="dark"`); o claro continua no seletor e fica salvo para quem escolher. O manifesto e a primeira pintura usam o chão escuro (`#1A1918`). `ThemeColor` não mexe mais na cor da barra na landing.
- `--office-sky`: no escuro, o azul da noite da landing. ~~Nos dois temas, o arco baixo atrás do painel.~~ Revisto em 18/10/2026: o arco saiu do fundo também. As cores da borda viraram tokens por tema (`--horizon-1`, `--horizon-2`, `--horizon-3`), usados só no chat.
- `horizon-soft` (em `globals.css`): o arco discreto do escritório, só a borda sobre a superfície onde está, sumindo no pé.
- O arco aparece atrás da marca na conversa vazia do painel. ~~Também nas telas vazias do canvas (`EmptyHorizon`).~~ Revisto em 18/10/2026: o dono do produto não gostou do arco nas páginas do canvas; elas voltaram à frase simples, e o `EmptyHorizon` saiu.
- `DESIGN.md`: "Night by default", o céu e os tokens do arco.

### Pendente

- A revisão do dono do produto na instância.
- `pnpm test`, os e2e e `pnpm build`, que pedem aprovação para rodar.

### Decisões

- Noite como padrão, com o claro no seletor (escolha do dono do produto).
- O sol fica só no chat do Lume: nem no fundo do escritório nem nas páginas do canvas (escolha do dono do produto, revista duas vezes depois de ver o arco nas telas vazias e no fundo).
- O chão das superfícies continua o cinza quente do tema escuro; o azul da noite fica no céu atrás delas, como na landing, onde os cartões são quentes sobre a noite.

## Telas, uma a uma

### Pendente

Depois da fundação, cada tela recebe uma passada própria, conferida no computador e no celular, nos dois temas:

| Tela | O que olhar |
| --- | --- |
| Início | Blocos do dia como cartões em vidro ou papel, hierarquia dos títulos |
| Cofre e caso | Cartões dos casos, faixa do Lume, seções do caso |
| Documento e editor | Barra do documento, blocos alterados, revisão humana |
| Escritório (tarefas, agenda, clientes) | Quadro, calendário, linhas |
| Honorários e cobranças | Tabelas, KPIs, diálogos de cobrança |
| Cálculos | Formulário longo, memória de cálculo |
| Pesquisa | Resultados e ementas |
| E-mails, Mensagens, WhatsApp | Áreas com rolagem própria |
| Perfil, aparência e conexões | Seções e formulários |
| Administração | Tabelas e blocos |
| Sobreposições | Busca, lançador, notificações, relatos, diálogos e folhas |
| Celular | Barra, pílula "Pedir ao Lume", folhas inferiores |
| Portal do cliente e páginas legais | Mesma linguagem, layout próprio |
