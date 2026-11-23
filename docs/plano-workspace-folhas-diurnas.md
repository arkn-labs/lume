# Plano de Migração Incremental — Workspace em Folhas Diurnas (Signum V3)

**Data:** 23/11/2026  
**Referência de design:** [apps/web/DESIGN.md](../apps/web/DESIGN.md)  
**Referência visual de origem:** Landing page da Signum ([apps/web/src/app/page.tsx](../apps/web/src/app/page.tsx), [apps/web/src/app/globals.css](../apps/web/src/app/globals.css), [apps/web/src/components/lume-logo.tsx](../apps/web/src/components/lume-logo.tsx), [apps/web/src/components/landing/product-demo.tsx](../apps/web/src/components/landing/product-demo.tsx))

---

## 1. Objetivo e Direção Aprovada

Migrar o workspace autenticado da Signum em `apps/web` de forma **incremental e sem regressões** para o layout de **folhas flutuantes diurnas**:

1. **Identidade 100% da Landing Page:** fundo aéreo diurno (`--office-sky`: `#DAEAF9 → #F1F4F8` em Dia; `#121212 → #0E0E0E` neutro em Noite), folhas flutuantes arredondadas (`rounded-[20px]`, `--shadow-sheet`), títulos em **Lora `400`** (regular, sem peso pesado), interface em **DM Sans**, botões primários em pílula preta (`#000000` / `#F2F2F2`, `rounded-full`) e azul do céu (`--brand`: `#1764D2` / `#6AA8F0`) reservado exclusivamente ao que o **Sig** faz ou ao que exige atenção da pessoa.
2. **Logo real e zero chrome fake:** `LumeLogo` (Dama da Justiça em `currentColor`) no cabeçalho da sidebar, no painel do Sig e em faixas de recomendação; **zero** botões falsos de janela do macOS.
3. **Painel direito expansível (`Sig` / `Entrada`) em 4 modos fluidos:**
   - `collapsed` (`Ocultar` / `Ctrl J`): workspace 100%, ponto `brand` no botão `Sig` do topo quando ativo/aguardando.
   - `floating` (padrão lateral, `380px–440px`, arrastável via `ResizeHandle` de `360px` até `55%`): alterna entre **Sig** e **Entrada** (captura rápida de tarefas).
   - `split` (`50/50`): revisão lado a lado quando o Sig abre/escreve minuta ou documento.
   - `focused` (`Expandir` no cabeçalho do Sig): expande o Sig na folha principal inteira (coluna de leitura centrada até `760px`).
4. **Uma única conversa, múltiplos pontos de entrada:** o runtime único de `AgentChat` (`LumeWorkspace`) recebe pedidos do painel direito (principal), do compositor rápido no rodapé do `Hoje`, da Omnibar `⌘K` (*Perguntar ao Sig*), de ações inline em `Cofre`/`Caso` (`Pedir ao Sig`, `Resumir`), da faixa de recomendações em `Comando`, de blocos de revisão na `Agenda` e da seleção no editor (`document-bridge.tsx`).
5. **Estados vazios (`Novo usuário`) coesos:** nenhuma tela substitui sua estrutura real por cards promocionais desconectados; cada vista mantém cabeçalho, grade/ritmo e tokens reais com um único estado silencioso.

---

## 2. Guardrails Arquiteturais (Não Negociáveis)

- **Sessão e isolamento intactos:** nenhuma alteração no shell muda autorização; toda operação continua derivando usuário/escritório via `requireWorkspace()` em `apps/web/src/lib/session.ts` e escopando dados por `office_id`.
- **Um único `LumeWorkspace` e `AgentChat` montado:** a conversa nunca desmonta ao recolher, trocar para `Entrada`, expandir ou navegar entre módulos.
- **Compatibilidade de URLs:** manter todas as rotas canônicas em `apps/web/src/lib/lume-workspace.ts` (`canonicalCanvasHref`) e `apps/web/src/lib/navigation.ts`, preservando `?conversationId=`, `/app/vault`, `/app/calendar`, `/app/command-center`, `/app/documents/[id]`.
- **Mobile preservado:** abaixo de `md` (`768px`), manter `PhoneBar`, alternância limpa entre `chat` e `canvas`, menu lateral em sheet e alvos de toque de `44px`.
- **Sem valores hex em componentes:** todos os componentes usam tokens CSS (`globals.css`) e utilitários Tailwind.

---

## 3. Fases de Migração Incremental

### Fase 1 — Tokens, Topbar Utilitária e Shell em Folhas Flutuantes
**Escopo:** estrutura externa sem alterar a lógica interna de cada módulo.

