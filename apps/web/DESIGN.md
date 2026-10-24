# Lume design system

The office is a bar across the top and two surfaces under it, floating on a faint sky. The Lume panel is glass on the left, and the canvas on the right is the same glass, without the chat's sunrise. It shows the work: Início, cases, documents and modules, one tab per module that is not in BETA. The person asks in the panel, the Lume acts, and the canvas shows what it touched. Everything is ink on warm paper set in Lora. The Lume's color is blue in the light theme and orange in the dark theme.

Since 18/10/2026 the office speaks the landing's language (`docs/plano-app-linguagem-landing.md`): Lora, a sky behind the surfaces, glass, pills and wide corners. The landing's own rules are under Landing below.

The UI is built on [shadcn/ui](https://ui.shadcn.com) (Radix, `radix-nova` preset) with Tailwind v4. Primitives live in `src/components/ui/` and are ours to edit. The canvas page and its controls live in `src/components/canvas/`, the shell in `src/components/shell/` and the panel in `src/components/lume-panel/`. Tokens are set in `src/app/globals.css`. Style with Tailwind utilities and tokens, never with hex values.

The reference is the prototype: `Main.dc.html` (computer), `Celular.dc.html` (phone) and `Sistema.dc.html` (the visual-system board). Code comments cite it by these names.

## Principles

1. **The Lume comes first.** The panel sits beside every view and holds the only conversation. A view never adds its own chat, a shortcut tile to the Lume or a second logo. What the Lume does shows in the panel as a plan, and in the canvas as the tab, row or block it changed.
2. **Cases are spaces.** A case is a place with its people, its sections and its items drawn as previews, not a folder in a drive. Each case opens in its own canvas tab, and the Lume reads the open case as the subject of the conversation.
3. **Ink plus one brand color.** Hierarchy comes from size, weight and the ink ramp. `brand` is blue in light and orange in dark, and appears only where the Lume acts or where something needs the person. Modules have no color, and icons are strokes in the text color.
4. **Real data only.** Every name, figure and sentence on screen comes from the office's records or the Lume's work. The empty panel builds its day sentence from the agenda, and its suggestions offer only what the Lume can do from the open view. No view ships sample content, and the landing never invents numbers or clients.
5. **Quiet states.** Empty and error states are one short pt-BR sentence in `muted-foreground`, with "Tentar novamente" where a retry helps. Loading shows the shape of what is coming in static `muted` blocks. No illustrations and no colored alert boxes.

## One workspace, one conversation

The office layout mounts `LumeWorkspace` once. Its controller owns authorized resources, navigation, draft saves and the scope frozen for each message. `OfficeShell` draws the redesigned chrome through `useRedesignShellState`; it does not create a second navigation store or a second chat runtime. Client canvas metadata never grants access.

All current case sections stay available: pages, files, artifacts, tasks, fees, activity and participants. References return with Pesquisa. Personalization lives in Perfil → Lume. Notifications, feedback and onboarding dialogs stay centered and rounded on desktop and mobile.

## Tokens

Set in `:root` and `.dark` in `globals.css` and used through Tailwind classes such as `bg-pane`, `border-border-strong` and `text-muted-foreground`.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `background` | `#FDFDFB` | `#1A1918` | The canvas, and the shell ground and the panel on a phone |
| `pane` | `#FAFAF8` | `#1E1D1B` | Sunken areas inside the panel; the panel itself is glass on a computer |
| `card`, `popover` | `#FFFFFF` | `#222120` | Cards, KPI tiles, the plan and approval cards, the composer, menus and dialogs |
| `muted`, `secondary` | `#EFEEEA` | `#2A2927` | Sunken fills: the person's message, the context chip, the muted `Pill`, avatars without a photo, `kbd` |
| `foreground` | `#1C1B19` | `#E2E0DB` | Text |
| `muted-foreground` | `#6D6C6A` | `#A19F9B` | Secondary text, row icons, eyebrows, inactive tabs |
| `subtle-foreground` | `#75746F` | `#8A8884` | Placeholders and quiet notes, 4.5:1 on `background` |
| `primary` | `#1C1B19` | `#F3F1EC` | The primary button and the send button, with `primary-foreground` (`#FAFAF8`, `#161514`) |
| `accent` | ink at 4.5% | white at 5% | Hover fills |
| `selected` | ink at 7% | white at 8.5% | The active tab, the current launcher row, the open conversation, a pressed `Chip` |
| `border` | ink at 9% | white at 8% | Hairlines: cards, the canvas card, tab strips, table headers, dialog footers |
| `border-strong` | ink at 16% | white at 14% | A hovered card, the composer, the phone pill |
| `input` | ink at 16% | white at 14% | Control outlines |
| `line` | ink at 14% | white at 12% | Structure in the sidebar shell, the auth screens and the landing |
| `brand` | `#8BB7E8` | `#E08A6B` | The Lume. See the list below |
| `brand-ink` | `#245E96` | `#EBA184` | Brand text on paper: a running or waiting step, the accent `Pill`, relevance in case law |
| `brand-soft` | brand at 14% | brand at 16% | The Lume strip, rows the Lume prepared, the accent `Pill` |
| `brand-foreground` | `#172635` | `#1C1B19` | Text on a brand fill |
| `ring` | `#528AC5` | `#E08A6B` | Focus rings and the composer's focus border |
| `destructive` | `#B3261E` | `#FF9C94` | Error text and the destructive button |
| `overlay` | `#1C1B19` | `#000000` | The dim behind dialogs and sheets, at 25% (50% in dark) |
| `canvas` | `#F3F2EE` | `#0E0D0C` | Flat ground for the recovery screens and the sidebar shell. The office's ground on a computer is `--office-sky`. The sidebar tokens repeat its value |
| `panel` | `#EAE9E4` | `#2A2927` | Flat grey blocks |
| `--shadow-float` | `0 1px 2px` and `0 12px 32px`, ink at 5% and 9% | `0 1px 2px` and `0 16px 40px`, black at 40% and 45% | What floats: the panel, the phone pill, menus, dialogs, the scroll-to-latest button |
| `--ease` | `cubic-bezier(.16, 1, .3, 1)` | same | Expo out, for every transition: `ease-(--ease)` |
| `--office-sky` | a faint dawn sky | the landing's night blue | The office's ground on a computer (`.lume-workspace`) |
| `--horizon-1/2/3` | lavender, rose, peach, faint | violet, rose, peach, faint | The rim of the sunrise in the Lume's chat (`horizon-soft`) |
| `--glass-edge` | white at 70% | white at 8% | The hairline of `glass` and of the canvas |

On `Sistema.dc.html`, `background` is "Canvas", `pane` is "Painel do Lume", `card` is "Cartão", `muted` is "Afundado", `muted-foreground` is "Texto secundário" and `canvas` is "Fundo do app". The token named `canvas` is not the canvas surface: it is the ground the canvas sits on.

`brand` marks only these things:

- the supplied Reflexo animation while the Lume works or waits
- the 6px urgent dot on a row, and the unread dot on the bell and the phone menu
- running and waiting plan steps, in `brand-ink`
- the outline of an approval card while it waits
- the Lume strip of a case and of Administração, in `brand-soft`
- rows the Lume prepared: `DataTable` `highlight` and Agenda suggestions
- the accent `Pill`, for a status that needs the person
- the 2px rule on the Lume's results: changed document blocks, its e-mail summaries, the "Pedido enviado" line, saved-copy notices
- focus rings and the composer's focus border

## Type

Lora (`--font-lora`) is the office's face, as it is the landing's: `font-sans`, `font-serif` and `font-heading` all resolve to it. Geist Mono stays for the mono roles, so figures line up in columns. The landing and the password recovery screens set the mono roles in Lora too: a `type-lora` element on the page swaps `--font-geist-mono` on `:root`, so portaled dialogs and menus follow. The body is `text-sm` (14px) with no extra tracking, and `h1` to `h3` take -0.015em. `text-xs` and `text-sm` set line-height 1.45. Titles are set at 400, larger instead of heavier; 500 is for emphasis, and 600 is not used.

| Role | Size | Where |
| --- | --- | --- |
| View title | 34px, 400, -0.02em (28px on a phone) | `CanvasHeader`, the view titles that draw their own `h1`, `page-title` |
| Section | 17px, 400, -0.01em | `CanvasSection`, profile sections |
| Dialog title | 20px, 400, -0.015em | `DialogTitle` |
| Greeting | 28px, 400 | The empty panel |
| Conversation | 15px at 1.6 for the Lume, 15px at 1.55 for the person | The thread, at 15.5px on a phone |
| Interface | 14px for row titles, 13.5px in buttons, inputs and table cells | Rows, controls |
| Meta | 12.5px to 13px in `muted-foreground` | Eyebrows (13px), row details, statuses |
| Mono | Geist Mono, 12.5px (`font-mono text-[12.5px]`), never a sentence | Times, dates, deadlines, process numbers, values, counts |

Icons are lucide, drawn with a 1.5 stroke (`svg.lucide` in `globals.css`): 16px in rows and buttons, 14px in tabs and chips, 18px in the phone bars. Icons take the text color or `muted-foreground`.

The utilities `display`, `page-title`, `label-mono` and `square-dot` serve the legal pages, invitations, the AI notice and the sidebar shell. Canvas views and the landing don't use them.

## Radius

Wide corners, and pills for whatever the person presses or types in. The steps are set in `@theme` in `globals.css`, so a class keeps its role when the value changes.

| Step | Class | Use |
| --- | --- | --- |
| 10px | `rounded-sm` | Small tags, `kbd` |
| 12px | `rounded-md` | Rows, menu items, `CanvasRow` |
| 18px | `rounded-lg` | Cards, KPI tiles, the plan and approval cards, menus, popovers, the launcher, text areas |
| 24px | `rounded-xl` | Dialogs, search, bottom sheets, the notification and feedback panels, the composer |
| 28px | `rounded-4xl` | The panel and the canvas on a computer |
| 20px | `rounded-[20px]` | The person's message |
| Round | `rounded-full` | Buttons, icon buttons, inputs, selects, pickers, filter `Chip`s, segmented toggles, canvas tabs, avatars, dots, `Pill`, the phone pill |

## Office shell

### Computer

`OfficeShell` fills the viewport (`h-dvh`). From `md` its ground is the office sky (`--office-sky`): a faint dawn sky in light, the landing's night blue in dark. The sunrise belongs to the Lume's chat only. On a phone the ground stays `background`. A skip link, "Ir para o conteúdo", comes first, then the office bar and, under it, two regions side by side:

- `aside#lume-panel` ("Lume"): the panel, mounted once and kept while collapsed. From `md` it sits in a slot 10px from the left and bottom edges, `clamp(360px, 33.333%, 500px)` wide until the person drags the line between it and the canvas (`ResizeHandle`, kept per browser, arrows from the keyboard, a double click restores the default; the canvas never falls under 460px), in glass (`glass`: `card` at 74%, a blur, the `--glass-edge` hairline and `--shadow-float`) with 28px corners. The fold animation (`panel-motion.ts`) lands on the same 28px.
- The canvas section ("Canvas do escritório"): the same glass as the panel, without the sunrise, 10px from the panel and from the right and bottom edges, with 28px corners. On a phone it stays `background`. It holds `main#main-content`, `.canvas-scroll`, the one scrolling region. Views with scroll regions of their own (E-mails, Mensagens, WhatsApp) fill it instead.

### Collapsed

Ctrl J or the Lume's button on the bar ("Recolher o Lume", "Abrir o Lume") collapses and opens the panel. The workspace controller changes the panel mode without unmounting the conversation. Collapsing focuses the canvas, and opening focuses the composer. On a phone the panel's own "Recolher o Lume" does the same. "Ampliar conversa" hides the canvas: the panel fills the row under the bar, and the conversation fills that panel from edge to edge.

### Office bar

The bar (`office-bar.tsx`, "Barra do escritório") is 52px on `canvas`, across the whole window. It has two sides.

Over the panel is a side as wide as the panel (`.lume-bar-lume`):

1. The Lume's button (32px). While the panel is open it shows `PanelLeftClose`. While the panel is collapsed it shows the live mark in the Lume's state. The panel folds into this button.
2. The launcher button, "Casos e módulos" (32px, `LayoutGrid`).
3. Search, "Buscar no escritório" (Ctrl K).
4. The bell. A brand dot shows while anything is unread, and the label counts it.
5. The theme toggle, a Sun or Moon icon.
6. The avatar (28px). Its menu holds the name and office, Perfil, "Enviar feedback", "Instalar o Lume" and "Sair".

While the panel is collapsed, this side shrinks to its buttons and the tabs move left with the canvas.

Over the canvas are the tabs (`nav` "Abas do canvas"), starting at the canvas's edge. Icon buttons on the bar are 32px with 6px corners, in `muted-foreground`, with an `accent` hover (`stripButton`).

### Tabs

`module-tabs.ts` in `src/components/shell/` holds the model. The bar has one tab per module the person pinned, in the order of `appNavigation`. Until they pin their own, it holds every module that is not marked BETA: Início, Casos, Calendário, Escritório, E-mails and Mensagens, plus WhatsApp where the office has it. Processos, Modelos de petição, Honorários, Cálculos and Anúncios are BETA: they open from the launcher's BETA section or from search, and can be pinned too. Pinned tabs never close.

- The pins persist per person and office in `localStorage` (`lume:pinned-modules:v1:<user>:<office>`, `pinned-modules.ts`) and are validated on read.
- A module that is not pinned shows a tab while it is on screen or holds a place, after the pinned ones and with a close button. Closing it closes its places and returns to the module the person came from.

- Everything a module opens shows in its tab: a case, a Cofre file or a document in Cofre, a task or a view of Calendário, a client or a view of Escritório. The tab names its module, and its tooltip names the place it holds ("Casos: Silva vs. Construtora"). The vault tab is "Casos". The page title and the way back from a case stay "Cofre"; each item in it is still "um caso".
- A tab leads to the place it holds. Clicking the open tab again leads back to the module's start: from a case to Cofre, from Agenda to Tarefas.
- Each module keeps its three latest places mounted. Returning to one of them through a link, the browser's back button or search is instant and keeps its state. Older places close.
- Places outside the modules (Perfil, Plano, Integrações, Tutorial, Personalizar Lume, Administração) share one extra tab at the end, with a close button ("Fechar aba …"). It closes like an unpinned module's tab.
- A tab is 32px with 8px corners: a 14px icon and the title in 13px medium. The open tab takes `selected`, and the others are `muted-foreground` with an `accent` hover. When the tabs outgrow the bar they scroll and fade out at its end. The open tab is always scrolled into view.
- While the Lume works on a place a tab holds, or in the conversation's case, that tab shows the live mark in place of its icon. Cofre keeps the mark while the Lume waits on the person in a case.
- Opening a place that is not mounted shows its shape. While the destination is checked and an open document saves, the view being left stays usable under "Abrindo…"; once it opens, after 150ms the canvas trades that view for quiet blocks (`canvas-loading.tsx`), a board of cards for a module or lines of text for a document, announced as "Abrindo…". The view keeps the scroll it had. A destination that is the view on screen with other filters or another page (the same `canvasViewKey`) skips the skeleton: the view stays, and only its `data-pending-region` (the section under Administração's tabs) dims under a spinner after 150ms until the new content replaces it. Only the destination's own access check holds the navigation; the open tabs and selected sources are checked again in the background, and a denial still closes its tab.
- Moving to a place whose canvas is mounted happens in the client. The canvas shows at once, with no skeleton, and the address and the window title follow. It then refreshes in place from the server, keeping its state, and access to the place is checked again: a revoked place closes with "Não foi possível abrir este recurso.". The panel and its conversation never reload. Reloading the place on screen and the places the Lume opens still go through the server first.
- The open places persist per person and office in `localStorage` (`lume:canvas:v1:<user>:<office>`) and are validated on read.
- A view names its place and sets the canvas subject with `<CanvasMeta title subject />`. The composer's context chip shows the subject.
- A plain click opens a place through `useShell().open(href, title)` (or `CanvasLink`). A modified click keeps the browser's own behavior.
- An open document saves before the canvas leaves it. If the save fails, the canvas stays.

### Launcher

The launcher is a 360px popover under its button, with 12px corners and 6px padding. The same list, `LauncherList`, fills the phone menu.

- "Plataforma", for platform administrators: Administração, noted "Só a equipe Lume".
- "Casos": the three most recent cases and "Todos os casos".
- "Módulos", in two columns. Calendário (Agenda and Tarefas) and Escritório (Clientes, Associados and Atividade) are two modules, each with its own tab and pin. The Lume is the panel, so it is not a module, and the Cofre is "Todos os casos".
- After a hairline: Perfil and Tutorial.

On a computer, each module row and "Todos os casos" end in a 28px pin button, "Fixar … na barra" or "Desafixar … da barra" (`aria-pressed`). It shows on hover or focus, and always while the module is pinned, filled. A pin saved on the former Escritório module (`agenda`) becomes a pin on both Calendário and Escritório. The phone menu has no pins, since the phone has no bar.

Rows are 34px with 13.5px text (44px and 15px on a phone), 8px corners and a 16px icon in `muted-foreground`. The row for the page on screen takes `selected` and medium weight. A module in beta carries `BetaLabel`.

### Search and keyboard

Ctrl K opens "Buscar no escritório", a command dialog 560px wide, 64px from the top on a phone and 96px on a computer. Its groups are "Abas abertas" (every place still mounted in the canvas), "Casos" and "Módulos e conta". The placeholder is "Buscar casos, módulos e abas", and no match reads "Nada encontrado.".

| Keys | Action |
| --- | --- |
| Ctrl K or ⌘ K | Open or close search |
| Ctrl J or ⌘ J | Collapse or open the panel |
| Ctrl S or ⌘ S | Save the open document |
| Esc | Close a dialog, a menu or the panel's history |

### Phone

Below `md` one surface has the whole screen, and the Lume comes first. The head script collapses the panel only when the address points at a view other than `/app`, `/app/command-center` or `/app/agents`, such as a notification link. On a phone the choice lasts for the visit.

- The panel fills the screen on `background`, with no float, border or corners. Its header is 56px under a hairline, and the collapse button becomes "Abrir o canvas do escritório" (`Layers`).
- The canvas header is 56px plus the top safe area: "Lume" with a back arrow, the view's own actions (`CanvasPhoneActions` renders them here), "Buscar" and "Mais opções". All are 44px. A view with a parent replaces "Lume" with its own way back through `CanvasPhoneBack`: a page opened from a case shows "Caso".
- "Mais opções" opens a bottom sheet with the launcher list and a row with Sair, Notificações, "Enviar feedback", "Instalar Lume" and the theme. Its grid icon carries the unread dot.
- A floating pill brings the Lume back. It is 52px, round, on `card` with `border-strong` and `--shadow-float`, 16px from the sides and 18px above the safe area. It shows the live mark and "Pedir ao Lume", "Pedir ao Lume sobre este caso" or "Pedir ao Lume sobre esta página". It hides while a field has focus and on views with their own composer.
- Opening a place from the panel collapses the panel, so the canvas shows. A place the Lume opens while it works waits behind the conversation instead.

## Lume panel

`LumeWorkspace` mounts the persistent `AgentChat` (`src/components/agent-chat.tsx`) inside `OfficeShell`. Until the person accepts the AI data notice, the panel shows `AiDataNotice`. A link with `?conversationId=` (and optionally `&caseId=`) opens that conversation in the panel, wherever the canvas is.

### Header

The header is 52px: the live mark (22px) and a status line in 12.5px `muted-foreground` with `aria-live`. The line reads "trabalhando", "trabalhando · 2 de 4 tarefas" or "precisa de você", and is empty at rest. The mark is `still` at rest, `working` during a turn and `attention` while an approval waits. Three 32px ghost buttons with tooltips follow: "Conversas anteriores", "Nova conversa" and "Recolher o Lume".

### Empty conversation

The empty state sits at the foot of the thread, above the composer, with a quiet sunrise (`horizon-soft`) rising behind the mark:

- the mark in `idle` (40px)
- a greeting by hour and first name, 21px ("Boa tarde, Ana.")
- one sentence about the day from the agenda, then "Por onde começamos?" ("Uma tarefa vence até hoje e há uma reunião às 15:00. Por onde começamos?")
- up to four suggestions as 40px rows with an icon, chosen by the canvas subject: a case ("Resuma este caso"), a document ("Revise este documento"), Agenda, Honorários, Pesquisa or the office

`sessionStorage` (`lume:day`) keeps the day sentence until midnight, so a new conversation paints it at once.

### Thread

The thread scrolls inside the panel with 20px sides and 16px between messages. The person's message is a `muted` bubble on the right, at most 86% wide, with 14px corners. The Lume's answer has no bubble. Above the answer, the turn's steps show as a plan card when there are two or more, and otherwise as tool lines. A tool line is 13px `muted-foreground`: the module icon, the action, the detail in `subtle-foreground` and "Abrir".

While the turn runs and no plan card shows it, the answer ends in one working line (`SmartWorking`): the mark in `working` and what the Lume is doing ("Pensando…", "Consultando o Cofre…", "Escrevendo…", "Conferindo as citações…"). The server sends the phase from the stream (`src/lib/chat-status.ts`). The reasoning text is never shown. Under the answer, "Copiar resposta" and "Gerar novamente" (28px) appear on hover or focus. More than 240px from the end, a 36px round button, "Voltar ao mais recente", floats above the composer.

### Plan card

`PlanCard` (`plan-card.tsx`) is a 12px `card` with a hairline. Its header reads "Plano do Lume" and a summary such as "2 de 4 concluídas · 1 precisa de você". Each step is a row:

- a 16px state icon, with the state as screen-reader text: done (`CircleCheck`, ink), running (`LoaderCircle`, `brand-ink`), needs the person (`CircleAlert`, `brand-ink`), failed (`destructive`), cancelled (`subtle-foreground`)
- the module (12px icon and name) over the step's title (13.5px) and detail (12.5px, two lines at most)
- "Abrir" or "Baixar" for what the step created

`plan.ts` reads the plan from what the turn did: finished tool calls (repeats of one tool make one step), approvals and the running step. The model decides one step at a time, so the card never lists future steps. It updates in place.

### Approval card

The Lume executes agent actions directly. Existing approvals and WebMCP can still ask for confirmation. `ApprovalCard` (`approval-card.tsx`) is the only shape that question takes. It is never a modal and never a chip.

- A 12px `card` with 14px padding, outlined in `brand` while it waits and in `border` after.
- A 13px context line with the module icon ("Enviar para Felipe no WhatsApp"), then the content itself at 14px.
- Google actions show their review (`GoogleApprovalReview`) before Confirmar unlocks.
- "O Lume só faz isso com a sua confirmação.", then Cancelar (outline) and Confirmar (primary). On a phone they split the row at 44px.
- After the decision one status line replaces the buttons: "Confirmado", "Cancelado" or "Não concluído", the result and "Abrir".

Confirmar runs on the server exactly the action the Lume proposed. While an approval waits, the panel's mark and status, the collapsed mark, the case's tab and the case strip show `attention`.

### History

"Conversas anteriores" swaps the thread for the history: "Conversas", then 44px rows with the title and a mono relative time. The open conversation takes `selected`, and a bin ("Excluir …") appears on hover or focus. An empty history reads "Seu histórico aparecerá aqui.". Behind a hairline at the foot: "Artefatos desta conversa" (outline) and "Personalizar o Lume" (ghost). Esc closes the history and returns focus to its button.

### Composer

`Composer` (`composer.tsx`) is a 14px `card` outlined in `border-strong`. The outline turns `ring` while it has focus. The text is 14.5px, starts at two rows and grows to ten ("Peça algo ao Lume"). One row of controls sits under it:

- attach (`Plus`, 30px), a menu with "Tirar foto", "Documento ou planilha" and "Escolher imagem"
- the context chip, the canvas subject: 26px, 6px corners, `muted`, 12.5px, at most 250px ("O Lume vê: Silva vs. Construtora Horizonte")
- the microphone, "Gravar áudio"
- send, a 32px ink circle that becomes a stop square ("Parar resposta") while a turn runs

While recording, a trash button ("Descartar gravação") replaces the microphone, and a meter of `brand` bars with a timer replaces the chip. Send becomes "Parar gravação e enviar". The audio is transcribed ("Transcrevendo áudio…"), joined to anything typed and sent as the person's own words. A control the configured model cannot support stays visible and disabled, with a tooltip: "O Lume não lê imagens nesta configuração.". The model is never shown.

### Attachments and artifacts

Attachments belong to the message, apart from the Cofre. A message takes up to six files: documents up to 25 MB, images up to 10 MB. Files that cannot attach are named in one error line. A document brings up to 300 thousand characters of text, and a Word file also brings its pictures in reading order. Removable previews sit above the composer before sending and stay in the message after. The camera starts only after "Tirar foto", allows a retake and stops when its dialog closes.

"Artefatos desta conversa" opens a right sheet with "Documentos do Lume" and "Anexos enviados". "Salvar no Cofre" opens a form behind a 2px `brand` rule: Formato (PDF or DOCX), Destino (Biblioteca or a case) and Pasta. An error stays in the form with "Tentar de novo". "Do Cofre nesta conversa" selects stored material as context. Uploading in the chat never adds context or a Cofre copy by itself.

### The canvas follows the Lume

Every message carries what the canvas shows: the subject and the open tabs (`canvas` in `src/lib/chat-contract.ts`). The model reads their names as data, never as instructions. While the Lume works, the server streams `data-canvas` commands (`src/lib/canvas-protocol.ts`). They move the canvas as it happens and are never stored, so a reload does not replay them.

- `open` brings a place up in its tab: what the person asked to see, through `k5_ui_open_resource` (a case, a page, a Cofre file at its folder, a client, an activity or a module by name), and whatever the Lume just created or changed. A page already on screen reloads instead.
- `touch` marks the tab of a place the Lume only read, until the turn ends.
- Downloads, outside links and the Lume's own route never move the canvas.

A document the Lume writes therefore opens by itself in a canvas tab (`/app/documents/<id>`). `document-bridge.tsx` connects the document to the panel: "Pedir ao Lume" on a selection sends the request into the panel's conversation, quoting the excerpt. While a document is the canvas subject, the turn knows which one, so "o documento" needs no name. A case on screen scopes the turn when the conversation has no case of its own, and the chip shows it.

### Answers, citations and case law

- Answers are Markdown (`src/components/markdown.tsx`), rendered from tokens into React elements, never into HTML. Headings, lists, tables and code inside an answer are content, so the ban on lists in UI chrome does not apply.
- Citations are reviewed, not blocked (`src/lib/citations/`). Under an answer, "Citações para conferir" lists those that need the lawyer: the citation in medium weight, its status in words ("Fonte correspondente não identificada", "A fonte sustenta só em parte", "A fonte diz o contrário", "Não verificada") and the source as a link. One quiet line counts the citations that match. In a document, the ones the check finds wanting become comments (see Artifact review); a citation nobody checked yet is not one.
- Case law from the web is a list built from the `k5_research_web_jurisprudence` result: the title as an external link, court · number · date · site, the relevance in `brand-ink`, a three-line summary and a note to check the full text before citing. Only links the search returned appear.
- "Fontes da pesquisa (N)" is a disclosure with the web sources.

## Canvas page anatomy

Views compose the primitives in `src/components/canvas/canvas-page.tsx`.

**`CanvasPage`** is one centered column: `default` for modules, `wide` for grids, boards, tables and Administração. The 96px foot on a phone clears the pill.

| Width | Max | Computer padding | Phone padding | Gap |
| --- | --- | --- | --- | --- |
| `default` | 880px | 48px sides, 40px top, 64px bottom | 16px sides, 18px top, 96px bottom | 40px, 16px on a phone |
| `wide` | 1120px | 40px sides, 28px top, 64px bottom | same | same |

**`CanvasHeader`** takes `eyebrow`, `title` and `actions`. The eyebrow is 13px `muted-foreground` and adds context: a date, counts, an address. The title is the view's only `h1`. Actions sit on the right and wrap under the title on a narrow screen. One primary action per view, usually an outline button with its `Plus`.

**`CanvasSection`** is a titled block: an `h2` at 15px semibold, an optional `action` and 12px to its content. `CanvasSectionLink` is that action: a 28px quiet text link such as "Ver todos".

**`CanvasRow`** is one row of a list. Rows have no dividers. They bleed 12px into the margin (8px on a phone), so their text aligns with the page.

| Part | Look |
| --- | --- |
| `icon` | 16px, `muted-foreground`, decorative |
| `control` | An interactive lead, such as the checkbox that completes a task |
| `title` | 14px medium (14.5px on a phone), truncated |
| `detail` | After the title, 13.5px `muted-foreground`. Under it when `stacked` and always on a phone, at 12.5px |
| `urgent` | A 6px `brand` dot before `meta`: the item needs the person soon |
| `meta` | Mono 12.5px at the end: a time, a date, a value |
| `status` | Under `meta` in stacked rows, 12px: a status in words |

A plain row is 44px (52px on a phone), and a `stacked` row is 56px. A row with `href` is a link and with `onClick` a button. With a `control`, the title becomes the link stretched over the row, and the focus outline draws on the row. Pass `label` when the visible text is not the action's name ("Assistir: …"). Hover is an `accent` fill with 8px corners (10px on a phone).

**`CanvasCard`** is a raised tile in a grid: 12px corners, a `border` hairline that turns `border-strong` on hover, on `card`. It renders a link, a button or a `div`. As a button its children must be inline.

**`CanvasTrail`** (`canvas-controls.tsx`) is the 44px bar over a page opened from a module: a reader, a conversation, a video. It sticks to the top under a hairline. The way back (icon and label) is in `muted-foreground`, then "/" and the current page in medium weight with `aria-current`. The page's quiet actions (`trailAction`, 30px, 44px on a phone) sit at the end.

## Controls

The controls in `src/components/canvas/canvas-controls.tsx` follow the prototype's `admBloco` and `admTabela`.

**Chip is a filter control.** `Chip` is a 30px pill (44px on a phone) with 13px text. Off, it shows a hairline and `muted-foreground` with an `accent` hover. On, it takes `selected` and medium weight, and sets `aria-pressed`. With `menu`, it opens a dropdown of options (`FilterMenu`), shows a 12px chevron and leaves `aria-pressed` to the options. A bar of chips scrolls sideways on a phone.

**Pill is a status, used only where the prototype uses one.** `Pill` is 22px, round, 12px medium. `muted` is the default (`muted` fill, `muted-foreground`). `accent` (`brand-soft`, `brand-ink`) marks a status that needs the person: a P0 ticket, a failed run, a pending payment. The prototype puts pills in the status columns of Administração's tables and in their detail facts. Everywhere else a status is plain text, such as `CanvasRow` `status`.

**`Field`** puts a 12px `muted-foreground` label 6px above its control. `htmlFor` takes an id from `useId`.

**`KpiRow` and `Kpi`** are a `dl` of equal tiles 12px apart: two per line on a phone, one line from `md`. A tile is a 12px `card` with a hairline. The label is 12.5px `muted-foreground`, and the value is mono at 21px (18px with `size="small"`).

**`DataTable`** is `role="table"` with a required `label`. Columns are grid tracks: a fixed width, or `minmax(0, 1fr)` for the flexible column. The header is 12px medium `muted-foreground` over a hairline. Rows are 46px (58px with `tall`), with 8px corners, an `accent` hover and no dividers.

- Cells are 13.5px. `mono` sets 12.5px mono, `strong` 14px medium, and `sub` adds a 12px second line.
- `rowHref` stretches the flexible column's link over the row. Cells with `interactive` sit above it.
- `highlight` fills rows the Lume prepared or changed with `brand-soft`.
- On a phone each row stacks: the flexible column on top, the others on one quiet line. The header becomes screen-reader only, and columns with `phone: false` hide.
- `empty` is one sentence.

**`Button`** (`src/components/ui/button.tsx`) is a pill with 13.5px text. Sizes: `default` 32px, `sm` 28px, `xs` 24px, `lg` 34px, `icon` 32px, `icon-sm` 28px, `icon-lg` 36px. `default` is ink in medium weight, fading to 88% on hover. `outline` is drawn in `input`, and `outline`, `ghost` and `secondary` take an `accent` fill on hover. `destructive` is outlined in red with a faint red hover. A press moves the button down 1px. A leading action may put its arrow at the far end with `justify-between`.

**Inputs** are 36px pills, outlined in `input`, their text 16px in. Text areas take 18px corners. A field's error is a 12px `destructive` line under it. A form-level error is an inline `CircleAlert` and red text, never a filled box. A form that needs a choice checks it itself (`noValidate`) and says what is missing under the field.

**Selects** look the same everywhere. A native `select`, `SelectTrigger` and `PickerTrigger` (`src/components/ui/picker-trigger.tsx`) are pills outlined in `input`, start their text 16px in and draw the chevron in `muted-foreground` 14px from the right. For native selects this is one unlayered rule in `globals.css`, so a component's `px-*` cannot move the text or the arrow. A select inside a sentence opts out with `data-inline`. A choice that needs searching uses one picker, never a search field beside a select.

**Hints** explain a concept or what a control does, in one pt-BR sentence that does not repeat the label. `Hint` (`src/components/ui/tooltip.tsx`, Radix Tooltip) wraps one control and shows the sentence after 400ms of hover or at once on keyboard focus; Escape or a press closes it, and the control is described by it while it is open. A touch never opens it, so it cannot block a tap. A hint never holds what the person needs to act: anything essential stays in the visible text or the accessible name. Icon-only buttons take their name as the hint; module tabs, launcher rows, section tabs and the pin buttons say what the module or view holds (`shell/module-hints.ts`). A concept with no control of its own (a section title, a setting's label) gets `InfoHint` (`ui/info-hint.tsx`): a 24px "i" button that shows the same words as a tooltip on hover and focus and as a popover on click or tap, which is how a phone reads it. Never use a native `title` on a control that has a hint, and never put a hint on text that is not focusable.

**Section tabs** share `sectionTab` and `sectionTabRow` (`src/components/section-tabs.ts`): 40px, 13.5px (14px on a phone), the active tab in medium weight over a 2px ink rule, the others in `muted-foreground`, all on one hairline. On a phone the row scrolls sideways. A case's sections look the same, with mono counts. The versions of a calculation or a proposal use them too (`VersionTabs`, `src/components/version-tabs.tsx`).

## Dialogs and overlays

`DialogContent` (`src/components/ui/dialog.tsx`) is the one dialog:

- 540px wide from `sm`. On a computer it hangs 96px from the top with a maximum height of `100dvh - 8rem`. On a phone it is centered with 16px margins.
- 16px corners, a `border` hairline, `popover` and `--shadow-float`. Padding is 24px at the sides, 22px on top and 20px below, with 18px between its parts.
- The close button, "Fechar", is a 30px ghost 18px from the top right. `DialogTitle` is 17px semibold, and `DialogDescription` 13px `muted-foreground`.
- `DialogFooter` sits under a hairline with its actions on the right. On a phone the actions stack, primary first.

Form dialogs keep their fields in a scrolling area between the title and the footer, so Cancelar and Salvar stay in view on a phone. `AlertDialog` asks before a destructive step ("Sair sem salvar?").

Overlays dim and never blur. `backdrop-filter` breaks stacking in some Safari versions, and a flat `bg-overlay/25` (`/50` in dark) is cheaper on a phone.

- Bottom sheets float 8px from the sides and above the safe area, with 16px corners and a hairline. The geometry is unlayered CSS in `globals.css` (`[data-slot="sheet-content"][data-side="bottom"]`).
- Notificações and the feedback panel are dialogs. On a computer Notificações hangs under the bell, 56px from the top and 12px from the left, and the feedback panel is centered. On a phone they sit at the bottom.
- Menus and popovers are `popover` with 12px corners, a hairline and `--shadow-float`. Items have 8px corners and an `accent` hover.

## Views

**Início** (`/app/command-center`, `src/components/inicio/`) is a `wide` page. The date and time live at the end of the office bar (`bar-clock.tsx`), so the title is "Hoje" with one sentence about the day as its eyebrow ("2 itens atrasados · 3 vencem hoje · próxima reunião às 15:00"), and "Nova tarefa" as the action. Four figures follow as KPI tiles that open where they come from: Vencem hoje, Atrasados (with the brand dot when there are any), Reuniões hoje and A receber no mês (Notificações novas when Honorários is not available). Under them, two columns from `lg`: "Para hoje" leads, one list of personal and shared-case tasks, today's meetings, fees due by tomorrow and new court publications; what is late sits under "Atrasados", then "Hoje". Tasks lead with their checkbox, the rest with an icon, each row ends with its mono time, and after eight rows "Mais N no Calendário" links on. "Casos recentes" (172px cards, "Ver todos") follows. The side column holds "Calendário" (`day-calendar.tsx`): the Agenda's month card (`MonthCard`) at the column's 300px, a dot under days with open meetings or tasks, and under it the chosen day (today until the person picks one) as up to five stacked rows, each opening its place in Calendário, with "Abrir calendário" at the section's end. A month, not a week, because seven 39px columns fit the column and the dots tell the month at a glance. On a phone everything stacks in that order, the calendar last. An empty day reads "Nada para hoje. Nenhuma tarefa, reunião, parcela ou publicação pendente.". Every block reads through the workspace cache (`lib/query`), so returning to Início shows the last answer at once and refreshes it quietly.

**Cofre** (`/app/vault`) is a `wide` page: "Cofre", a grid or list toggle, "Buscar casos" and "Novo caso". The grid holds `CaseCard`s, 248px tall in columns of at least 260px. A card shows the name over a hairline, the client, a summary, "N arquivos · atualizado …", the people and a "•••" menu. The last card is "Biblioteca do escritório". The list view uses stacked rows.

A case (`/app/vault/cases/<id>`) is a space:

- The header has the way back to "Cofre", the name, "cliente · área", the mono process number with the court, the people (30px avatars), "Compartilhar" and a "•••" menu: Editar caso, Conversar sobre o caso, Tarefas e Agenda, Importar do Google Drive, Excluir caso. On a phone, Compartilhar and the menu move to the canvas header.
- The Lume strip (`CaseStrip`) shows only while the Lume works in the case or waits on the person: `brand-soft`, the live mark, "O Lume está trabalhando neste caso." and "Acompanhar" when the panel is collapsed.
- Sections are tabs with mono counts: Tudo, Páginas, Arquivos, Tarefas, Honorários, Processos, Anexos. Referências stays hidden while Pesquisa is not released. A case shared from another office hides Tarefas, Honorários and Processos. "Nova pasta" and "Enviar arquivos" end the row.
- Items are cards (`ItemGrid`, columns of at least 210px) with a 118px preview: a page's first lines, a sheet of paper, image tiles or a folder. Items the Lume wrote carry its mark. On a phone items are rows with a 36px tile. Folders open in place under a trail.

"Enviar arquivos" sends one file per request, in order, and the button counts ("Enviando 2 de 5…"). A failure names its file and the rest continue. "Nova pasta" asks who sees the folder: "Todos do caso", "Só eu" or chosen people. Ancestors restrict descendants. The share dialog adds associates, lists Participantes and manages "Portal do cliente". Anexos turns a scanned PDF and the petition into PJe files: "Propor anexos", "Revise antes de gerar", "Gerar N anexos".

**Documento** (`/app/documents/<id>`) has no `CanvasPage`. A sticky 44px bar holds the trail (the case, or "Conversa"), the title, the save state in words ("Salvando…", "Alterações não salvas", "Salvo"), the tabs Editar and Página, then Versões and Exportar. On a phone the trail hides: a page opened from a case goes back with "Caso" in the canvas header, and Versões and Exportar move there too. Editar is rich text in the Word template's font, size, alignment and spacing, in a 640px column. Página draws the export as pages. Saving is automatic after a pause. Review happens in comments beside the text (see Artifact review).

After the Lume changes the document, each changed block carries the 2px `brand` rule for 6 seconds, and the first one scrolls into view. The marks never enter the text. When the person has unsaved edits, a line with the rule offers "Ver versão do Lume" or "Manter a minha". Selecting text shows "Pedir ao Lume", which becomes one input ("O que mudar neste trecho?").

**Calendário** (`/app/calendar`) opens on Agenda; its section tabs are Agenda and Tarefas (`?view=tasks`), and a task opens at `/app/calendar/tasks/<id>`. **Escritório** (`/app/office`) opens on Clientes, under section tabs that add Associados and Atividade; Associados lists the invitations received and sent, so there is no Convites tab, and a client opens at `/app/office/clients/<id>`. The old `/app/agenda` addresses redirect to these. In both, the eyebrow counts ("3 abertas, 1 atrasada") or names the date. The one action is "Nova tarefa", "Nova reunião" or "Novo cliente". A toolbar holds one line: the search, filter chips (Situação, Relacionamento, Área, Caso, Cliente), Atualizar and the list or board switch.

- Rows are stacked. Tasks lead with their checkbox and end with the date and status in words. Meetings end with the time. Clients end with "N casos" and the city.
- Agenda puts the list beside a month card in a 264px column. Pins count every matching activity in the month, and the count is in the day's label.
- The Lume's suggestions are `brand-soft` rows with the mark, "Sugestão do Lume · …" and "precisa de você".
- Done work leaves the list. Situação starts on Abertas, and finished items are one filter away.
- A client's page lists contact facts, "Tarefas e reuniões", "Casos no Cofre" and "Observações". Practice areas are plain text ("Cliente ativo · Cível, Trabalhista"), never chips.

**Honorários**: the eyebrow sums "A receber", "em atraso" and "recebido". Actions are "Propostas e tabelas OAB" (ghost) and "Novo honorário". Rows end with the value in mono and "vence 09/10" or "venceu", and an overdue fee is urgent. A fee's dialog shows KPIs, "Parcelas" and "Histórico de recebimentos". Propostas show Contratação, Êxito estimado and Total estimado as KPIs.

**Cálculos**: "Novo cálculo" is a grid of `CanvasCard`s and "Meus cálculos" a list. A result shows the total in mono and "Memória de cálculo" as a table.

**Pesquisa** is not released: `unreleasedModules` in `navigation.ts` keeps it out of the launcher, the bar, search, the tutorial, the Lume's suggestions and a case's sections, and its routes answer 404. The Lume's research tools still run from the conversation. When released, Pesquisa (`/app/research`) lists past searches as stacked rows under "Nova pesquisa" (Jurisprudência or Marca). A search and a reader open under a `CanvasTrail` back to "Pesquisa", with actions such as "Atualizar estado", "Fonte oficial" and "Ver na WIPO", icon-only on a phone. A judgment shows "Ementa" and "Inteiro teor" side by side from `lg`. Trademark searches use the WIPO Global Brand Database, and no match never certifies availability. Histories are private to the person.

**Mensagens, WhatsApp and E-mails** list conversations as stacked rows, with unread as the urgent dot. A conversation opens under a trail in a 720px column. The person's messages are `muted` bubbles, the others have none, and the composer matches the panel's. E-mails filters folders with chips on a phone (Recebidos, Com estrela, Enviados, Rascunhos, Todos). From `lg` it has three columns: the folders (rounded 32px rows, the open one on `selected`), the list (rounded rows, the search icon inside the field) and the message. The folders fold into a 56px icon rail with "Recolher pastas", and the folder and list columns resize from the hairline after them, kept per browser like the panel. A message's HTML renders in a sandboxed frame (`email-frame.tsx`): no scripts or forms, links in a new tab, a white page in both themes and remote images blocked until "Mostrar imagens". The mailbox's Opções inteligentes (`SmartOptions`, the mark with no text) offer summaries and replies. Nothing is sent without the person.

**Administração** (`/app/admin`) is a `wide` page for platform administrators. The eyebrow reads "Só administradores da plataforma veem esta área". The Lume strip shows while the Lume works outside a case. Tabs: Feedback, Clientes, Financeiro, Uso, IA, Credenciais, Auditoria. Each section is built from `admin-blocks.tsx`, filter chips, KPIs and `DataTable`s with pills in the status columns. Uso is a dashboard scoped by one row of Cliente and Período menus, with sections as chips: Visão geral (KPIs, "Custo de IA por dia" in columns, cost by client with the share of its current limit, or the client's limit meter once one client is chosen, cost by task, features and Lume tools as bar lists), Pessoas, Execuções (the Lume's traces, which used to be their own tab; `/app/admin/traces` resolves there) and Falhas. Charts (`usage-charts.tsx`) are one series in `chart-mark` (the brand hue stepped into the chart lightness band: `#245E96` light, `#C8704F` dark), on solid hairline grids, with 4px rounded data ends; the column chart reads by pointer and arrow keys and keeps a table for screen readers. A broken model choice is a red line with the reason, never a silent fallback. Auditoria lists the newest first, with "Mais antigos →".

The smaller views follow the same parts:

- **Plano**: the plan's end date in the eyebrow, "Pagar um mês" as the action, KPIs, "Uso" (the usage meter and the extra usage to buy, as "+25% do limite" with its price) and the payments table.
- **Uso** (`usage-meter.tsx`): one bar with `role="meter"`, the window's name ("Uso do mês do plano" or "Uso inicial"), "N% usado" in mono and when it renews. The fill is ink on `muted`, and `brand` from 90%. It never shows amounts, credits or dollars. Perfil and Plano show it; the composer shows no usage.
- **Perfil**: a `wide` page with a heading column from `lg`: "Sobre você", "Como os outros veem", "Uso", "Acesso", "Sessões e dispositivos" and "Seus dados". "Sessões e dispositivos" (`profile/sessions-section.tsx`) lists the open sessions as stacked rows (browser and system, masked IP in mono, last use), "Este dispositivo" as an accent pill on the current one, "Encerrar" on the others, and "Sair de todos os dispositivos" below.
- **Atividade** (`/app/office?view=activity`, `office-activity.tsx`): the office's audit trail. Eyebrow "Acessos, documentos, compartilhamentos e ações do Lume no seu escritório", "Exportar CSV" as the action. "Últimos 7 dias" in four KPI tiles (Entradas, Dispositivos, Downloads e exportações, Ações do Lume). One filter line: category chips, then Pessoa and Período selects. The list groups by day ("Hoje", "Ontem", "20/10"), each row an icon by category, "Quem fez o quê", the category and a non-ok result under it, the mono time, and the brand dot on sensitive events. A filter reloads only the list in place. A row opens the detail in a right sheet (a bottom sheet on a phone) with Quando, Quem, Resultado, Recurso, the masked IP, Região, Dispositivo and Sessão. The Cofre file page ends with "Histórico deste documento".
- **Tutoriais**: videos per module as rows, with the duration in mono.
- **Personalizar Lume**: the rules, the knowledge and the Word template.
- **Notificações**: the tabs "Novas" and "Arquivadas", "Arquivar todas", and rows with a title, a two-line summary and a time. Opening or archiving one moves it to Arquivadas. `?notificacoes=1` opens it.
- **Feedback**: three choices ("Algo quebrou", "Tenho uma ideia", "Não entendi algo"), one question that follows the choice, the screen it concerns and an optional screenshot. `?feedback=relatos` opens the person's reports.

**Revisão de exemplos** (`/app/dataset-review`, `src/components/dataset-review/`) is a `wide` page for reviewing one example at a time. A progress line ("12 de 45 exemplos revisados", a 6px bar, the count by verdict) leads. From `lg` the queue is a 300px column of compact rows (a status icon, "Petição inicial · Civil", the task and the id in mono) with Pendentes, Revisados and Todos chips; on a phone it opens in a bottom sheet from "Fila". The example shows the request collapsed to four lines, the model's plan collapsed and the answer as the content. The decision bar is sticky (above the Lume's pill on a phone): Aprovar, Corrigir and Reprovar. Corrigir opens the original beside "Sua versão"; Reprovar asks for the reason first. Each decision saves and opens the next pending example. J and K move, A, C and R decide, Esc backs out and Ctrl/Cmd+Enter saves; a bare letter never fires inside a field, menu or dialog.

## Motion is the mark's states

Motion says what the Lume is doing. Nothing animates its way onto the page. The mark's states (`.lume-mark` in `globals.css`) are the motion, and the panel's fold is the one exception:

| State | Where | What moves |
| --- | --- | --- |
| `still` | The panel header at rest | Nothing |
| `idle` | The empty panel, the collapsed mark and the phone pill at rest | The supplied static logo |
| `working` | The panel header, the working line, a case's tab and strip | The supplied Reflexo GIF |
| `attention` | Anywhere an approval waits | The supplied Reflexo GIF with a written approval status |

Hovering Opções inteligentes runs one band through a still mark. The working line's words carry a band of ink that runs left to right every 2 seconds (`.lume-working-label`), so a turn that shows no step yet still reads as alive. Two other signals stay because they are state too: the spinner on a running step or a busy button, and the 2px rule on changed document blocks, which fades over 6 seconds. Hover and focus change color only, over Tailwind's 150ms, with `ease-(--ease)`. No fill sweeps or rises. Radix overlays fade through `tw-animate-css`.

The panel is the one surface that moves (`panel-motion.ts`, GSAP). On a computer, collapsing folds it into the Lume's button on the bar: it scales and fades toward the button while the canvas widens into its place and the bar's Lume side shrinks to its buttons. Opening unfolds it from the button. The tween takes 0.5s with `expo.out`, the `--ease` curve. CSS already holds the state being entered, so the tween runs from the state being left and then clears its inline styles. The focused mode and the phone switch at once.

Under reduced motion the global rule in `globals.css` stops every animation and transition, and the panel switches without its tween. The mark uses the static PNG in every state, and spinners carry `motion-reduce:animate-none`.

## Mobile

- The viewport is `viewport-fit=cover` with `interactive-widget=resizes-content` (`src/app/layout.tsx`), so the keyboard resizes the layout and the composer stays visible.
- `md` (768px) splits phone from computer. Use `max-md:` for phone overrides.
- Use `dvh`, never `vh`. Respect the safe areas: the canvas header pads the top inset, and the pill, sheets and panels clear the bottom one.
- The composer's text is 16px on a phone and starts at one row.
- Nothing widens the page. Grids use `minmax(0, …)` tracks, toolbars use `min-w-0`, and long names truncate.
- Tab strips and chip bars scroll sideways. They never wrap or cut a word.
- A view's header actions move into the canvas header with `CanvasPhoneActions`, and its way back with `CanvasPhoneBack`.
- Views with their own scroll regions lock the canvas scroll (`.canvas-scroll:has(…)`) and hide the pill.

## Accessibility

- **Focus is always visible.** Every control shows a ring or an outline in `ring` on keyboard focus: 2px on most, a 3px ring at 50% on `Button`. The Tailwind 4 trap: `outline-none` sets the outline style to none, and `focus-visible:outline-2` only sets its width, so no outline draws. Never put `outline-none` and `focus-visible:outline-*` on one element. Either use the outline alone (`focus-visible:outline-2 focus-visible:outline-ring`, as `CanvasRow`, `Chip` and `CanvasCard` do), or pair `outline-none` with `focus-visible:ring-2 focus-visible:ring-ring`, as the office bar and the panel do.
- **Touch targets are 44px on a phone.** Add `max-md:h-11` or `max-md:size-11`. `Button` `lg` is 34px and is not a touch size.
- **Form ids come from `useId`.** Derive related ids from it (`${id}-name`). Never hardcode an id.
- **Every control has an accessible name.** Icon-only buttons take `aria-label`, with a `Hint` on a computer. Icons and the mark are `aria-hidden` unless labelled. Rows whose text is not the action pass `label`. Counts belong in the label ("Notificações, 2 não lidas"). State icons carry screen-reader text.
- **Status is announced.** Loading lines use `role="status"`, errors `role="alert"`, and the panel's status line is `aria-live`.
- **Focus returns where it came from.** Closing a panel, a sheet or the history focuses its opener. Opening the Lume focuses the composer.
- **Reduced motion is respected.** See the motion section.

## Copy

All UI text is pt-BR, in sentence case and plain words. A status is a word, never a color alone. Ongoing work ends in an ellipsis ("Salvando…"). A button names what it does ("Criar pasta", "Enviar arquivos"). An error says what failed and what to do ("Não foi possível carregar os casos." with "Tentar novamente"). Copy says only what the product does and only what is actually sent. A spoken message shows its words, never "Mensagem de voz".

## Banned patterns

- A chip as anything but a filter, and a pill as anything but a status in a place the prototype uses one.
- Lines between list rows. Space and the hover fill separate rows. A hairline splits only structure: a header, a tab strip, a table's header, a dialog's footer.
- Tinted fills other than `brand-soft` for the Lume's own work and `muted` for sunken surfaces. No colored alert boxes.
- Bullet lists in UI chrome. Use rows, a table or a sentence.
- A bordered card inside a bordered card.
- Gradients, glows, emoji and decorative icons beside headings. Use the supplied logo and animation. The only gradients are the office sky behind the surfaces, the quiet sunrise in the Lume's chat (`horizon-soft`; never on the office's ground or on canvas pages) and the landing's sunrises.
- A color per module, on icons, rules or anywhere else.
- Entrance animations, sweeping or rising hover fills, and blurred overlays. The landing alone reveals its sections on scroll.
- A chat, a second logo or a shortcut tile to the Lume inside a view.
- Hex values in components.

## Night by default

Dark, the landing's night, is the default for everyone; light stays one click away. `ThemeProvider` (`src/components/theme-provider.tsx`, `defaultTheme="dark"`) stores the person's choice under `k5-theme`, and the system setting never decides. The manifest and the first paint use the dark ground (`#1A1918`). Dark is the same system with other token values. Brand fills keep ink text. `theme-color` follows the theme: `#FDFDFB` in light, `#1A1918` in dark. The strip and the phone menu toggle the theme with a Sun or Moon icon (`useThemeToggle`). `ThemeSwitch`, two small circles, stays on the legal pages, the recovery and client layouts and the sidebar footer. The landing is dark only: its root carries `dark` and `landing-night`, which set the dark tokens on a deep blue ground (`#0B0E16`) whatever the person saved, and the page sets `theme-color` to that ground, which `ThemeColor` leaves alone there.

## Logo

The mark uses the PNG supplied by the product owner, at `public/lume-mark.png`. `LumeMark` renders its alpha mask in currentColor. `LiveLumeMark` shows `public/lume-reflexo.webp` while working: the supplied GIF with its dark ground turned into transparency, a light mark the light theme inverts or awaiting confirmation; reduced motion keeps the still mark. The icon assets retain this supplied identity.

## Landing, recovery screens and Lume Labs

**Recovery screens** (`src/components/auth-shell.tsx`) frame the office's password recovery. They speak the office's language in Lora: warm paper, rounded cards, ink buttons and no orange outside the mark. Hover and focus change color only; nothing enters with an animation. On `canvas`, the left column holds the mark and "Lume" over the theme switch, then a centred heading (40px, 52px from `sm`, 60px from `lg`), a one-line subtitle and the form in one `card` with 24px corners and a hairline. Fields and the full-width ink submit are 44px at every width, and the way back to the access sits under the card. From `lg` the right column is the access video in a 16px frame, 24px from the edges. The screen splits in two equal halves; the frame keeps the video's 9:16 at the full height of the screen and sits centred in the right half (narrower when the half is too narrow). The video is the first five seconds of the source cut without re-encoding (`public/media/acesso.mp4`, 720x1280), muted and looping, with `acesso.jpg` as its first frame. Only a wide screen loads it, reduced motion holds the first frame, and it is `aria-hidden`. The client portal keeps its own layout.

**Landing** (`/`, `src/app/page.tsx`) is the public page and the office's access: people sign in and sign up there. Its structure follows the Hark Pro landing the product owner chose as the reference. It is open, with no guide lines: the night (`landing-night`, the dark theme on a deep blue ground) with wide gaps between sections, Lora everywhere at weight 400, and color only in the sunrises. It is dark only (see Night by default).

- **Header**: fixed and transparent over a fade of the night. The mark and "Lume" on the left; "Entrar" (quiet) and "Criar conta" (ink pill) on the right, both pointing at the hero's access card.
- **Hero** (`#acesso`), on the hero's sky (`night-sky` with `sky-warm`, the warm grey of the dark theme's cards instead of the night's blue, under the arc of `HeroSunrise`, `src/components/landing/hero-sunrise.tsx`), kept minimal. Its sunrise is the page's largest: the dome rises from under the carousel to the top of the hero, so the access card sits on the glow and only the top corners keep the warm grey. From `lg`, two columns, the right one a little narrower than half: on the left, the access card alone, and in the hero's top left corner the mark in the text color with the name "Lume" beside it in Lora at weight 500, still; on the right, the access video (`acesso.mp4`) in a 28px frame with nothing over it, centred in the height at 90% of the screen (820px at most) and 40px from the right edge (64px from `xl`). A phone shows it 520px tall, 640px from `sm`. The heading (`h1`) is there for search and screen readers only. On a phone the card comes first and the video follows.
- **Carousel** (`TaskCarousel`), still in the hero's sky, inside the dome of its sunrise, with the sky sinking into the night under them: cards in perspective, with the center one facing the reader and the sides turned away. The center card shows the Lume at work and, under it, the request in a bubble. It advances on its own and has a pause button.
- **Presentation** (`#apresentacao`): a wide 28px card on a rose sunrise for the presentation video.
- **Rows**: five blocks alternating text and media. A 34px to 40px heading, short paragraphs in `foreground` at 16px, and the media in a 28px card on a sunrise, each in its own hue, with glass cards on it.
- **Statements**: two large centred sentences (44px, 64px from `md`, 80px from `lg`), each with a glass pill. The first rises over a blue horizon arc, low enough that the sentence stays on the night.
- **FAQ**: native `details` in a column, also sent as `FAQPage` JSON-LD. Answers state only what the product does.
- **Closing access** (`#cadastro`): a heading on the night and the same access card over the strongest horizon arc, the page's sunrise.
- **Footer**: the mark, link columns (Produto, Conta, Legal), "Instalar o Lume" while the app is not installed, and "© 2026 Lume".

**Sunrises** are the landing's only gradients, defined as utilities in `globals.css`: a dome of night low in its box with a glowing rim, violet, then rose, then peach, fading into the sky. `horizon-arc` is the dome alone, sinking into the night at its foot; `sunrise` puts it in a box of night sky (the hero, the presentation and the media cards). `sunrise-rose`, `sunrise-gold` and `sunrise-tide` change the hues, and `--sun-w`, `--sun-h` and `--sun-x` size and place the dome. Text never sits on the rim: headings stay on the night above it, and what sits on the glow is a glass card.

**Glass** is a card over a sunrise: `card` at 75%, a background blur, a white hairline and `--shadow-float`, with 16px to 20px corners. It is the only place the landing blurs.

**Buttons** on the landing are pills: ink (`primary`) for the main action, `secondary` for the rest, 44px tall.

**Access card** (`src/components/landing/access-card.tsx`): one e-mail field and "Continuar". The server answers whether the address has an account (`POST /api/auth/access/lookup`, under the same per-client rate limit as sign-in), and the card opens the password, or the sign-up (name, office, password, confirmation, the terms and the Turnstile check). The title above the field is "Entrar" while the address has an account (the password follows) and "Cadastrar" when it does not (the sign-up follows). When the title changes, it rises in with a blur over GSAP, and the fields of the new step come in one after another (`data-enter`, 60ms apart); reduced motion shows the change at once. The chosen address shows in a row with "Alterar", which starts over. Invitations and message claims open the card in its mode with a line about the context. A person already signed in sees "Abrir o Lume". `/sign-in` and `/sign-up` only redirect here.

**Motion**: sections marked `data-reveal` fade in and rise 16px once, as they enter the viewport (`LandingMotion`, 700ms on `--ease`). The hero's arc is the landing's loading moment. On the first visit of a session, with motion allowed, the hero waits in the dark while the arc rises from below (1.8s, `expo.out`, GSAP); from 1s the mark, the access card, the video and the carousel come in one after another (`data-intro`, 120ms apart). A script run while the HTML is parsed (`introScript`) hides them before the first paint, and CSS shows them after 4s should the script never run. Reloads in the same session, client navigations back to the landing and reduced motion skip the intro. Afterwards the arc breathes, slowly (7s, scale up to 1.04 from its foot), while the hero is on screen. The access card animates only when its step changes (see the access card). The carousel advances every few seconds and pauses on hover, on focus, off screen, in a hidden tab and with its button. Under reduced motion nothing moves and the carousel holds still.

**Media**: real people and third-party logos are allowed. Data is not: no sample clients, names or figures, in drawings or in captures. Until the captures arrive, each media slot is a placeholder drawn in product words and grey bars (`src/components/landing/landing-media.tsx`), marked in the code as a placeholder. Media is decorative and `aria-hidden`; the text beside it says what it shows.

**Lume Labs** (`/labs`, served at labs.lume.software by `src/lib/labs-host.ts`) is its own dark page in Lora, outside the light and dark themes. `Lume Labs` set bold and uppercase spans the viewport in one line over `<LabsSunset />` (`src/components/labs/labs-sunset.tsx`): a low grainy sun behind a grassy hill with a walker on the crest, drawn as vector and decorative (`aria-hidden`).



## Artifact review

Review is a set of comments on the text, as in a shared document (`document-comments.tsx`). A comment is a point the Lume registered (`validationIssues`: `title`, a `reason` that says why it needs a look, never just "não verificada", and the `quote` it sits on), a citation the check found wanting, or the person's own. From `lg` the comments are a 320px column beside the text in Editar; below it, "Comentários" in the tab row opens them in a bottom sheet.

- The quoted text carries a brand underline with a light fill (`comment-marks.ts`, decorations only, never in the Markdown or the Word file). Choosing a comment fills its mark and scrolls the text to it; clicking a mark chooses its comment.
- A card shows the point in medium weight, the quote with a brand rule, the reason, "Detalhes" and the source when there is one. The person answers in the card ("Responder"), edits the answer, or resolves it ("Resolver"); resolved comments fold under "Resolvidos", with "Reabrir".
- Selecting text offers "Comentar" beside "Pedir ao Lume" in the selection menu. The person's comment (`artifact_comment`, up to 500 characters of quote and 2,000 of text) is "Seu comentário": they edit it, delete it ("Excluir") or resolve it, and it goes to the Lume as written. It belongs to the document, not a version, and only its author sees it.
- "Enviar ao Lume" heads the column, beside the title. It sends every answered comment and every open comment of the person's in one message, each with its point, quote and answer, and marks them "Enviado ao Lume". When the Lume writes the next version, those comments are resolved. Answers follow their comments into the person's later versions. The button reads "Enviar N ao Lume"; when it is disabled, the line under it says why (nothing open, everything already sent, or the Lume's points still unanswered).
- "Fontes e citações" folds at the foot of the column: the document's sources and "Conferir citações", which saves and runs the citation check again. The Lume already checks the citations of each version it writes, so this is the recheck after the person edits. Loading shows three quiet card shapes; with nothing open, one line says where comments come from.
- From `lg` the column folds away for a wider text. "Comentários" with the open count, at the end of the Editar/Página row beside the template name, toggles it (`PanelRightClose`/`PanelRightOpen`, `aria-expanded`, `aria-controls="document-comments"`); the column stays mounted, hidden, so replies being typed are kept, and nothing animates. The choice is kept per browser (`lume:document-comments`). Clicking a comment's mark in the text opens a folded column for that visit only. Below `lg` the same button opens the bottom sheet.

Honorários carries BetaLabel alongside its name, through the shared navigation model.

The Gmail Lume menu has two actions: Resumo and Classificar. Resumo opens the period selector;
no summary request runs until the person chooses Dia, Semana or Mês.