- **Arquivos alvo:**
  - `apps/web/src/app/globals.css`: adicionar `--shadow-sheet` (Dia e Noite) e refinar `--office-sky` para o tom suave validado na V3 (`#DAEAF9 → #E7F0F9 → #F1F4F8` em Dia; `#121212 → #0E0E0E` em Noite).
  - `apps/web/src/lib/lume-workspace.ts`: estender `PanelMode` para `'collapsed' | 'floating' | 'split' | 'focused'` (com fallback limpo de estados salvos no `localStorage`).
  - `apps/web/src/app/lume-workspace.css`: inverter a ordem desktop para `[Sidebar] [Folha Principal] [ResizeHandle] [Folha Direita]`, aplicar `rounded-[20px]`, gap de `8px–10px` e `--shadow-sheet` sobre `--office-sky`; adicionar regras para `data-mode="split"` (`50/50`) e `data-mode="focused"` (painel expandido).
  - `apps/web/src/components/shell/office-shell.tsx`:
    - Inserir a barra utilitária desktop (recolher sidebar, `+`, voltar/avançar, Omnibar `⌘K` disparando `SearchDialog`, seletor `Entrada | Sig | Ocultar`, sino de notificações, alternador Dia/Noite).
    - Mover `aside#lume-panel` para a direita com `ResizeHandle resizes="before"` persistido em `lume:width:lume-panel` (`min={360}`, `max={Math.round(rowWidth * 0.55)}`).
    - Adicionar controle de aba auxiliar (`rightSurface: 'sig' | 'inbox'`) sem desmontar `AgentChat` (ocultando visualmente o que não está ativo).
  - `apps/web/src/components/shell/office-sidebar.tsx`: limpar cabeçalho para `LumeLogo` + `Signum` (sem botões duplicados que subiram para a topbar), fundo transparente sobre `--office-sky`, e estado vazio honesto quando não há casos/conversas.
  - `apps/web/src/components/shell/panel-motion.ts`: ajustar o tween GSAP (`0.5s`, `expo.out`) para recolher/expandir na borda direita e suportar a transição `floating ↔ split ↔ focused` respeitando `prefers-reduced-motion`.
- **Critério de aceite:** todas as rotas existentes abrem normalmente dentro das folhas flutuantes em Dia e Noite, `Ctrl K` e `Ctrl J` funcionam, `ResizeHandle` persiste largura, mobile (`390px`) sem regressões, `pnpm lint`, `pnpm typecheck` e `pnpm test` verdes.

---

### Fase 2 — Painel Direito (`Sig` + `Entrada`) e Pontos de Entrada Contextuais
**Escopo:** dar vida aos 4 modos do painel do Sig, à aba `Entrada` e aos gatilhos contextuais sem duplicar runtime de chat.

- **Arquivos alvo:**
  - `apps/web/src/components/agent-chat.tsx` e `apps/web/src/components/lume-panel/`:
    - Cabeçalho compacto do painel desktop com `LumeLogo`, título/status (`espera você` em `brand-ink`), botões **Expandir / Restaurar** (`focused` ↔ `floating`), **Dividir 50/50** (quando há documento/caso aberto), **Arquivos desta conversa** e **Recolher**.
    - Garantir consistência visual de `PlanCard` (`plan-card.tsx`), `ApprovalCard` (`approval-card.tsx` com borda `1.5px` em `brand` enquanto aguarda) e lista de entregáveis (`conversation-files.tsx`).
    - Estado vazio centrado com `LumeLogo` (`28px`), saudação em Lora `22px` e sugestões em linhas hairline.
  - **Novo componente `apps/web/src/components/shell/inbox-panel.tsx` (`Entrada`):**
    - Filtros em pílula (`Tudo`, `Atrasadas`, `Hoje`), campo de captura rápida (`Enter` cria tarefa usando a API existente de tarefas da Agenda, escopada por `office_id` via `requireWorkspace()`), anéis interativos de conclusão e estado vazio silencioso.
  - `apps/web/src/components/lume/conversation-bridge.ts`: expor helper único `askSigWithContext({ prompt, scope, mode? })` consumido por:
    - Compositor rápido do `Hoje` (`inicio-composer.tsx`),
    - `SearchDialog` (`⌘K` → *Perguntar ao Sig*),
    - Ações inline de `Cofre`/`Caso`, `Comando` e `Agenda`,
    - Seleção de texto em `document-bridge.tsx`.
- **Critério de aceite:** enviar pedido por qualquer gatilho abre o painel direito no modo `Sig` com contexto preenchido, sem criar segunda conversa; `Confirmar`/`Cancelar` na aprovação continua executando exatamente o contrato atual do servidor; criar/concluir tarefa em `Entrada` persiste no PostgreSQL e reflete em `Hoje`/`Agenda`.

---

### Fase 3 — `Hoje`, `Próximos` e `Calendário` (Grade 3/5 Dias + Estados Vazios Unificados)
**Escopo:** alinhar a experiência diária de pauta e prazos ao desenho aprovado na V3.

- **Arquivos alvo:**
  - `apps/web/src/components/inicio/` (`/app/command-center` → aba/visão `Hoje`):
    - Cabeçalho em Lora `400` + seletor de data (`Hoje`, `<`, `>`) + fita de 11 dias com destaque `brand` no dia atual.
    - Faixa de resumo conversacional construída **apenas com dados reais** (`lib/day-sentence.ts`, prazos/compromissos/aprovações do escritório).
    - Lista de prioridades com anéis circulares de conclusão, linhas suaves (`bg-pane`) para audiências/reuniões e `StatusText` colorido sem cápsulas pesadas.
    - Compositor rápido ancorado no rodapé conectado ao `conversation-bridge.ts`.
    - Estado vazio mantendo cabeçalho, fita de 11 dias, saudação silenciosa e até 3 linhas hairline de primeiros passos reais.
  - `apps/web/src/components/agenda-workspace.tsx` e `apps/web/src/app/app/(office)/calendar/page.tsx` (`/app/calendar` → `Próximos` e `Calendário`):
    - **Próximos:** layout em 2 colunas com coluna de data fixa (`84px`, `Hoje` em `brand-ink`), filtros em pílula (`Tudo`, `Prazos`, `Audiências`) e linhas `bg-pane`.
    - **Calendário:** grade temporal `08:00–18:00` com alternância `3 dias` / `5 dias`, anel circular de progresso do dia em `brand`, linha horizontal do horário atual em `brand` e altura mínima segura para blocos curtos (`>= 44px`).
    - **Estado vazio unificado do Calendário:** manter cabeçalho e grade vazia `08:00–18:00` visíveis sob um único card flutuante translúcido (`"Agenda livre nos próximos dias"` + ação real de conectar Google Agenda ou pedir ao Sig).
- **Critério de aceite:** alternância entre `Hoje`, `Próximos` e `Calendário` mantém a mesma folha, tipografia e controles; estado vazio nunca quebra a identidade da grade.

---

### Fase 4 — `Cofre`, `Caso` e `Comando` na Mesma Linguagem Diurna
**Escopo:** eliminar qualquer divergência visual entre telas operacionais e executivas.

- **Arquivos alvo:**
  - `apps/web/src/components/drive/` (`/app/vault` — `Cofre`):
    - Cabeçalho Lora `400`, filtro segmentado (`Todos`, `Casos`, `Pastas`), pílula preta `+ Novo caso`.
    - Grid 2 colunas de cards `bg-pane` com monograma discreto, CNJ em mono, e estado de prazo em `StatusText` puro (`destructive`, `warning-ink`, `brand-ink`, `success-ink`).
    - Seção `Pastas` em linhas hairline limpas. Estado vazio com dropzone tracejado discreto + linhas hairline de início.
  - `apps/web/src/components/vault-case-view.tsx` (`/app/vault/cases/[id]` — `Caso`):
    - Trilha `Cofre / Nome do caso`, título Lora `400`, CNJ em mono, avatares, ações `Compartilhar` (outline pill) + `Pedir ao Sig` (ink pill).
    - Abas com sublinhado (`Arquivos`, `Prazos`, `Notas`, `Conversas`); arquivos lidos pelo Sig destacados com borda `brand` e selo textual `"Lido pelo Sig"` (`lume-reads.ts`).
  - **Visão `Comando`** (painel executivo do escritório sob `/app/command-center?view=comando` ou sub-rota dedicada em `navigation.ts`):
    - Mesma folha clara (`bg-card`/`bg-background`, sem bege divergente), faixa `brand-soft` com `LumeLogo` e ações recomendadas reais, grid `2×2` com números em Lora `400`, variações em `StatusText`, gráficos em `--chart-mark` e barras horizontais de atividade com altura explícita (`7px`).
    - Estado vazio com cabeçalho real, 4 molduras silenciosas (`—`) e passos em linhas hairline.
- **Critério de aceite:** navegar em sequência por `Hoje → Próximos → Calendário → Cofre → Caso → Comando` (tanto populado quanto vazio, Dia e Noite) transmite um único sistema coeso.

---

### Fase 5 — Acessibilidade, Qualidade e Verificação em Navegador Real
- **Checagens automatizadas (da raiz do monorepo):**
  - `pnpm lint`
  - `pnpm typecheck`
  - `pnpm test` (incluindo `apps/web/tests/auth.test.ts` e novos testes de unidade para `PanelMode` `'split'` e `destinationMode` em `lume-workspace.ts`)
  - `pnpm build`
- **Verificação visual em navegador real (via `verify-lume` isolado, mediante confirmação antes de iniciar instância local):**
  - Desktop `1440×900` e `1024×768`: testar todos os 4 modos do painel do Sig (`collapsed`, `floating`, `split`, `focused`), arraste do `ResizeHandle`, `Entrada` ↔ `Sig`, Dia ↔ Noite e todas as telas em estado populado e vazio.
  - Mobile `390×844`: confirmar `PhoneBar`, menu lateral, teclado/compositor e ausência de overflow horizontal.
  - Teclado: `Ctrl K`, `Ctrl J`, `Esc`, navegação por `Tab` com anel de foco visível em todos os controles.
  - Limpeza integral ao final de cada rodada (`verify-lume`: encerrar processos, remover banco temporário e `.next-verify/`).
