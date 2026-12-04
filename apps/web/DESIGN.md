# Justisia design system

The office is a calm daylight workspace (`--office-sky` in light, plain `#0F0F0F` night in dark): a sidebar down the left, a quiet desktop utility bar on top, and two floating paper sheets (`rounded-[20px]`, hairline `border`, soft `--shadow-sheet`) with a 10px breathing gap between them — Justisia's expandable sheet on the left and the active module or document beside it on the right. The person works across Hoje, Próximos, Calendário, Cofre, Casos, Comando and the modules, asks Justisia from its panel or from contextual triggers across the workspace, and watches Justisia act in the plan, the approval card and the canvas. The base is cool ink on white paper, or light on true black and greys in dark, with color where it means something: the interface and the conversation in DM Sans, titles and documents in Lora at regular weight (`400`), and primary actions as pure ink pills (`rounded-full`). Justisia's color is the landing's sky blue (`brand`), in both themes.

Names: the product, the company, and the agent are all **Justisia**, under `justisia.com.br` (the product was called Lume, then briefly Tensor Jud, then Signum with agent Sig; code identifiers keep `lume`). In copy, **Justisia** is always feminine ("a Justisia", "na Justisia", "da Justisia", "à Justisia", "pela Justisia") for the service, the account, the plan, the data, the site, and the agent who acts (reads, writes, remembers, asks, works). The current naming rules are in `docs/plano-rebranding-tensor-jud.md` (Frente 10).

## Moving to daylight floating sheets, color, shape and room

Since 03/11/2026 the office moved away from a page of text (`docs/plano-cor-forma-copy.md`). Since 23/11/2026 it adopts the **daylight floating-sheet shell** (`docs/plano-workspace-folhas-diurnas.md`): the landing's breathing pale-sky ground behind floating white sheets, real `LumeLogo` branding with zero fake OS window chrome, a left-hand expandable Justisia sheet beside the active workspace sheet with four fluid modes (`collapsed`, `floating`, `split`, `focused`), and unified quiet empty states that preserve every screen's native structure. The rules in Principles, Color and shape, Room, Office shell, Copy and Banned patterns describe the target; where older descriptions under Views disagree while migration is in progress, these target rules and `docs/plano-workspace-folhas-diurnas.md` win.

## The landing is the reference

Since 25/10/2026 the landing, `/` (`src/app/page.tsx` and `src/components/landing/`: `landing-sections.tsx`, `product-demo.tsx`, `meeting-hands.tsx`, `paper-sky.tsx`, `lume-logo.tsx`, `access-card.tsx`), is the single source of truth for the look, the feel and the behavior of every Justisia surface. It replaced the earlier landing, first reviewed at `/re-home`; anything still drawn in that earlier language (the hex palette, the old mark, `themis.webp`) is a leftover, not a reference.

The landing sets the rules in two ways:

- **Its own surfaces** set the public language: daylight on the office's tokens, the day sky with the film of Lady Justice, the Geist voice, ink pills, glass and the new logo. Every public surface follows it (see Landing and public surfaces).
- **`product-demo.tsx`** redraws the office. The landing stopped mounting it on 13/11/2026, and the file stays as the reference drawing: the bar and its tabs, Justisia's glass panel, the plan card, the approval card, the composer, a case and a draft. That drawing is the target for the office. Where it and the code disagree, the drawing wins, unless it shows something the product does not do (see What the demo shows).

When a rule in this file and the landing disagree, the landing wins and this file is updated. The prototype files (`Main.dc.html`, `Celular.dc.html`, `Sistema.dc.html`) are older references still cited in code comments; they lose to the landing.

The UI is built on [shadcn/ui](https://ui.shadcn.com) (Radix, `radix-nova` preset) with Tailwind v4. Primitives live in `src/components/ui/` and are ours to edit. The canvas page and its controls live in `src/components/canvas/`, the shell in `src/components/shell/` and the panel in `src/components/lume-panel/`. Tokens are set in `src/app/globals.css`. Style with Tailwind utilities and tokens, never with hex values; the landing itself is written on tokens.

## Principles

1. **One Justisia conversation, multiple contextual entry points.** `LumeWorkspace` mounts one `AgentChat` runtime inside the right-hand floating panel (`aside#lume-panel`). Views never create a second chat runtime or competing conversation; instead, contextual triggers (`Hoje` quick composer, top Omnibar `⌘K` "Perguntar à Justisia", `Pedir à Justisia` in Casos/Comando, file `Resumir`/`Revisar` actions, Agenda review blocks, and selection actions in `document-bridge.tsx`) feed that single Justisia conversation with the open context already attached. What Justisia does shows in the panel as `Plano da Justisia`, `ApprovalCard` and entregáveis, and in the workspace as the tab, row or block it touched.
2. **Cases are spaces.** A case is a place with its people, its sections and its items drawn as previews, not a folder in a drive. Each case opens in its own canvas tab, and Justisia reads the open case as the subject of the conversation.
3. **Ink, Justisia's blue and color with meaning.** Hierarchy comes from size, tracking and the ink ramp, not from weight. `brand` is the landing's sky blue in both themes, and appears only where Justisia acts or where something needs the person. Green, amber and red say a state: done or safe, attention, wrong or late. Modules have no color, and icons are line drawings in the text color.
4. **Real data only.** Every name, figure and sentence on screen comes from the office's records or Justisia's work. The empty panel builds its day sentence from the agenda, and its suggestions offer only what Justisia can do from the open view. No view ships sample content. The landing invents no numbers or clients outside its product demo, which says "Demonstração com dados fictícios" beside it, and its prices are the ones offices pay. A drawing of a format (the shape of what a playbook delivers) is allowed because it carries no invented name or figure.
5. **Quiet, cohesive states.** Empty states preserve each view's real header and native layout structure (for example, Calendário keeps its real 3-day/5-day time grid visible beneath one quiet floating daylight card; Hoje keeps its header and date ribbon; the sidebar hides populated lists and shows `"Nenhum caso cadastrado"`). Never swap an empty screen for a disconnected welcome hero or foreign card language. Error states stay one short pt-BR sentence in `muted-foreground`, with "Tentar novamente" where a retry helps. Loading shows the shape of what is coming in static `muted` blocks. No illustrations and no colored alert boxes.
6. **Daylight and room.** The landing's feel is a calm day: white paper, wide margins, large headings at regular weight, short paragraphs in `muted-foreground` at a reading width, and one ink action per block. A screen says one thing at a time; it never fills space with cards or labels.
7. **Show before you write.** If a fact has a shape, draw the shape: deadlines on a line, a result as colored points, progress as a bar, values as a chart. The words name what the shape shows and do not repeat it.
8. **Fewer words.** A row or card has a title and at most one line of detail. The rest waits until the person opens the item. An explanation stays only when the person needs it to act safely.

## Color and shape

Color means something or it is not there. The tokens are `success` and `warning` for marks, `success-ink`, `warning-ink` and `destructive` for text, and `brand` and `brand-ink` for Justisia.

- **A status is colored text.** "2 citações conferidas" in `success-ink`, "Tem prazo" in `warning-ink`, "Venceu ontem" in `destructive`, "Usa o módulo Cálculos" in `brand-ink`, at 12.5px to 13.5px medium. There is no container, tinted fill or rounded edge around it. Text that says nothing about a state stays in `foreground` or `muted-foreground`.
- **Color never stands alone.** A colored mark has a word beside it or an accessible name, in both themes.
- **Marks are data.** A dot, a segment or a bar in color stands for a real value, and its count or position comes from the record. A drawing with no data behind it is decoration and stays out.
- **Forms repeat.** The same kind of fact takes the same drawing on every screen: points in a row for a checklist's result, a line with a marker for today for deadlines, a filled or empty dot in a table for yes or no, a segmented bar for parts of a whole. Empty and error states stay one sentence, with no illustration.
- **One panel per view.** The drawing that matters most may sit on a `rounded-4xl` panel on `canvas`. Other sections sit on the paper.

`StatusText` (`canvas/canvas-controls.tsx`) draws a state as colored words, by its `tone`: `success`, `warning`, `danger`, `lume` or `muted`. `SegmentedBar`, beside it, draws parts of a whole with the same tones: 8px tall, 3px between segments, and `label` says in words what the colors show. With `units`, each unit is its own equal segment.

## Room

- Sections of a view are 56px apart on a computer and 32px on a phone.
- A section title is Lora 20px and a group inside it 17px, with 18px to its content.
- Explaining text is 15px to 16px at 1.55 in `muted-foreground`, at most 56ch wide.
- A title and its detail sit on separate lines, never side by side.

## One workspace, one conversation

The office layout mounts `LumeWorkspace` once. Its controller owns authorized resources, navigation, draft saves and the scope frozen for each message. `OfficeShell` draws the redesigned chrome through `useRedesignShellState`; it does not create a second navigation store or a second chat runtime. Client canvas metadata never grants access.

A case's tabs are Arquivos, Conversas and Notas, with Prazos, Tarefas and Pessoas in its aside. References return with Pesquisa. Personalization lives in Perfil → Justisia. Notifications, feedback and onboarding dialogs stay centered and rounded on desktop and mobile.

## Tokens

Set in `:root` and `.dark` in `globals.css` and used through Tailwind classes such as `bg-pane`, `border-border-strong` and `text-muted-foreground`.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `background` | `#FCFDFE` | `#161616` | The landing's paper, the canvas, and the shell ground and the panel on a phone |
| `pane` | `#F9FBFD` | `#191919` | Sunken areas inside the panel |
| `card`, `popover` | `#FFFFFF` | `#1C1C1C` | Cards, KPI tiles, the plan and approval cards, the composer, menus and dialogs, the landing's inner panels |
| `muted`, `secondary` | `#EDF1F6` | `#262626` | Sunken fills: the person's message, choice pills at rest, the landing's plan block, avatars without a photo, `kbd` |
| `foreground` | `#121A26` | `#ECECEC` | Text, the landing's ink |
| `muted-foreground` | `#5D6979` | `#A1A1A1` | Secondary text and paragraphs, row icons, eyebrows, inactive tabs |
| `subtle-foreground` | `#677283` | `#8C8C8C` | Placeholders and quiet notes ("© 2026 Justisia"), 4.5:1 on `background` and on `muted` |
| `primary` | `#000000` | `#F2F2F2` | The ink pill: primary buttons, the send button, a chosen choice pill, the announcement line, with `primary-foreground` (`#F9FBFD`, `#161616`) |
| `accent` | ink at 4.5% | white at 5% | Hover fills |
| `selected` | ink at 7% | white at 8.5% | The current sidebar row, the open conversation, a choice pill under the pointer |
| `border` | ink at 9% | white at 8% | Hairlines inside content: cards, tab strips, table headers, dialog footers |
| `border-strong` | ink at 16% | white at 14% | A hovered card, the composer |
| `input` | ink at 16% | white at 14% | Control outlines |
| `line` | ink at 14% | white at 12% | Structure: the landing's footer grid, the rows of a list of facts (questions, what a plan includes, prices), section splits |
| `brand` | `#1764D2` | `#6AA8F0` | Justisia. See the list below |
| `brand-ink` | `#1452AE` | `#8EBDF4` | Brand text on paper: a running or waiting step, "precisa de você", relevance in case law |
| `brand-soft` | brand at 9% | brand at 16% | The Justisia strip, rows Justisia prepared |
| `brand-foreground` | `#FFFFFF` | `#0A0A0A` | Text on a brand fill |
| `ring` | `#4A8BE0` | `#6AA8F0` | Focus rings and the composer's focus border |
| `destructive` | `#B3261E` | `#FF9C94` | Error text, a late or wrong state and the destructive button |
| `success` | `#1E8A5B` | `#4CC48C` | A mark for a done or safe state (3:1 on the surfaces) |
| `success-ink` | `#17693F` | `#6FD6A3` | Text for a done or safe state (4.5:1 on the surfaces) |
| `warning` | `#BF7B0E` | `#E8AE45` | A mark for a state that needs attention (3:1 on the surfaces) |
| `warning-ink` | `#84570A` | `#EDBB63` | Text for a state that needs attention (4.5:1 on the surfaces) |
| `overlay` | `#121A26` | `#000000` | The dim behind dialogs and sheets, at 25% (50% in dark) |
| `canvas` | `#F1F4F8` | `#0F0F0F` | Flat ground for the sidebar and quiet bands. The sidebar tokens repeat its value |
| `panel` | `#E6EBF1` | `#262626` | Flat grey blocks |
| `chart-mark` | `#245E96` | `#4F8FDB` | The one series of a chart |
| `day-sky` | `#0063B8` | `#0063B8` | The landing's hero sky, the blue of its film (`themis-nuvens.mp4`), and the frame of the presentation film. Set in `:root` |
| `--shadow-float` | `0 1px 2px` and `0 12px 32px`, ink at 5% and 9% | `0 1px 2px` and `0 16px 40px`, black at 40% and 45% | What floats above sheets: glass, the landing's header pill, menus, dialogs, quiet calendar empty cards, the scroll-to-latest button |
| `--shadow-sheet` | `0 1px 2px` and `0 10px 28px`, ink at 4% and 5% | `0 1px 2px` and `0 12px 32px`, black at 35% and 35% | The two floating desktop workspace sheets (`#main-content` and the right `Justisia`/`Entrada` sheet) resting over `--office-sky` |
| `--ease` | `cubic-bezier(.16, 1, .3, 1)` | same | Expo out, for every transition: `ease-(--ease)` |
| `--office-sky` | the landing's pale morning sky (`#DAEAF9` → `#F1F4F8`) | a plain night, `#121212` to `#0E0E0E` | The desktop shell's breathing ground behind the sidebar, top utility bar and floating workspace sheets |
| `--glass-edge` | white at 70% | white at 8% | The hairline of `glass` |

On the older `Sistema.dc.html` board, `background` is "Canvas", `pane` is "Painel do Lume", `card` is "Cartão", `muted` is "Afundado", `muted-foreground` is "Texto secundário" and `canvas` is "Fundo do app". The token named `canvas` is not the canvas surface: it is the ground the canvas sits on.

`brand` marks only these things:

- the 8px dot that marks where Justisia works or waits: a canvas tab, the collapsed Justisia button
- the 6px urgent dot on a row, and the unread dot on the bell
- running and waiting plan steps, in `brand-ink`
- the outline of an approval card while it waits
- the Justisia strip of a case and of Administração, in `brand-soft`
- rows Justisia prepared: `DataTable` `highlight` and Agenda suggestions
- the 2px rule on Justisia's results: changed document blocks, its e-mail summaries, saved-copy notices
- a Cofre file Justisia read: its card's border and the "Lido pela Justisia" pill, in `brand-ink`
- a document's status line while Justisia works on it ("Pedido enviado à Justisia…") and the checked citations' `CheckCircleIcon`
- the underline of a commented quote in a document, and its fill once chosen (a citation's underline takes its state's color, see Artifact review)
- focus rings and the composer's focus border

On the landing `brand` marks the same things inside the product demo, and nothing else: the page's own blue is `day-sky`.

## Type

The office reads like a desk: a quiet sans for the tools, a book face for what is written. The landing keeps its two voices.

- **DM Sans** (`--font-dm-sans`, variable, latin and latin-ext, loaded in `app/layout.tsx`) is the interface and the conversation: `font-sans` resolves to it and `<html>` carries `font-sans`, so anything without another class is DM Sans. Rows, controls, menus, the composer and Justisia's answers are set in it.
- **Lora** (`--font-lora`) sets titles and documents: `font-heading` and `font-serif` resolve to it. Titles take `font-heading`: the view title (`viewTitle`), `CanvasSection`, `DialogTitle`, `SheetTitle`, the empty panel's greeting and the conversation titles. Document text takes `font-serif`: the editor falls back to it when the Word template names no font (`.document-prose`), and the page preview, the release preview, a proposed page, a Cofre file's text, a model's text, Cofre's document text and a judgment's full text are set in it. The landing draws the product in Lora (`DemoWindow` sets `font-serif`) and sets its one manifesto in it (`meeting-hands.tsx`); Lume Labs is Lora too.
- **Geist** (`sans` in `src/components/landing/fonts.ts`, applied with `sans.className`) is the landing's voice: its headings, paragraphs, pills and footer. Every public surface outside the office speaks it too: the access and recovery screens, the client portal, invitations, the legal pages, errors and e-mails.

Geist Mono stays for the office's mono roles, so figures line up in columns. A `type-lora` element on the page swaps `--font-geist-mono` for Lora on `:root`, so portaled dialogs and menus follow; the landing has it and puts Geist Mono back inside the product it draws (`appMono`). The landing sets its own figures in Geist with `tabular-nums` ("R$ 199,00").

Weight: titles are set at 400, larger instead of heavier, in both voices. 500 is for emphasis (a row title, the "Justisia" beside the logo), and 600 only for "A Justisia" leading the hero's sentence. Tracking tightens as the size grows: -0.01em at 17px, -0.015em at 20px, -0.02em to -0.025em at 28px to 40px, -0.03em from 40px. The office's body is `text-sm` (14px) with no extra tracking; `text-xs` and `text-sm` set line-height 1.45.

Reading text follows the landing: paragraphs that explain are 15px to 17px in `muted-foreground` at `leading-relaxed`, with `text-pretty` and a width in `ch` (`max-w-[46ch]` to `max-w-[62ch]`); headings that wrap take `text-balance`.

**Landing scale** (Geist):

| Role | Size | Where |
| --- | --- | --- |
| Section title | 40px, 52px from `sm`, 64px from `lg`; leading 1.05, -0.03em | Stages, "A Justisia em 30 segundos", "Perguntas frequentes" |
| Block title | 30px to 48px, leading 1.08, -0.03em | "Pergunte à Justisia sem sair da tela em que está", the plan's heading |
| Hero sentence | 28px, 36px from `sm`, 40px from `xl`; leading 1.18, -0.025em | `h1` on the sky |
| Manifesto | Lora, 30px, 44px from `sm`, 56px from `lg`; leading 1.2, -0.02em | The sentence between the hands |
| Question, small heading | 17px to 20px, -0.01em to -0.015em | FAQ questions, "Plano Justisia", "Módulos extras" |
| Paragraph | 16px to 19px, `muted-foreground`, `leading-relaxed` | Under every title |
| Price | 40px, -0.03em, `tabular-nums` | The plan |
| Interface | 13.5px to 15px | Status text, links, rows of facts |

**Office scale** (Lora for the titles, DM Sans for the rest):

| Role | Size | Where |
| --- | --- | --- |
| View title | Lora, 38px, 400, leading 1.1, -0.025em (28px on a phone) | `CanvasHeader`, the view titles that draw their own `h1` |
| Section | Lora, 20px, 400, -0.015em | `CanvasSection`, profile sections |
| Dialog title | Lora, 20px, 400, -0.015em | `DialogTitle` |
| Greeting | Lora, 22px, 400, -0.015em | The empty panel |
| Conversation | 15px at 1.6 for Justisia, 15px at 1.55 for the person | The thread, at 15.5px on a phone |
| Interface | 14px for row titles and buttons, 13.5px in inputs, tabs and table cells | Rows, controls |
| Meta | 12.5px to 13px in `muted-foreground` | Eyebrows (13px), row details, statuses |
| Mono | Geist Mono, 12.5px (`font-mono text-[12.5px]`), never a sentence | Process numbers and other long codes. Times, dates, values and counts are DM Sans with `tabular-nums` |

Icons are Phosphor at the regular weight, imported from `src/components/ui/icons.ts` (`AppIcon` is their type). That module wraps Phosphor's server-safe icons, so they render in server and client components, sets 24px until a `size-*` class or a parent rule sizes them and hides them from screen readers unless they get a name. Sizes: 16px in rows and buttons, 14px in tabs and chips, 18px in the phone's top bar. A filled glyph (the stop square, a pinned pin) takes `weight="fill"`, never a `fill-*` class. Add a new glyph to `icons.ts` before using it. Icons take the text color or `muted-foreground`.

The utilities `display`, `page-title`, `label-mono` and `square-dot` belong to an older language. Canvas views, the panel and the landing don't use them, and no new screen should: a label is sentence case in `muted-foreground`, never mono capitals.

## Radius

Wide corners, and pills for whatever the person presses or types in. The steps are set in `@theme` in `globals.css`, so a class keeps its role when the value changes.

| Step | Class | Use |
| --- | --- | --- |
| 10px | `rounded-sm` | Small tags, `kbd` |
| 12px | `rounded-md` | Rows, menu items, `CanvasRow` |
| 18px | `rounded-lg` | Cards, KPI tiles, the plan and approval cards, text areas |
| 24px | `rounded-xl` | Dialogs, menus, popovers, search, bottom sheets, the notification and feedback panels, the composer, a panel inside a landing block |
| 28px | `rounded-4xl` | The panel and the canvas on a computer, the landing's blocks (the plan, the presentation film) |
| 20px | `rounded-[20px]` | The person's message |
| Round | `rounded-full` | Buttons, icon buttons, inputs, selects, pickers, choice pills and filter `Chip`s, segmented toggles, canvas tabs, the landing's header, avatars, dots, the phone's top-bar buttons |

## Office shell

### Computer

`OfficeShell` fills the viewport (`h-dvh`) on `--office-sky` (pale daylight sky in light, plain `#0E0E0E` night in dark). A skip link, "Ir para o conteúdo", comes first, followed by a quiet **desktop top utility bar** (48px, transparent over `--office-sky`, with translucent glass pills and **zero** fake OS window chrome) and, below it, the sidebar and two floating paper sheets (`rounded-[20px]`, `bg-card`/`bg-background`, 1px `border`, `--shadow-sheet`) separated by an 8px–10px gap:

- **Top utility bar** (desktop):
  - Left: real web workspace controls — `Recolher barra lateral` (`SidebarSimple`), `Nova tarefa ou pedido` (`Plus`), `Voltar` and `Avançar` (`history.back()` / `forward()`). Never macOS traffic lights or desktop window decorations.
  - Centre: Omnibar pill (`Buscar casos, prazos ou perguntar à Justisia…`, `⌘K` / `Ctrl K`) opening `SearchDialog`.
  - Right: single `Justisia` toggle pill (click opens Justisia, click again hides it; carries the 6px `brand` dot while Justisia works or waits), `Notificações` bell, and quick theme icon toggle (`Dia` / `Noite`).
- **Justisia floating sheet** (`aside#lume-panel` "Justisia"): mounted once and kept alive while collapsed. Sits on the left beside the sidebar, separated from the workspace sheet by an interactive `ResizeHandle` (`resizes="before"`, width persisted in `localStorage` as `lume:width:lume-panel`).
- **Main workspace sheet** (`section` "Canvas do escritório", holding `main#main-content`, `.canvas-scroll`): the floating paper sheet on the right of Justisia (or full width when Justisia is collapsed), taking the remaining width (`flex-1`, minimum 400px in floating mode). Views with scroll regions of their own (E-mails, Mensagens, WhatsApp) fill it cleanly inside its rounded frame.

### Layouts

Justisia's sheet is **expandable and fluid**, never stuck at a narrow fixed column. `PanelMode` (`src/lib/lume-workspace.ts`) supports four desktop modes:

- `collapsed` (`Justisia` toggle / `Ctrl J`): the workspace sheet fills 100% of the area beside the sidebar. The topbar's `Justisia` button carries the 6px `brand` dot while Justisia works or waits.
- `floating` (default beside modules): Justisia sits on the left beside the workspace at ~400px (draggable via `ResizeHandle` from `360px` up to `55%` of the row width; double-click restores default), while modules and documents open on the right.
- `split` (50/50 review): when Justisia opens or writes a draft/document (`/app/documents/<id>`) or reviews a case side by side, Justisia and the workspace sheet split the available width 50/50 so reading, citation checking and commenting happen comfortably beside the thread.
- `focused` (`Expandir` button in the Justisia sheet header, or opening Justisia over Início): Justisia expands to fill the main floating area with a single centred reading column up to `760px` wide. On other modules, `Restaurar painel` returns to `floating`.

Ctrl J toggles `collapsed` ↔ open; opening focuses the composer, collapsing focuses `#main-content`. Every contextual trigger (`Hoje` quick composer, Omnibar `⌘K` "Perguntar à Justisia", `Pedir à Justisia` in Casos/Comando, file `Resumir`/`Revisar` actions, or `document-bridge.tsx` selection actions) routes into this same single `AgentChat` instance (`conversation-bridge.ts`), opening Justisia automatically if it was collapsed. On a phone the conversation and the canvas still take turns on the whole screen (see Phone).

The conversation on screen has an address: `?conversationId=<id>` on the place's own address, removed while the conversation is hidden; the canvas identity (`canonicalCanvasHref`) ignores it. Choosing another conversation adds a history entry, so "Voltar" and "Avançar" step through conversations; showing or hiding it only rewrites the entry. A link with `?conversationId=` (or the older `/app/agents?conversationId=`) opens that conversation on screen.

### Sidebar

The sidebar (`office-sidebar.tsx`, `aside#office-sidebar` "Barra lateral") is 220px–240px transparent over `--office-sky` (no heavy divider box; subtle spacing separates it from the floating main sheet). Its model lives in `sidebar-items.ts`.

1. **Brand row**: real `LumeLogo` (`h-6`, Lady Justice in `currentColor`) beside `"Justisia"` in medium weight (`500`, `-0.02em`), linking to `Hoje` (`/app/command-center`).
2. **Primary `nav` "Navegação"**: 34px–36px rounded rows (`rounded-[10px]`, 16px stroke icon, 13.5px label, optional quiet count in `tabular-nums`): `Hoje`, `Próximos`, `Calendário`, `Cofre` (`/app/vault`), `Comando`, plus `Mensagens`, `Escritório`, `Playbooks` and `Experimental` (beta / extra modules honoring office flags and locks). Active row takes `selected` fill and `aria-current="page"`.
3. **Contextual shortcuts** (`Favoritos`, `Recentes`, `Casos`, `Áreas`): populated strictly from the office's real records (`conversation-bridge.ts` and office cases). In an empty/new office, populated lists stay hidden and show one quiet line (`"Nenhum caso cadastrado"` / `"Nenhuma conversa ainda."`).
4. **Footer**: the person's button (avatar, name, OAB/plan subtitle) opening the account menu upward (Perfil, Personalizar Justisia `Ctrl ,`, Memória da Justisia, Integrações, Plano e uso, tema Dia/Noite, Enviar feedback, Tutorial, Instalar o app, Administração for platform admins, Sair).

Collapsing the sidebar (`lume:sidebar-collapsed`, toggled from the top utility bar) narrows it to a 54px–60px icon rail over `--office-sky`: real `LumeLogo` at top, primary navigation icon buttons with `Hint` tooltips on the right, and the person's avatar at the foot. `Ctrl K` and `Ctrl J` work in both states.

### Places

The canvas groups its mounted places by module (`module-tabs.ts`), so each module keeps its three latest places mounted and older ones close. Nothing draws these groups any more; old `lume:pinned-modules` keys in storage are ignored.

- Each module keeps its three latest places mounted. Returning to one of them through a link, the browser's back button or search is instant and keeps its state. Older places close.
- Places outside the modules (Perfil, Plano, Integrações, Tutorial, Personalizar Justisia, Administração) share one extra group.
- Opening a place that is not mounted shows its shape. While the destination is checked and an open document saves, the view being left stays usable under "Abrindo…"; once it opens, after 150ms the canvas trades that view for quiet blocks (`canvas-loading.tsx`), a board of cards for a module or lines of text for a document, announced as "Abrindo…". The view keeps the scroll it had. A destination that is the view on screen with other filters or another page (the same `canvasViewKey`) skips the skeleton: the view stays, and only its `data-pending-region` (the section under Administração's tabs) dims under a spinner after 150ms until the new content replaces it. Only the destination's own access check holds the navigation; the open tabs and selected sources are checked again in the background, and a denial still closes its tab.
- Moving to a place whose canvas is mounted happens in the client. The canvas shows at once, with no skeleton, and the address and the window title follow. It then refreshes in place from the server, keeping its state, and access to the place is checked again: a revoked place closes with "Não foi possível abrir este recurso.". The panel and its conversation never reload. Reloading the place on screen and the places Justisia opens still go through the server first.
- The open places persist per person and office in `localStorage` (`lume:canvas:v1:<user>:<office>`) and are validated on read.
- A view names its place and sets the canvas subject with `<CanvasMeta title subject />`. The composer's context chip shows the subject.
- A plain click opens a place through `useShell().open(href, title)` (or `CanvasLink`). A modified click keeps the browser's own behavior.
- An open document saves before the canvas leaves it. If the save fails, the canvas stays.

### Search and keyboard

Ctrl K opens "Procurar" (`shell/search-dialog.tsx`, rules in `shell/search-results.ts`), after Claude's search: a dialog 760px wide, 12vh from the top, and a full-screen sheet on a phone. A header with the title and an X, the field ("Procurar casos, documentos, conversas e pessoas"), then the tabs Todos, Casos, Documentos, Conversas and Pessoas (clients and associates); Processos (after Casos) and Tarefas join them only while a process or a task matches. A process row shows its CNJ number in mono (12.5px) and then its case's name in `muted-foreground` ("0001130-82.2026.8.17.0001 · Silva"). Office results come from `/api/search`; conversations are the person's own, matched by title and newest first, and open as the sidebar's Recentes do. Todos puts the closest names first, then cases, documents, conversations (the newest five), people, tasks and pages (modules). With nothing typed, Todos shows "Recentes" (five conversations) and "Ações" (Novo pedido, Novo caso), Conversas lists them all and Casos the office's cases. A row is a 16px kind icon, the name and the kind in `muted-foreground` at the right ("Caso", "Arquivo", "Conversa"); the active one takes `accent`. The field is a combobox over a listbox (`aria-activedescendant`), the tabs a tablist. A footer shows the keys in `kbd` (hidden on a phone) and "Perguntar à Justisia", which starts a conversation with the typed words, as Início does.

| Keys | Action |
| --- | --- |
| Ctrl K or ⌘ K | Open or close search |
| ↑ ↓, Enter | In search: move through the rows, open the active one |
| ← → | In search: switch tabs |
| Tab | In search, with words typed: ask Justisia |
| Ctrl J or ⌘ J | Fold or open the conversation |
| Ctrl , or ⌘ , | Open Personalizar Justisia |
| Ctrl S or ⌘ S | Save the open document |
| Esc | Close a dialog, a menu or the panel's history |

### Phone

Below `md` the phone follows Claude's app (decision of 29/10/2026, replacing the bottom bar of 26/10/2026): a bar on top, one surface under it, and the sidebar in a sheet. The panel's phone surface is `chat` (the conversation) or `canvas` (a page, a module, a document); the controller keeps it beside the computer's mode. An address that names a conversation opens on it; any other address, Início included, opens its page.

- **Top bar** (`PhoneBar`, `shell/phone-bar.tsx`, "Barra da Justisia"): 56px on `background` under a hairline, below the top safe area. On the left the menu (`List`, "Abrir o menu"), which carries the 6px `brand` dot while Justisia works or waits and the canvas shows. In the centre the title of the conversation ("Nova conversa" before it has one) or of the place on screen, 15px medium, truncated. On the right "Novo pedido" (`NotePencil`) and Notificações (`Bell`, the unread dot and the count in its name). All are 44px with 18px glyphs. A place the conversation opened beside it trades the menu for "Voltar à conversa" (`ArrowLeft`). While a document fills the screen the bar steps aside: the document's header has its own way back.
- **Menu**: a sheet from the left, `min(320px, 86vw)` on `canvas`, clearing both safe areas. It is the sidebar itself (`OfficeSidebar variant="sheet"`): the logo and "Justisia" (Início), Novo pedido, Procurar, Cofre, Agenda, Mensagens, Escritório, Experimental (it unfolds its modules under the row, with "Em teste. Podem mudar ou sair."), Recentes and "Ver todas", and the person's menu at the foot (Perfil, Personalizar Justisia, Memória da Justisia, Integrações, Plano e uso, the theme, Enviar feedback, Tutorial, Instalar o app, Administração for the platform's team, Sair). The rail's own buttons (the conversation, hiding the sidebar, back and forward, the bell) stay out. Rows are 44px with 15px text. Picking anything closes the sheet; the menu button takes the focus back unless a dialog opened from it.
- **Conversation** (`chat`): the panel fills the screen under the bar on `background`, with no float, border or corners and no header of its own; the composer is pinned at the foot, clearing the bottom safe area. The viewport resizes with the keyboard (see Mobile), so the composer stays above it. Novo pedido opens Início with a fresh composer; the history ("Ver todas") shows in the panel with its "Conversas" heading and close.
- **Canvas** (`canvas`): the page fills the screen under the bar and clears the bottom safe area itself. A module or a place opened from the menu, search or a link takes the screen; a place Justisia opens while it works waits behind the conversation.
- **Document**: one opened from the conversation fills the screen with "Voltar à conversa" in its header; one opened from the Cofre or a case goes back there.
- Keyboard shortcuts are for computers; on a phone every action has its button.

## Justisia panel

`LumeWorkspace` mounts the persistent `AgentChat` (`src/components/agent-chat.tsx`) inside `OfficeShell`. Until the person accepts the AI data notice, the panel shows `AiDataNotice`. A link with `?conversationId=` (and optionally `&caseId=`) opens that conversation on screen (see Layouts).

### Header

On a computer the panel has no header: the sidebar lists and starts conversations. A quiet 48px line above the thread shows the conversation's title in 13.5px `muted-foreground`, plain text with no menu, and two 30px round buttons at its right end: "Arquivos desta conversa" (`Files`, with the count in mono when there is something) and "Recolher a conversa" (`SidebarSimple`, mirrored). Novo pedido is in the sidebar, and a conversation is renamed or deleted from its row in Recentes or in the history, always confirmed in an alert ("Excluir conversa", destructive).

"Arquivos desta conversa" (`lume-panel/conversation-files.tsx`) is a 340px popover under its button, the menus' `popover` with a hairline and `--shadow-float`, scrolling past `min(70dvh, 520px)`. Its sections, split by hairlines under 11.5px `subtle-foreground` headings, are 40px rows of a 16px icon, the name and a 12px `subtle-foreground` note: "Criados pela Justisia" (documents with `FileText`, pages with `Browser`, and their version; a row opens the document beside the conversation), "Anexos" (the files the person sent, with their size; a row opens the file) and "Referências" (what the messages cited with @, once each, with its kind; a row with an address opens it beside the conversation). A document or a file has a "⋯" with "Salvar no Cofre", which opens the Cofre form in a dialog; pages have none. It refreshes when a turn ends. Nothing yet reads "Nada criado, enviado ou citado nesta conversa ainda.". On a phone the top bar takes its place: the title in the centre, "Novo pedido" on the right, and the conversations in the menu's Recentes.

### Empty conversation

The empty state sits at the foot of the thread, above the composer, on the panel's plain `background`:

- the logo alone in ink, 28px tall (`h-7`), with no circle behind it, as on the landing
- a greeting by hour and first name, 22px ("Boa tarde, Ana.")
- one sentence about the day from the records (`lib/day-sentence.ts`): new court publications when Processos is open to the office, the nearest deadline with its case, the next meeting; 14.5px in `muted-foreground`, then "Por onde começamos?" ("Chegou uma publicação nova do caso Silva e há uma reunião às 15:00. Por onde começamos?")
- up to four suggestions as 36px rows with a 16px icon in `muted-foreground` and 13.5px text, chosen by the canvas subject: a case ("Resuma este caso"), a document ("Revise este documento"), Agenda, Honorários, Pesquisa or the office

`sessionStorage` (`lume:day`) keeps the day sentence until midnight, so a new conversation paints it at once.

### Thread

The thread scrolls inside the panel with 20px sides and 16px between messages. The person's message is a `muted` bubble on the right, at most 86% wide, with 20px corners, 15px at 1.55. Justisia's answer has no bubble. Above the answer, the turn's steps show as a plan card when there are two or more, and otherwise as tool lines. A tool line is 13px `muted-foreground`: the module icon, the action, the detail in `subtle-foreground` and "Abrir".

While the turn runs and no plan card shows it, the answer ends in one working line (`SmartWorking`): a spinner and what Justisia is doing ("Pensando…", "Consultando o Cofre…", "Escrevendo…", "Conferindo as citações…", "Aguardando sua confirmação…"). The server sends the phase from the stream (`src/lib/chat-status.ts`). The reasoning text is never shown. Under the answer, "Copiar resposta" and "Gerar novamente" (28px) appear on hover or focus. More than 240px from the end, a 36px round button, "Voltar ao mais recente", floats above the composer.

When the turn ends, each document it wrote is a sheet on `canvas` (18px corners): a small white page, the name in medium, "Só você vê" and "Abrir". It does not show while the plan waits on the person, because the plan's rows open the same document.

### Plan card

`PlanCard` (`plan-card.tsx`) sits on `canvas` with 18px corners and no hairlines. Its header reads "Plano da Justisia" in Lora 17 at the left and what needs the person at the right, in color ("1 precisa de você" in `warning-ink`, "1 com falha" in `destructive`). Under it, a `SegmentedBar` with one unit per step in the step's order (done `success`, needs `warning`, running `brand`, failed `destructive`, the others neutral); its accessible name is "2 de 4 etapas concluídas, 1 precisa de você". Each step is a row at least 36px tall:

- a 16px state icon, with the state as screen-reader text: done (`CheckCircleIcon`, `success`), running (`CircleNotchIcon`, `brand-ink`), needs the person (`WarningCircleIcon`, `warning`), failed (`destructive`), cancelled (`subtle-foreground`)
- the step's title at 14px: `muted-foreground` when done or waiting, medium when it needs the person. Only a running or failed step adds a detail line
- "Abrir" or "Baixar" for what the step created. A step waiting on a confirmation shows "Confirmar" in `warning-ink`, which scrolls to the confirmation card and focuses it

`plan.ts` reads the plan from what the turn did: finished tool calls (repeats of one tool make one step), approvals and the running step. When the work takes three or more steps Justisia first declares them (`k5_ui_plan`, kept as the message's `plan` part): they wait as pending, an empty `Circle` in `border-strong` with the title in `muted-foreground`, and each tool call marks the first open step of its module. A declared step nothing reached reads as cancelled once the turn ends, unless a confirmation holds the turn open: then it still waits, and the card stays whole with its bar. It updates in place.

### Approval card

The composer's "Modo de permissão" decides when Justisia asks. In Automático (the default), it performs internal routine work directly and asks for Confirmar before critical effects. Manual also asks about routine changes; reads still run. WebMCP keeps its own confirmations. `ApprovalCard` (`approval-card.tsx`) is the only shape that question takes. It is never a modal and never a chip.

- A `rounded-lg` `card` with 16px padding, outlined in `brand` while it waits and in `border` after.
- A 13px context line in `muted-foreground` with the module icon, naming who it goes to in `foreground` ("Mensagem para Felipe Antunes da Silva"), then the content itself at 14px.
- Google actions show their review (`GoogleApprovalReview`) before Confirmar unlocks.
- "A Justisia só faz isso com a sua confirmação.", then Cancelar (outline) and Confirmar (primary). On a phone they split the row at 44px.
- After the decision one status line replaces the buttons: "Confirmado", "Cancelado" or "Não concluído", the result and "Abrir".

Confirmar runs on the server exactly the action Justisia proposed. The button names the action: "Confirmar envio" for what reaches someone outside the office, "Confirmar exclusão", otherwise "Confirmar". The card is white with a 1.5px `brand` outline while it waits, and on `canvas` with no outline once decided; its title is the first line of what Justisia asks, in medium. While an approval waits, the plan says "precisa de você" in `warning-ink`, and the collapsed button, the case's tab and the case strip carry the brand dot and their words.

### History

The sidebar's "Ver todas" (in the phone's menu too) swaps the thread for the history, opaque on `background` and hiding the thread while it shows, with a 22px Lora heading "Conversas" and a close button (centred on a computer): "Conversas", then 44px rows with the title and a mono relative time. The open conversation takes `selected`, and a pencil ("Renomear …", the same in-place rename as Recentes) and a bin ("Excluir …", confirmed) appear on hover or focus, always on a phone. An empty history reads "Seu histórico aparecerá aqui.". Behind a hairline at the foot: "Artefatos desta conversa" (outline) and "Personalizar a Justisia" (ghost). Esc closes the history.

### Composer

`Composer` (`composer.tsx`) is a `rounded-xl` `card` outlined in `border-strong`, under `--shadow-float`. The outline turns `ring` while it has focus. The text is 14.5px, starts at two rows and grows to ten ("Peça algo à Justisia"). One row of controls sits under it:

- attach (`Plus`, 30px), a menu with "Tirar foto", "Documento ou planilha" and "Escolher imagem"
- the context, the canvas subject: the subject's 14px icon and its name in 12.5px `muted-foreground`, with no container, at most 250px; on a phone only the icon ("Silva vs. Construtora Horizonte")
- the permission mode, "Modo de permissão": a 30px quiet pill with the mode's icon, its name ("Manual" or "Automático", icon only on a small phone) and a chevron. It opens a menu of the two modes, each with one sentence. The choice is kept per browser and rides with every message
- the microphone, "Gravar áudio"
- send, a 32px ink circle that becomes a stop square ("Parar resposta") while a turn runs. With words typed while a turn runs, the stop shrinks to a quiet button beside a send ("Enviar instrução agora"): the words enter the thread at once and Justisia reads them at its next step, under one `brand-ink` line ("A Justisia vai ler sua instrução no próximo passo.", then "A Justisia já leu sua instrução."). Steering a turn ends without reading goes out as the next message on its own

While recording, a trash button ("Descartar gravação") replaces the microphone, and a meter of `brand` bars with a timer replaces the chip. Send becomes "Parar gravação e enviar". The audio is transcribed ("Transcrevendo áudio…"), joined to anything typed and sent as the person's own words. A control the configured model cannot support stays visible and disabled, with a tooltip: "A Justisia não lê imagens nesta configuração.". The model is never shown.

### Attachments and artifacts

Attachments belong to the message, apart from the Cofre. A message takes up to six files: documents up to 25 MB, images up to 10 MB. Files that cannot attach are named in one error line. A document brings up to 300 thousand characters of text, and a Word file also brings its pictures in reading order. Removable previews sit above the composer before sending and stay in the message after. The camera starts only after "Tirar foto", allows a retake and stops when its dialog closes.

"Artefatos desta conversa" opens a right sheet with "Documentos da Justisia" and "Anexos enviados". "Salvar no Cofre" opens a form behind a 2px `brand` rule: Formato (PDF or DOCX), Destino (Biblioteca or a case) and Pasta. An error stays in the form with "Tentar de novo". "Do Cofre nesta conversa" selects stored material as context. Uploading in the chat never adds context or a Cofre copy by itself.

### The canvas follows Justisia

Every message carries what the canvas shows: the subject and the open tabs (`canvas` in `src/lib/chat-contract.ts`). The model reads their names as data, never as instructions. While Justisia works, the server streams `data-canvas` commands (`src/lib/canvas-protocol.ts`). They move the canvas as it happens and are never stored, so a reload does not replay them.

- `open` brings a place up in its tab: what the person asked to see, through `k5_ui_open_resource` (a case, a page, a Cofre file at its folder, a client, an activity or a module by name), and whatever Justisia just created or changed. A page already on screen reloads instead.
- `touch` marks the tab of a place Justisia only read, until the turn ends. Each Cofre file a reading tool returned gets its own `touch` (`readTouches`), and its card lights up in the case with a `brand` border and "Lido pela Justisia" until the person leaves the case or asks again (`lume/lume-reads.ts`).
- Downloads, outside links and Justisia's own route never move the canvas.

A document Justisia writes therefore opens by itself in a canvas tab (`/app/documents/<id>`). `document-bridge.tsx` connects the document to the panel: "Pedir à Justisia" on a selection sends the request into the panel's conversation, quoting the excerpt. While a document is the canvas subject, the turn knows which one, so "o documento" needs no name. A case on screen scopes the turn when the conversation has no case of its own, and the chip shows it.

### Answers, citations and case law

- Answers are Markdown (`src/components/markdown.tsx`), rendered from tokens into React elements, never into HTML. Headings, lists, tables and code inside an answer are content, so the ban on lists in UI chrome does not apply.
- A table takes the answer's width inside a `rounded-lg` hairline, its header 12.5px medium `muted-foreground` over a hairline with no fill, and its cells wrap (at least 112px, at most 448px wide); only a table with many columns scrolls sideways, on the thin scrollbar. "Copiar tabela" sits above it.
- Links in an answer become anchors only for `https:`, `mailto:` and the app's own pages; `//host` and `/api/` stay plain text, so the model never hands out a download address. Files come from a Justisia document (see Artifact review).
- Citations are reviewed, not blocked (`src/lib/citations/`). Under an answer, "Citações" in Lora 17 (`citation-summary.tsx`, shared with the document) shows a `SegmentedBar` of every citation and the same counts in colored words: "3 conferem" green, "1 em parte" and "1 sem fonte" amber, "1 contradiz" red, "1 a conferir" neutral. Then come those that need the lawyer, worst first: the citation in medium weight as a link to the article or source, and its status in color ("Fonte não encontrada", "A fonte sustenta só em parte", "A fonte diz o contrário", "Ainda não conferida"). Six show, and "Ver todas (N)" opens the rest. In a document, the ones the check finds wanting become comments (see Artifact review); a citation nobody checked yet is not one.
- Case law from the web is a list built from the `k5_research_web_jurisprudence` result: the title as an external link, court · number · date · site, the relevance in `brand-ink`, a three-line summary and a note to check the full text before citing. Only links the search returned appear.
- "Fontes da pesquisa (N)" is a disclosure with the web sources.

## Canvas page anatomy

Views compose the primitives in `src/components/canvas/canvas-page.tsx`.

**`CanvasPage`** is one centered column: `default` for modules, `wide` for grids, boards, tables and Administração. The foot is 40px on a phone.

| Width | Max | Computer padding | Phone padding | Gap |
| --- | --- | --- | --- | --- |
| `default` | 880px | 48px sides, 40px top, 64px bottom | 16px sides, 18px top, 40px bottom | 40px, 16px on a phone |
| `wide` | 1120px | 40px sides, 28px top, 64px bottom | same | same |

**`CanvasHeader`** takes `eyebrow`, `title` and `actions`. The eyebrow is 13px `muted-foreground` and adds context: a date, counts, an address. The title is the view's only `h1`. Actions sit on the right and wrap under the title on a narrow screen. One primary action per view, usually an outline button with its `Plus`.

**A module's head** follows the Cofre's (decision of 30/10/2026; `drive/drive-screen.tsx`, the experimental modules): a `wide` page (`md:gap-5 md:pt-9`), the `viewTitle` h1 alone, with no eyebrow and no BETA mark (the BETA mark lives in the sidebar's Experimental menu only), then a discreet "⋯" (a ghost icon button, "Mais ações de …") for the page's secondary actions and one ink "Novo" (`Plus`; a round "+" on a phone) whose menu lists what can be created. Under it, one row of section tabs on a hairline, the search ("Procurar aqui") and, where cards fit, the list or cards toggle at its right end; on a phone the search sits above the tabs. Other filters follow in one quiet line (`FilterMenu quiet`), with a total, when the view has one, as a muted line at its right and the values in mono. No KPI tiles on a list, no footnotes, no bordered card inside a bordered card; a note stays only when the person needs it to act safely (who sees a value, a legal caution).

**`CanvasSection`** is a titled block: an `h2` at 17px, 400, -0.01em, an optional `action` and 12px to its content. `CanvasSectionLink` is that action: a 28px quiet text link such as "Ver todos".

**`CanvasRow`** is one row of a list. Rows have no dividers. They bleed 12px into the margin (8px on a phone), so their text aligns with the page.

| Part | Look |
| --- | --- |
| `icon` | 16px, `muted-foreground`, decorative |
| `control` | An interactive lead, such as the checkbox that completes a task |
| `title` | 14.5px medium, truncated |
| `detail` | One line under the title, 13px `muted-foreground` |
| `urgent` | A 6px `brand` dot before `meta`: the item needs the person soon |
| `meta` | 13px `tabular-nums` at the end: a time, a date, a value |
| `status` | Under `meta` in stacked rows, 12px: a status in words |

A row with only a title is 44px (52px on a phone), and a row with a detail or `stacked` is 56px. A row with `href` is a link and with `onClick` a button. With a `control`, the title becomes the link stretched over the row, and the focus outline draws on the row. Pass `label` when the visible text is not the action's name ("Assistir: …"). Hover is an `accent` fill with `rounded-md` corners.

**`CanvasCard`** is a raised tile in a grid: `rounded-lg` corners, a `border` hairline that turns `border-strong` on hover, on `card`. It renders a link, a button or a `div`. As a button its children must be inline.

**`CanvasTrail`** (`canvas-controls.tsx`) is the 44px bar over a page opened from a module: a reader, a conversation, a video. It sticks to the top under a hairline. The way back (icon and label) is in `muted-foreground`, then "/" and the current page in medium weight with `aria-current`. The page's quiet actions (`trailAction`, 30px, 44px on a phone) sit at the end.

## Controls

The controls in `src/components/canvas/canvas-controls.tsx` and `src/components/ui/` follow the landing's pills and lists.

**Chip is a choice or filter control, drawn as the landing's module pills.** `Chip` is a 36px pill (44px on a phone) with 14px text. Off, it is `bg-secondary` in `foreground`, with a `selected` hover. On, it is ink: `bg-primary text-primary-foreground`, and sets `aria-pressed`. The same pill is the one look for every segmented toggle (grid or list, Escritório or Google pessoal, Abertas or Arquivadas), through `ChoiceGroup` (`canvas-controls.tsx`): a labelled group of chips 4px apart, where an option with an icon is a round 36px pill named by its label and its hint. Never an outline `Button` with `aria-pressed`, a white tab on a sunken track, or a square grid. With `menu`, it opens a dropdown of options (`FilterMenu`), shows a 12px chevron and leaves `aria-pressed` to the options. A bar of chips scrolls sideways on a phone. Under a module's tabs, `FilterMenu quiet` draws the same choice as Início's "Caso ou pasta": 30px (44px on a phone), 12.5px `muted-foreground` with its 14px icon and chevron and no fill, taking `selected` and `foreground` once something is chosen.

**A status is colored text** with `StatusText` (see Color and shape), never a capsule or a tinted container. That holds for the status columns of Administração's tables, their detail facts and the current session in Perfil. Everywhere else a status is plain text, such as `CanvasRow` `status`.

**`Field`** puts a 12px `muted-foreground` label 6px above its control. `htmlFor` takes an id from `useId`.

**`DataTable`** is `role="table"` with a required `label`. Columns are grid tracks: a fixed width, or `minmax(0, 1fr)` for the flexible column. The header is 12px medium `muted-foreground` over a hairline. Rows are 46px (58px with `tall`), with `rounded-md` corners, an `accent` hover and no dividers.

- Cells are 13.5px. `mono` sets 12.5px mono, `strong` 14px medium, and `sub` adds a 12px second line.
- `rowHref` stretches the flexible column's link over the row. Cells with `interactive` sit above it.
- `highlight` fills rows Justisia prepared or changed with `brand-soft`.
- On a phone each row stacks: the flexible column on top, the others on one quiet line. The header becomes screen-reader only, and columns with `phone: false` hide.
- `empty` is one sentence.

**A list of facts** is a `dl` (or `ul`) whose rows are split by `line` hairlines, with one above the first: questions and answers, what a plan includes (a 16px `Check` in `muted-foreground` before each), prices ("R$ 49,00" in `tabular-nums` and "por mês" in 13px `muted-foreground` after it). Rows are 12px to 24px tall in padding, with the term on the left and the value on the right or under it. This is the only list with lines between rows; a list the person acts on (`CanvasRow`, `DataTable`) never has them.

**A block** groups a section on the landing's pattern: a `rounded-4xl` `bg-muted` block with 24px to 48px padding holding, beside its text, a `rounded-xl` `bg-card` panel with no border and no shadow. A bordered card never sits inside another bordered card.

**`Button`** (`src/components/ui/button.tsx`) is the landing's pill. `default` is the ink pill: `bg-primary` in medium weight, 14px, and `hover:bg-primary/85`, 36px on a computer and 44px on a phone (`h-9 max-md:h-11`), so views never add their own phone heights. It is also the size of a view's actions. Other sizes: `sm` 28px, `lg` 44px at every width (the landing's "Criar conta", the access card and the forms of the public surfaces), `icon` 32px, `icon-sm` 28px and `icon-lg` 36px, all of them 44px on a phone; `xs` and `icon-xs` (24px) are for dense spots that are not touch targets of their own. `outline` is drawn in `input`, and `outline`, `ghost` and `secondary` take an `accent` fill on hover. A quiet link is text in `muted-foreground` that turns `foreground` on hover, with no fill. `destructive` is outlined in red with a faint red hover. Color is all that changes: no press nudge, no fade of the whole button. A leading action may put its arrow at the far end with `justify-between`.

**Inputs** are pills outlined in `input`, their text 16px in: 36px on a computer and 44px on a phone, like selects. Text areas take 18px corners. A field's error is a 12px `destructive` line under it. A form-level error is an inline `WarningCircleIcon` and red text, never a filled box. A form that needs a choice checks it itself (`noValidate`) and says what is missing under the field.

**Selects** look the same everywhere. A native `select`, `SelectTrigger` and `PickerTrigger` (`src/components/ui/picker-trigger.tsx`) are pills outlined in `input`, start their text 16px in and draw the chevron in `muted-foreground` 14px from the right. For native selects this is one unlayered rule in `globals.css`, so a component's `px-*` cannot move the text or the arrow. A select inside a sentence opts out with `data-inline`. A choice that needs searching uses one picker, never a search field beside a select.

**Hints** explain a concept or what a control does, in one pt-BR sentence that does not repeat the label. `Hint` (`src/components/ui/tooltip.tsx`, Radix Tooltip) wraps one control and shows the sentence after 400ms of hover or at once on keyboard focus; Escape or a press closes it, and the control is described by it while it is open. A touch never opens it, so it cannot block a tap. A hint never holds what the person needs to act: anything essential stays in the visible text or the accessible name. Icon-only buttons take their name as the hint; section tabs say what the view holds. A concept with no control of its own (a section title, a setting's label) gets `InfoHint` (`ui/info-hint.tsx`): a 24px "i" button that shows the same words as a tooltip on hover and focus and as a popover on click or tap, which is how a phone reads it. Never use a native `title` on a control that has a hint, and never put a hint on text that is not focusable.

**Section tabs** share `sectionTab` and `sectionTabRow` (`src/components/section-tabs.ts`): 40px, 13.5px (14px on a phone), the active tab in medium weight over a 2px ink rule, the others in `muted-foreground`, all on one hairline. On a phone the row scrolls sideways. A case's tabs look the same. The versions of a calculation or a proposal use them too (`VersionTabs`, `src/components/version-tabs.tsx`).

## Dialogs and overlays

`DialogContent` (`src/components/ui/dialog.tsx`) is the one dialog:

- 540px wide from `sm`. On a computer it hangs 96px from the top with a maximum height of `100dvh - 8rem`. On a phone it is centered with 16px margins.
- `rounded-xl` corners, a `border` hairline, `popover` and `--shadow-float`. Padding is 24px at the sides, 22px on top and 20px below, with 18px between its parts.
- The close button, "Fechar", is a 30px ghost 18px from the top right (44px on a phone). `DialogTitle` is 20px at 400, -0.015em, and `DialogDescription` 13px `muted-foreground`. `SheetTitle` and every other overlay title follow it; none is medium or bold.
- `DialogFooter` sits under a hairline with its actions on the right. On a phone the actions stack, primary first.

Form dialogs keep their fields in a scrolling area between the title and the footer, so Cancelar and Salvar stay in view on a phone. `AlertDialog` asks before a destructive step ("Sair sem salvar?").

Overlays dim and never blur. `backdrop-filter` breaks stacking in some Safari versions, and a flat `bg-overlay/25` (`/50` in dark) is cheaper on a phone.

- Bottom sheets float 8px from the sides and above the safe area, with `rounded-xl` corners and a hairline. The geometry is unlayered CSS in `globals.css` (`[data-slot="sheet-content"][data-side="bottom"]`).
- Notificações and the feedback panel are dialogs. On a computer Notificações hangs under the bell, 56px from the top and 12px from the left, and the feedback panel is centered. On a phone they sit at the bottom.
- Menus and popovers are `popover` with `rounded-xl` corners, a hairline and `--shadow-float`. Items have `rounded-md` corners and an `accent` hover. They fade in and out like dialogs; none slides or zooms.

## Views

**Início** (`/app/command-center`, `src/components/inicio/`) is the Claude-style home: one stack centred vertically in the canvas, 720px wide (the Cofre grid up to 1120px).

- The `h1` is the logo (48px, text color) beside "Bom dia", "Boa tarde" or "Boa noite" and the first name, by the browser's hour, in Lora 46px with tight tracking (30px on a phone). Until the hour is known the line holds its place unseen, so the server and the browser never disagree.
- The composer (`inicio-composer.tsx`, "O que vamos fazer hoje?") is the panel's composer before a conversation exists, `rounded-2xl`: the same @ mentions, $ flows and the / actions that need no conversation, the same attach menu (photo, document, image, paste) and the same microphone, under the model's modalities; Enter sends, Shift + Enter breaks the line. Files picked here stage as chips and upload into the conversation Sending creates, before its first message; a recording transcribes with no conversation yet and sends as the request. Sending opens the panel at once with the request already in it: the person's bubble, "Pensando…" and a still composer (`StartingThread`) while the conversation bridge (`start`) creates the conversation; the new conversation then sends the text, its mentions and its files as its first message, with Início's scope, before its first paint and without reconnecting, so the empty conversation never shows in between. A failure folds the panel back to Início with the text and the reason. Before the AI data notice is accepted, sending opens the panel and keeps the text. Search's "Perguntar à Justisia" does the same.
- Writing clears the page: while the composer has focus or holds text, only the greeting, the composer and its row stay, centred, so the @, $ and / menus open over the greeting with room. "Precisa de você", the recent files and "Primeiros passos" come back as they were when the composer is left empty. The greeting and the composer glide between the two places (0.5s, `expo.out`) and the sections fade back in under them (see Motion).
- One quiet row under it: "Caso ou pasta" (`FolderSimple`, the case the request works on, kept as the panel's selected source) on the left, the permission mode on the right.
- "Precisa de você" (`needs-you.ts`): a 20px Lora heading, then up to three flat tiles on `canvas` (18px corners, at least 96px tall, `selected` on hover), two columns on a phone with an odd last one across, three from `sm`. Each has a 16px icon and a 13px label in the color of its state (red "Prazo vencido", amber "Prazo hoje" or "Prazo amanhã", blue "Confirmar envio" or "Confirmar ação", muted "3 publicações hoje"), a title and one muted line, process numbers in mono. One of each kind leads: the nearest deadline (personal and shared-case tasks due by tomorrow), the newest confirmation Justisia waits for (`/api/approvals`, the person's own; it opens its conversation in the panel) and today's publications (only when Processos is open). Loading shows three still blocks; nothing pending reads "Nada precisa de você agora.".
- "Esta semana" (`inicio/week.ts`): Monday to Sunday in seven columns, today on `selected` and named "Hoje" in `brand-ink`, with one dot per open deadline: red for what is late (shown on today), amber for today and tomorrow, neutral for later. Each day and "Abrir a Agenda" open Agenda.
- "Primeiros passos" closes the page until it is done or dismissed: a `SegmentedBar` of its steps, "2 de 4 concluídos" in `success-ink`, then the steps. A done step keeps only its title, muted. The day's lists and Agenda's month card live in Agenda.

**Cofre** (`/app/drive`, `src/components/drive/`) is the lawyer's own space, a `wide` page. The old Cofre list (`/app/vault`) and Biblioteca (`/app/vault/library`) open it; cases and files keep their `/app/vault/...` addresses.

- The header is "Cofre" in Lora (`viewTitle`) and a black "Novo" (on a phone a round "+"), whose menu holds Nova pasta, Novo caso (`CaseFormDialog`, then the new case opens), Enviar arquivos (the upload picker: files go to the Library, then into the open folder) and Importar do Google Drive (`DrivePanel` under the tabs; `?import=drive` opens it).
- One row: the tabs Início, Casos, Compartilhados comigo and Recentes (`sectionTab`, links to `?tab=`; they scroll sideways on a phone), and on its right "Procurar aqui" (narrows the open list by name, ignoring case and accents; Esc clears it) and the cards or list toggle (`ViewToggle`, remembered as `drive`, cards by default). On a phone the search and toggle sit above the tabs. Inside a Cofre folder (`?folderId=`) the trail "Cofre › pasta › subpasta" follows the row.
- Cards: "Casos" first, then "Pastas" and "Arquivos", each under a 20px Lora heading. Casos and Pastas are flat tiles on `canvas`, a `FolderUser` or `FolderSimple` beside the name. In the first tab cases come by nearest deadline; in Casos by name. A case whose nearest deadline is late or a day away says so in color ("Prazo venceu ontem" in `destructive`, "Prazo amanhã" in `warning-ink`), otherwise "2 prazos e 3 tarefas", "Nada pendente" or "Compartilhado por <escritório>". A folder reads "2 pastas e 3 itens" or "Vazia". Arquivos are `DriveCard`s with one line: "Só você vê", "Liberado no caso" in `success-ink`", "Nota do caso", or when it changed. List: `DriveRow`s with the same line, the type standing in for a time, and the date at the end.
- Items come in pages: under the last one, an outline "Carregar mais" ("Carregando…" while it reads; on failure "Não foi possível carregar mais arquivos." and "Tentar novamente"). The new items join the list and the focus moves to the first one. Folders come with the first page. Procurar aqui narrows what is loaded ("Nada com esse nome entre os arquivos carregados." while more remain). In Recentes and Compartilhados comigo, where items from different places mix, each line names the place: "Caso Silva" (or "Caso" when the person does not see it), "Cofre", or "Recebido em Mensagens" for a file sent from someone else's Library, then the time on a card ("Caso Silva, há 2 h").
- Cofre holds the Cofre folders, its Library files and the person's Justisia documents, with the cases as folders at the root. Casos lists the office's cases; Compartilhados comigo the cases other offices shared and the files sent in Mensagens; Recentes the newest files, documents and case pages.
- The "•••" of an item: Abrir and, for a Library file in Cofre or the person's Justisia document, "Mover para…" (a dialog with the Cofre's folders one level at a time, the trail back to Cofre and "Mover para cá"; moving never changes who can see it). A Cofre folder's: Abrir, Renomear and Excluir pasta (after a confirmation; only an empty folder goes, otherwise the API's "Esvazie a pasta antes de removê-la." shows). Cases have no menu here.
- Loading draws still muted blocks in the tiles' and cards' shapes. Empty tabs say one quiet line ("Crie uma pasta ou envie um arquivo para começar.", "Esta pasta está vazia.", "Nenhum caso ainda. Crie o primeiro em Novo.", "Nada foi compartilhado com você ainda.", "Nenhum arquivo recente."). A failed read shows its message with "Tentar novamente" (and "Voltar ao Cofre" inside a folder).

A case (`/app/vault/cases/<id>`, `vault-case-view.tsx`) is a folder of the lawyer's Cofre, drawn like a Claude project: the work on the left, a quiet aside on the right.

- The header is the trail "Cofre › caso › pasta" ("Cofre" opens `/app/drive`), the name in Lora at 36px (28px on a phone) with a discreet "⋯" beside it, and one muted line: the client and, when Processos is open to the owner, the linked process number in mono with its court. Nothing else is shown or inferred. The "⋯" holds Compartilhar, Editar caso, Processos vinculados, Honorários (when its module is open), Permissão da Justisia, Importar do Google Drive and Excluir caso. There is no "Caso" badge, no "Pedir à Justisia" button and no composer: the panel already reads the open case.
- The tabs are Arquivos, Conversas and Notas (`sectionTab`). Conversas lists the person's own conversations that cited the case (an @mention of the case or of a note, file or task in it, `/api/cases/<id>/conversations`) or produced a Justisia document for it, newest first; the second line reads "N documentos deste caso" or "Citou este caso". On the same row, at the right, round icon buttons: Procurar (a field under the row narrows the open tab's list; Esc closes it), Enviar arquivos and Nova pasta (Arquivos), Nova nota (Notas), and the list or cards toggle (`ui/view-toggle.tsx`, remembered per screen in the browser). On a phone the buttons sit above the tabs, and the tabs scroll sideways.
- Arquivos opens in cards, with the list one toggle away: folders, then the case's files and Justisia's documents for it (private, released to the case or saved in the Cofre) together, newest first. A row is the icon, the name over one muted line ("Só você vê", "Liberado no caso" in `success-ink`, "1,2 MB", "3 arquivos, só eu") and the date at the end, then its "•••": Baixar, Reenviar and Excluir for a file; Salvar no Cofre, Liberar para o caso and Excluir for a private Justisia document. Cards are `DriveCard` (4:5 thumbnail on `muted`, no border, a paper sheet for a document, the type's glyph for a file), as many columns of 132px as fit, with the folders as rows above them.
- Conversas lists the person's conversations that produced a document for the case; one opens in the panel. Empty, it reads "Cite este caso numa conversa para vê-la aqui.".
- Notas are cards by default (`ItemCard` with the note's first lines). "Nova nota" creates "Nota sem título" and opens it with the title selected.
- Processos vinculados and Honorários open from the "⋯" in place of the tab's content, with a close (X) back to it. A case shared from another office hides Processos, Importar do Google Drive and Excluir caso.
- Prazos (`casos/case-deadlines.tsx`) is the view's one panel, on `canvas` above the tabs: the nearest four deadlines on a line in time, evenly spaced, with "Hoje" marked among them unless one falls on it; the words give the date and the color the state (red late, amber today or tomorrow, neutral later). On a phone the line runs down the page. "Ver todos os 6" opens the rest as a list. A deadline opens its dialog, and "+" adds one.
- The aside (`casos/case-aside.tsx`) is 300px on the paper behind a hairline, its sections split by hairlines, each with a small "+": Tarefas (a `SegmentedBar` of all the case's tasks and "3 de 7 concluídas", then the open tasks with no date and the latest five done, a square checkbox that completes or reopens, done ones struck through in `muted-foreground`) and Pessoas (fixed 28px avatars, the name, "Responsável" or "Participa do caso"; "+" opens the share dialog). A task opens its dialog to edit. On a narrow canvas and on a phone the aside follows the tabs' content.
- Old links still land: `section=all`, `files`, `artifacts` and `references` open Arquivos, `pages` Notas, `tasks` lights the aside's tasks (`task=<id>` lights that one), `participants` opens the share dialog, `processes` and `honorarios` their panels (`casos/case-page-model.ts`).

"Enviar arquivos" sends one file per request, in order, and the button's name counts ("Enviando 2 de 5…"). A failure names its file and the rest continue. "Nova pasta" asks who sees the folder: "Todos do caso", "Só eu" or chosen people. Ancestors restrict descendants. The share dialog adds associates, lists Participantes and manages "Portal do cliente". Splitting a scanned PDF into PJe annexes is asked of Justisia in the chat.

**Playbooks** (`/app/playbooks`, a fixed sidebar item after Escritório that comes with the plan) lists Justisia's legal roteiros: the title, "Escolha um roteiro e peça à Justisia para segui-lo." (not on a phone), one tab per area (`?view=<area>`), then the areas in Lora 17 with a grid of cards, three columns from `md` and two on a phone. A card is a 5:3 drawing on `canvas` (18px corners) of the shape of what Justisia delivers (`playbook-thumbnail.tsx`: a traffic light of dots, a line in time, marked lines, a table of dots, a gauge, a checklist), the name in medium, one line that starts with a verb, and "Tem prazo" in `warning-ink` or "Usa o módulo Cálculos" in `brand-ink` when it applies.

A playbook (`/app/playbooks/<id>`) opens with the way back to its area, the title, its summary, "Começar pedido" and how its citations stand: "2 citações conferidas em out/2026" in `success-ink` when all of them were read at the source, or the mark of the module it uses. Three steps on a line follow where the roteiro has them, Justisia's in `brand`. Then the sections of its picture, written in `docs/playbooks/telas.json` and compiled to `screens.json`, which the model never reads: what each result means (the view's one `rounded-4xl` panel, with the points as dots where the roteiro counts them), deadlines as points on a line (it runs down on a phone), points with their criteria in color and their marks beside them (a list with the answer at the right, under the point chosen on a phone), a table of dots with the roteiro's caveats under it (it scrolls inside itself on a phone), and plain lists. "Exemplos de pedido" are bubbles like the person's own, with "Usar". "Citações deste roteiro" shows the bar when some are still to verify, counted from the roteiro's marks. "Começar pedido" and "Usar" open Início with the composer written and focused, `$id` first; they never send.

**Documento** (`/app/documents/<id>`, and a case's page) has no `CanvasPage`. Its 48px header, Claude-like: the segmented "Ver" / "Editar" (Ver is the former Página), the title in 15px medium with the save state in words under it ("Salvo" in `success-ink`, "Alterações não salvas" in `warning-ink`, a conflict or failure in `destructive`, "Salvando…" and "Exportando PDF…" muted), then the split pill "Copiar" (the text as Markdown; "Copiado" for 2s) whose caret ("Mais ações do documento") opens Exportar PDF, Exportar DOCX, "Liberar para o caso" (`PublishDocument`), "Salvar cópia no Cofre" (`SaveForm` in a dialog; the original stays private), Versões, and Excluir (destructive, `DeleteArtifactDialog`). A case's page has no Liberar or Excluir. On a computer "Ampliar documento" / "Restaurar painel" and the close (X) follow: beside the conversation, the close saves, closes the document and returns the conversation to the centre over the last place. Opened as a page from the Cofre or a case, the trail "Cofre › caso" shows under the header, "Mostrar a conversa ao lado" replaces Ampliar, and the close goes back there. A quiet line under the header says who can read it ("Só você vê.") and the template, with "Liberar para o caso" at the right and the toggle of the comments. On a phone the document fills the screen and the header starts with a way back (to the conversation, or to where it opened from); below `sm` Ver/Editar and "Comentários (N)" fill that quiet line, Liberar stays in the caret's menu, and Copiar moves into that menu too. Editar is rich text in the Word template's font, size, alignment and spacing, in a 640px column. Página draws the export as pages. Saving is automatic after a pause. Review happens in comments beside the text (see Artifact review).

After Justisia changes the document, each changed block carries the 2px `brand` rule for 6 seconds, and the first one scrolls into view. The marks never enter the text. When the person has unsaved edits, a line with the rule offers "Ver versão da Justisia" or "Manter a minha". Selecting text shows "Pedir à Justisia", which becomes one input ("O que pedir sobre este trecho?"): a change, a review or an explanation.

**Processos** (`/app/publications`, `src/components/publications/panel.tsx`) is a module page (see A module's head) about the DJEN publications of the OABs the office follows. "Novo" holds "Consultar OAB" (the dialog for a one-off search of up to 31 days) and "Acompanhar OAB" (the same dialog asking only for the inscription). The tabs are one per OAB followed (and the last one-off search, "Consulta …"), then "Acompanhamento"; the page opens on the first OAB. The list groups by day ("Hoje", "Ontem", "23/10") and inside a day by proceeding: the case or the class as a 14px medium title (the brand dot on today's), the mono number and the court under it, then one row per act ("Notificação", "Sentença") that unfolds the text in a 72ch column. Two communications of one proceeding are two acts under one title, never two look-alike entries. Only trouble with the collection shows (running, failed, partial); a finished one says nothing. "Acompanhamento" is a list of facts: each OAB, its state in words, the last and next collection, Pausar and Encerrar. Under the publications one muted line stays: "Publicação no DJEN não substitui a intimação oficial. Confira os prazos no sistema do tribunal.". The DJEN's links into the court's system are not shown, following the caution in `lib/judicial/contracts.ts`: Resolução CNJ 455/2022 treats access to a communication's content as capable of perfecting service.

**Agenda** (`/app/calendar`) opens on Compromissos; its section tabs are Compromissos and Tarefas (`?view=tasks`), and a task opens at `/app/calendar/tasks/<id>`. **Escritório** (`/app/office`) opens on Clientes, under section tabs that add Associados and Atividade; Associados holds "Convites recebidos" and "Seus associados", with a pending invitation among them, and a client opens at `/app/office/clients/<id>`. The old `/app/agenda` addresses redirect to these. Both follow a module's head: the module's name as the title and one ink "Novo" whose menu lists what it creates (Nova reunião and Nova tarefa; Novo cliente and Convidar associado). "Procurar aqui" sits at the right of the tabs, beside the Origem filter or the list or board switch. Under them, one quiet line holds the other filters (Situação, Relacionamento, Área, Caso, Cliente) and Atualizar.

- Rows are stacked with one line of detail. Tasks lead with their checkbox and end with the date in the color of its state; Tarefas groups them under Vencidas, Hoje, Esta semana, Depois and Sem data. Meetings show their hours as the detail. Clientes starts with a `SegmentedBar` of the portfolio (ativos, potenciais, arquivados), and a client is initials, the name, the relationship in color (`success-ink` active, `warning-ink` potential) and "N casos".
- Compromissos opens with the day (`inicio/day-overview.tsx`, office agenda only): one line of counts in color ("1 prazo vencido", "2 prazos hoje", "1 reunião hoje"), then "Hoje": what is due, late first, a task's checkbox completes it, and today's meetings in time, the past ones faded and a `brand` line at the present. Only the hours that hold a meeting show. Then "Próximos dias" and "Publicações de hoje" when Processos is open.
- The month sits beside it in a 264px column, a flat `canvas` panel. One dot per activity, up to three, colored as in Esta semana: a late deadline on today in red, today's and tomorrow's in amber, the rest neutral. The count is in the day's label.
- Justisia's suggestions are `brand-soft` rows with the mark, "Sugestão da Justisia · …" and "precisa de você".
- Done work leaves the list. Situação starts on Abertas, and finished items are one filter away.
- A client's page has a "⋯" beside the name (Editar cliente, Ver honorários deste cliente), the relationship in color and the practice areas in plain text under it, then the contact facts it has in one line, with an action for the first one missing. Then "Casos" as tiles with the same state as the Cofre's, "Tarefas e reuniões" and "Observações".

**Honorários** (`src/components/honorarios/`, its head in `header.tsx`) is a module page. "⋯" holds the OAB-PE and OAB-RS 2026 tables (the official PDFs); "Novo" holds "Novo honorário" and "Nova proposta". The tabs are "A receber", "Recebidos", "Cancelados" (`?tab=`) and "Propostas" (`/app/honorarios/propostas`). The quiet filters are Cliente, Caso and Vencimento, with "Limpar filtros" once one is set. The view's one panel on `canvas` shows the filters' sums as a bar (Vencidos in `destructive`, A vencer neutral, Recebidos in `success`) with each value and its name under it. A row is "Parcela 2 de 6, Silva" over the client, and ends with the value and its due date in color: "Venceu em 01/11" red, "Vence hoje" and "Vence amanhã" amber, "Vence em 30/11" neutral. A fee's dialog shows its amounts as a list of facts, then "Parcelas" and "Histórico de recebimentos". Under Propostas one muted line says who sees the amounts ("Propostas são só suas. Gerar parcelas num caso deixa os valores visíveis para quem participa dele."); inside a proposal, Contratação, Êxito estimado and Total estimado are a list of facts.

**Modelos de petição** (`src/components/petition-models/library.tsx`) is a module page. "Novo" holds "Novo modelo". The tabs are "Todos", "Bases" and "Meus modelos"; the search narrows as the person types, and the toggle shows rows or paper cards (`FileThumbnail`). Área and Tipo are quiet filters.

**Cálculos** (`src/components/calc/`) is a module page. "Novo" lists every calculator; the tabs are "Meus cálculos" and "Rascunhos", both searchable. A calculation's page puts "⋯" after its title (Duplicar cenário, Revisar parâmetros) and a muted line with the calculator, version and date under it. A result shows the total on the view's one panel, "Total estimado" muted over the value in Lora at 34px; when its parts add up to the total exactly (`lib/calc/composition.ts`), a bar in tints of `chart-mark` and each part under it, by column or by the largest rubrics. Then the exports, "Memória de cálculo" as a table with only the columns that have a value, and "Método e fontes" as a quiet section.

**Pesquisa** is not released: `unreleasedModules` in `navigation.ts` keeps it out of the sidebar's Experimental, search, the tutorial, Justisia's suggestions and a case's sections, and its routes answer 404. Justisia's research tools still run from the conversation. When released, Pesquisa (`/app/research`) lists past searches as stacked rows under "Nova pesquisa" (Jurisprudência or Marca). A search and a reader open under a `CanvasTrail` back to "Pesquisa", with actions such as "Atualizar estado", "Fonte oficial" and "Ver na WIPO", icon-only on a phone. A judgment shows "Ementa" and "Inteiro teor" side by side from `lg`. Trademark searches use the WIPO Global Brand Database, and no match never certifies availability. Histories are private to the person.

**Mensagens, WhatsApp and E-mails** list conversations as stacked rows with initials, those with unread messages under "Não lidas" ("2 novas" in `brand-ink`) and the rest under "Anteriores". A conversation opens under a trail in a 720px column. The person's messages are `muted` bubbles, the others have none, and the composer matches the panel's. A shared document and an invitation show their state in color. A WhatsApp conversation says in amber how long the person can still answer. E-mails filters folders with chips on a phone (Recebidos, Com estrela, Enviados, Rascunhos, Todos). From `lg` it has three columns: the folders (rounded 32px rows, the open one on `selected`), the list (rounded rows, the search icon inside the field) and the message; a classified message with high priority says "Prioridade alta" in `warning-ink`. The folders fold into a 56px icon rail with "Recolher pastas", and the folder and list columns resize from the hairline after them, kept per browser like the panel. A message's HTML renders in a sandboxed frame (`email-frame.tsx`): no scripts or forms, links in a new tab, a white page in both themes and remote images blocked until "Mostrar imagens". The mailbox's Opções inteligentes (`SmartOptions`, the mark with no text) offer summaries and replies. Nothing is sent without the person.

**Administração** (`/app/admin`) is a `wide` page for platform administrators. The h1 stands alone, with no eyebrow. The Justisia strip shows while Justisia works outside a case. Six top-level tabs (`sectionTab`): **Início** (`/app/admin`), **Clientes** (`/app/admin/clients`), **Receita** (`/app/admin/finance`), **Uso e Justisia** (`/app/admin/usage`), **Suporte** (`/app/admin/feedback`) and **Configurações** (`/app/admin/settings`). Legacy paths (`/app/admin/ai`, `/app/admin/typesafe`, `/app/admin/credentials`, `/app/admin/audit`, `/app/admin/feedback/historico`, `/app/admin/traces`) redirect cleanly via `canonicalCanvasHref` and server routes. Each section uses `admin-blocks.tsx`: one focal `AdminPanel` (`rounded-4xl` on `canvas`) for summaries, `AdminSubTabs` (`sectionTab`) for sub-navigation (never filter chips), quiet `AdminFilterMenu`/`AdminFilterChip` + `AdminSearchInput` for filters (highlighted only when narrowed away from defaults), `AdminStats` with period-over-period deltas and semantic text color (`StatusText`, never pills), and `DataTable`s. **Início** leads with actionable alerts (failing subscriptions, P0/security tickets, unavailable AI tasks, expiring trials, 24h failures, clients near limit) followed by MRR, 30d net revenue, 30d AI cost in BRL against revenue, and client portfolio (`SegmentedBar`). **Clientes** lists offices with owner, plan/trial state, unified usage limit (`Janela`, `Limite usado`, `Custo na janela`, `Uso extra`), 30d AI cost and last use; each client opens 5 sub-tabs (`Resumo`, `Cobrança`, `Uso`, `Acessos` for modules + WhatsApp, `Atividade` for tickets + traces + audit). **Receita** shares `Copiar link` and `Reembolsar` with the client page and filters by `officeId`. **Uso e Justisia** splits `Custos e adoção`, `Execuções` and `Falhas` into lazy-loaded sub-tabs with `DailyColumns`, `BarList` and `LimitMeter` (`chart-mark`: `#245E96` light, `#4F8FDB` dark). **Configurações** groups `IA e conexões` (tasks grouped by inheritance chain showing `Próprio` vs `Herdado`, connections listing what they serve, and one shared test note), `Preços`, `TypeSafe`, `Credenciais`, `Auditoria` (with client filter) and `Avaliações A/B`. A broken model choice is red text with the reason, never a silent fallback.

The smaller views follow the same parts:

- **Plano** (`billing-panel.tsx`, `modules-section.tsx`): the title, then the plan's state in color ("Ativo até 12/11/2026" green, "Venceu em" red). The view's one `rounded-4xl` panel on `canvas` has "Plano Justisia", the price at 38px in `tabular-nums`, "por mês, por escritório" and the ink "Adicionar um mês" ("Pagar um mês" before the first). Then "Uso do mês" (the usage meter and the extra usage to buy, as "+25% do limite" with its price), "Módulos extras" as rows with the state in color, the price and "Contratar mês" or "Adicionar mês", and "Pagamentos" as rows: what it paid for, the date, the value and its situation in color ("Pago" green, "Aguardando pagamento" amber), with the receipt or the way to finish it on a computer. This is the one office screen where a price is a fact, so it is set in the text face with tabular figures.
- **Uso** (`usage-meter.tsx`): one bar with `role="meter"`, with "N% usado" and when it renews on the line under it. The fill is ink, and amber from 90%, where the share turns `warning-ink`. It never shows amounts, credits or dollars. Perfil and Plano show it; the composer shows no usage.
- **Perfil**: one column under the h1 and a row with the avatar, the name and the e-mail. "Sessões e dispositivos" (`profile/sessions-section.tsx`) lists the open sessions as stacked rows (browser and system, last use, masked address), "Este dispositivo" in `success-ink` on the current one, "Encerrar" on the others, and "Sair de todos os dispositivos" below. "Seus dados" follows. "Mais ajustes" keeps the rest out of the way, as rows that open in place (Sobre você, Acesso, Uso) and links to Justisia's pages.
- **Atividade** (`/app/office?view=activity`, `office-activity.tsx`): the office's audit trail. "Exportar CSV" as the action. "Últimos 7 dias" is the view's panel: the records per day in columns of `chart-mark`, then Entradas, Dispositivos, Downloads and Ações da Justisia in one line. One quiet line of filters: Categoria, Pessoa and Período. The list groups by day ("Hoje", "Ontem", "20/10"), each row an icon by category, "Quem fez o quê", the category or a result that needs attention in color ("Acesso negado"), and the time. A filter reloads only the list in place. A row opens the detail in a right sheet (a bottom sheet on a phone) with Quando, Quem, Resultado, Recurso, the masked IP, Região, Dispositivo and Sessão. The Cofre file page ends with "Histórico deste documento".
- **Tutoriais**: videos per module as rows, with the duration in mono.
- **Personalizar Justisia**: the rules, the knowledge and the Word template.
- **Notificações**: the tabs "Novas" and "Arquivadas", with two icon buttons at their end ("Arquivar todas", `Archive`, when Novas holds more than one; "Excluir todas", `Trash`, confirmed in an alert), and rows with a title, a two-line summary and a time. Opening or archiving one moves it to Arquivadas. `?notificacoes=1` opens it.
- **Feedback**: three choices ("Algo quebrou", "Tenho uma ideia", "Não entendi algo"), one question that follows the choice, the screen it concerns and an optional screenshot. `?feedback=relatos` opens the person's reports.

**Revisão de exemplos** (`/app/dataset-review`, `src/components/dataset-review/`) is a `wide` page for reviewing one example at a time. Its head is a module's (see A module's head), with "⋯" holding "Baixar exemplos corrigidos" and no "Novo"; the tabs are "Pendentes", "Revisados" and "Todos", with Tarefa as a quiet filter at their right. A `SegmentedBar` by verdict follows, with "12 de 45 revisados" and the counts in color ("9 aprovados" green, "2 corrigidos" amber, "1 reprovado" red). From `lg` the queue is a 300px column of compact rows (a status icon, "Petição inicial · Civil", the task and the id in mono); on a phone it opens in a bottom sheet from "Fila". Only the model's answer has a border; the request and the original answer sit on `muted`, and the decision bar is flush on `background` under a hairline. The example shows the request collapsed to four lines, the model's plan collapsed and the answer as the content. The decision bar is sticky: Aprovar, Corrigir and Reprovar. Corrigir opens the original beside "Sua versão"; Reprovar asks for the reason first. Each decision saves and opens the next pending example. J and K move, A, C and R decide, Esc backs out and Ctrl/Cmd+Enter saves; a bare letter never fires inside a field, menu or dialog.

## Motion says what Justisia is doing

In the office, motion says what Justisia is doing; the landing's scroll scenes stay on the landing (see Landing and public surfaces). Nothing in the office animates its way onto the page, and the logo never moves: there is no working state on it. Justisia's work shows in words and in a few marks of state:

| Signal | Where |
| --- | --- |
| The working line: a spinner and what Justisia is doing, under a band of ink | The thread, while a turn runs and no plan card shows it |
| The plan: a spinner on the running step, "precisa de você" in `brand-ink` | The plan card |
| The 8px `brand` dot | A canvas tab Justisia works on, the collapsed Justisia button |
| The strip: the logo, still, and a sentence in `brand-soft` | A case and Administração while Justisia works there |
| The 2px `brand` rule, fading over 6 seconds | Document blocks Justisia changed |

Hovering Opções inteligentes changes its color only. The working line's words carry a band of ink that runs left to right every 2 seconds (`.lume-working-label`), so a turn that shows no step yet still reads as alive. A busy button shows a spinner too. Hover and focus change color only, as on the landing: `transition-colors duration-150 ease-(--ease)` (`colorShift` in `canvas-controls.tsx`), never a bare `transition-colors` with Tailwind's default curve. No fill sweeps or rises, no arrow that slides, no lift. Radix overlays, popovers and sheets fade through `tw-animate-css`; none slides or zooms. `reveal.tsx` and `data-reveal` belong to the landing, not to the office.

Início's greeting and composer glide when writing clears the page or brings it back (`inicio.tsx`, GSAP, from where they were to where they land, 0.5s `expo.out`), and the sections under them fade in 8px from below; nothing else on Início moves.

The panel is the other surface that moves (`panel-motion.ts`, GSAP). On a computer, collapsing folds it into Justisia's button on the sidebar: it scales and fades toward the button while the canvas widens into its place. Opening unfolds it from the button. The tween takes 0.5s with `expo.out`, the `--ease` curve. CSS already holds the state being entered, so the tween runs from the state being left and then clears its inline styles. The focused mode and the phone switch at once.

Under reduced motion the global rule in `globals.css` stops every animation and transition, and the panel and Início switch without their tweens. Spinners carry `motion-reduce:animate-none`, and the working words stay muted without their band.

## Mobile

- The viewport is `viewport-fit=cover` with `interactive-widget=resizes-content` (`src/app/layout.tsx`), so the keyboard resizes the layout and the composer stays visible.
- `md` (768px) splits phone from computer. Use `max-md:` for phone overrides.
- Use `dvh`, never `vh`. Respect the safe areas: the shell pads the top inset, and the composer, the canvas, sheets and panels clear the bottom one.
- The composer's text is 16px on a phone and starts at one row.
- Nothing widens the page. Grids use `minmax(0, …)` tracks, toolbars use `min-w-0`, and long names truncate.
- Tab strips and chip bars scroll sideways. They never wrap or cut a word.
- A view keeps its actions and its way back in its own header; the shell adds no canvas header on a phone.
- Views with their own scroll regions lock the canvas scroll (`.canvas-scroll:has(…)`).

## Accessibility

- **Focus is always visible.** Every control shows a ring or an outline in `ring` on keyboard focus: 2px on most, a 3px ring at 50% on `Button`. The Tailwind 4 trap: `outline-none` sets the outline style to none, and `focus-visible:outline-2` only sets its width, so no outline draws. Never put `outline-none` and `focus-visible:outline-*` on one element. Either use the outline alone (`focus-visible:outline-2 focus-visible:outline-ring`, as `CanvasRow`, `Chip` and `CanvasCard` do), or pair `outline-none` with `focus-visible:ring-2 focus-visible:ring-ring`, as the sidebar and the panel do.
- **Touch targets are 44px on a phone.** The primitives carry it (`Button`, `Chip`, `Input`, selects: `max-md:h-11`, `max-md:size-11`), and a view adds it only to a control that is not one of them.
- **Form ids come from `useId`.** Derive related ids from it (`${id}-name`). Never hardcode an id.
- **Every control has an accessible name.** Icon-only buttons take `aria-label`, with a `Hint` on a computer. Icons and the mark are `aria-hidden` unless labelled. Rows whose text is not the action pass `label`. Counts belong in the label ("Notificações, 2 não lidas"). State icons carry screen-reader text.
- **Status is announced.** Loading lines use `role="status"`, errors `role="alert"`, and the panel's status line is `aria-live`.
- **Focus returns where it came from.** Closing a panel, a sheet or the history focuses its opener. Opening Justisia focuses the composer.
- **Reduced motion is respected.** See the motion section.

## Copy

All UI text is pt-BR, in sentence case and plain words, in the landing's voice: short declarative sentences that say what happens and who decides ("Você pede em uma frase.", "E só envia com a sua confirmação."), with no exclamation marks and no superlatives inside the product. Primitives carry pt-BR defaults, so no English string ("Command Palette", "Search…") reaches the screen. A status is a word, never a color alone. Ongoing work ends in an ellipsis ("Salvando…"). A button names what it does ("Criar pasta", "Enviar arquivos"). An error says what failed and what to do ("Não foi possível carregar os casos." with "Tentar novamente"). Copy says only what the product does and only what is actually sent. A spoken message shows its words, never "Mensagem de voz".

Every text on screen goes through the `unslop` skill's patterns before it ships. A description starts with a verb and says what the feature does ("Lista as verbas de cada modalidade de rescisão."), and a label names what is there ("Exemplos de pedido", not "Peça assim"). A button says what happens next ("Começar pedido", not "Usar na Justisia"). Metaphors, fragments for effect and a term from the code stay out ("Quanto da base já foi conferida" becomes "Citações deste roteiro"). Two facts on one line form a sentence or take two lines; the middle dot is not a separator in new copy. An empty state says what fills it ("Cite este caso numa conversa para vê-la aqui.").

## Banned patterns

- Text in a rounded or tinted container as a label, a status or a count: badges, count pills and tag lists. A chip stays only as a choice or a filter.
- Lines between the rows of a list the person acts on; space and the hover fill separate them. A hairline splits structure (a header, a tab strip, a table's header, a dialog's footer) and the rows of a list of facts.
- Tinted fills other than `brand-soft` for Justisia's own work and `muted`/`secondary` for sunken surfaces and pills. No colored alert boxes, and no `border-l-2` stripe on a box.
- Bullet lists in UI chrome. Use rows, a list of facts, a table or a sentence.
- A bordered card inside a bordered card.
- Gradients, glows, emoji and decorative icons beside headings. The only gradients are the office sky behind the surfaces, the day sky laid over the landing's film, the fades at the edges of the landing's photographs, and the band of ink in the working words.
- Medium or bold titles. Titles are 400 in both voices.
- Mono capitals as labels (`label-mono`), square dots, and the `display` and `page-title` utilities on new screens.
- A color per module, on icons, rules or anywhere else.
- In the office: entrance animations, sweeping or rising hover fills, sliding or zooming overlays, and blurred overlays.
- A second independent chat runtime or duplicate conversation box inside a view (contextual entry points like the `Hoje` quick composer, Omnibar `⌘K`, and inline `Pedir à Justisia` triggers always route into the single mounted `AgentChat` panel).
- Fake desktop OS window decorations (such as macOS close/minimize/expand traffic lights) inside the web shell.
- Foreign or boxed onboarding banners in empty states that break the active view's native layout and tokens.
- The previous mark or the previous landing's palette (`#0D1B2E`, `#0D5093`, `#12569E`) on any new screen.
- Hex values in components.

## Daylight by default

Light, the landing's daylight, is the default for everyone. `ThemeProvider` (`src/components/theme-provider.tsx`, `defaultTheme="light"`, `enableSystem`) stores the person's choice under `k5-theme`. Dark stays one click away in the office (the theme row of the sidebar's person menu, `useThemeToggle`) as the same system with other token values: true neutrals, black and greys with no blue cast, under the same sky blue, every text step at 4.5:1 or more on its ground. Brand fills keep their own text. `theme-color` follows the theme in the office (`#FCFDFE` in light, `#161616` in dark, from `ThemeColor`). The landing and every public surface are light only: `.landing-day` sets the light tokens whatever the person saved, `html:has(.landing-day)` keeps the overscroll white, and `ThemeColor` leaves the page's own `theme-color` alone there (`#0063B8`, the sky, on the landing). Public surfaces carry no theme switch, and the manifest's colors follow the light ground.

## Logo

The logo is Lady Justice, blindfolded, with a spark above her open hand (`LumeLogo`, `src/components/lume-logo.tsx`). The supplied drawing's alpha (`public/brand/lume-logo-claro.png`) is a mask in `currentColor`, so one file serves every ground; `lume-logo-claro` and `lume-logo-escuro` (PNG and WebP) are the same drawing in white and in ink, for e-mails, documents and anything outside the page. Its height comes from the class and its width follows the drawing (1368 by 1028): `h-7` in the landing's header, `h-11` on the sky, `h-16` in the footer, 22px in the panel's header, 18px in the strips, 12px to 14px beside a word ("Pedir à Justisia", "Abrir sessão da Justisia"). Given a square (`size-4`, a row's icon slot), the whole drawing fits inside it, never cropped. Beside it, "Justisia" is set in 500. On the sky it is white; on paper, ink, including the empty panel, where it stands alone at 28px with no circle.

The logo is still everywhere, by decision: it has no working state and no animation (see Motion). Justisia's work shows in the working line, the plan, the brand dot and the strips.

The app's icons (`scripts/generate-pwa-icons.ts`) are the whole logo in ink, scaled down to fit the square, never a crop of it, on a transparent ground: the favicon, `icon.svg` (white where the browser is dark), the install icons and the push icons. Only the maskable and Apple icons, which the platforms fill and cut to their own shape, sit on the paper (`#FCFDFE`), the maskable one inside its safe circle.

## Landing and public surfaces

**Landing** (`/`, `src/app/page.tsx`) is the public page and the office's access: people sign in and sign up there. It is daylight on the office's tokens (`landing-day type-lora`, `bg-background text-foreground`), in Geist, with wide gaps between sections (96px to 128px), content up to 1240px to 1320px wide, and color only in the sky and in the photographs.

- **Announcement**: a 40px line in ink (`bg-primary`), "Beta aberto · Justisia v0.1.0 com 14 dias grátis para escritórios" (using `TRIAL_DAYS`), with "Fechar aviso".
- **Header**: a glass pill (`glass rounded-full`, 48px, 56px on a phone) centred under the top edge, with the logo alone (the link is named "Justisia, início"; the hero above already shows the name), "Entrar" (quiet link) and "Criar conta" (ink pill). It stays away while the hero fills the screen and slides in once it is passed.
- **Hero** (`#acesso`): the flat `day-sky`, with fine diagonal lines of light in its top left corner (`sky-lines`). On a computer the film of Lady Justice with clouds passing (`HeroVideo`, `public/media/themis-nuvens.mp4`, mirrored so she stands on the right) fills it behind everything, with the sky's own blue laid over its left side so the text never sits on a cloud; on a phone the film follows the text, rising out of the same sky. On the left, in white: the logo and "Justisia", the headline ("**Peticione sem medo** de citação inventada. Cada julgado conferido na fonte antes da peça sair."), one paragraph naming the audience at 85% white, and the access card with no card under it (announcing the 14-day free trial with no card). On a computer a glass pill at the foot, "Veja a conferência na prática", leads to `#citacoes`.
- **Citation proof** (`LandingCitationProof` in `citation-scene.tsx`, `#citacoes`): "Cada citação marcada antes do protocolo", immediately proving the headline's mechanism with an interactive fictional draft from the Silva case in the office's Word format beside Justisia's citation review column (all four real states: `confere`, `em parte`, `sem fonte` and `contradiz`, using the exact underline/fill marks and colored status text of the editor), labelled "Demonstração com dados fictícios", followed by four facts on `line` hairlines.
- **Stages** (`LandingStages` in `landing-sections.tsx`, `#jornada`): the four stages of a case, one at a time, in large type at the top left, with their module pills; a pill opens what the module includes under its stage, one at a time. Papers ride the wind across the section, behind and in front of the text, over clouds at its foot (`PaperSky`).
- **Client** (`LandingClient` in `client-scene.tsx`, `#cliente`, since 19/11/2026): "O cliente assina pelo celular", a paragraph, and three frames over three marks in colored text (Enviado, Assinado, Selado): the case sending a PDF with a signature field placed on it, the client's phone filling the dashed field "Assine aqui" with the name in Great Vibes (the face the seal draws) and signing, and the case with the sealed PDF and its certificate filed in the Cofre. On a computer the section is pinned and the lit frame is at full strength, the others at 40%; on a phone the frames stack and fade in; under reduced motion it is a still block in the final state. Its copy, with the pill, the FAQ answer, the hero fact and the JSON-LD, lives in `client-copy.ts` so the page says the same thing everywhere. Since 21/11/2026 it describes the sealed signature: the code by e-mail, the link with a code for other signers, the PAdES seal of Justisia with its certificate, `/verify` (the quiet link under the facts) and the copies in the Cofre. It never claims ICP-Brasil or a qualified signature.
- **Demo** (`LandingDemo` in `product-demo.tsx`, `#dia-a-dia`), removed from the page on 13/11/2026 and kept in the file as the office's reference: "Pergunte à Justisia sem sair da tela em que está", four steps on the left, and the office on the right, played by the scroll (`DemoWindow` on a computer, `DemoPhone` on a phone), labelled "Demonstração com dados fictícios" in a muted pill.
- **Presentation** (`#apresentacao`): "A Justisia em 30 segundos", and the silent film (`ShowreelVideo`, `public/media/lume-showreel.mp4`, at half speed, with the browser's controls) in a `rounded-4xl` frame on `day-sky`.
- **Comparison** (`LandingComparison` in `comparison-section.tsx`, `#comparativo`): "Justisia e IA genérica no dia a dia do caso", a sober three-column list of facts on `line` hairlines comparing process mechanisms (citation check, Word template, case context, permission controls, client phone signing, and office isolation) without marketing hype.
- **Manifesto** (`LandingManifesto` in `meeting-hands.tsx`): the one sentence in Lora, between two drawn hands that meet as the page scrolls: the person's reaching from the left, Justisia's offering a star from the right. Its words light up one after another.
- **FAQ** (`#perguntas`): every question open, as a list of facts with the question beside its answer from `md`; also sent as `FAQPage` JSON-LD. Answers state only what the product does, including the 14-day free trial without a card.
- **Plans** (`#planos`): a block with the Plano Justisia (highlighting `TRIAL_DAYS` free with no card, its price from the billing settings, what it includes, primary CTA "Testar grátis por 14 dias" and a quiet secondary demo mailto link) and, in its paper panel, the extra modules at the prices offices pay today (`modulePrices()`), released ones only. A price that cannot load is one sentence.
- **Footer**: a bordered grid on `line`: the logo stacked over "Justisia" in its own cell, and every link in one row beside it (Entrar, Criar conta, Portal do cliente, Labs, Perguntas, the e-mail, Sobre, Privacidade, Termos de uso, "Instalar a Justisia" while the app is not installed, "© 2026 Justisia"); under it, the courthouse under the day sky across the full width (`footer-tribunal.webp`).

**Glass** is a card over the sky or over the office sky: `card` at 74%, a 20px blur, the `--glass-edge` hairline and `--shadow-float`. On the landing it is the header and the "Conheça a Justisia" pill; in the office, the open tab. It is the only place anything blurs.

**Pills** on the landing: the ink pill (`bg-primary text-primary-foreground hover:bg-primary/85`) for the main action, 44px on a phone and 36px on a computer (44px for "Criar conta" in the plan and in the access card); quiet links in `muted-foreground` that turn `foreground`; module pills as `Chip` (`bg-secondary`, ink when chosen). On the sky, text is white and the access card keeps its white field and ink button.

**Access card** (`src/components/landing/access-card.tsx`): one e-mail field and "Continuar". The server answers whether the address has an account (`POST /api/auth/access/lookup`, under the same per-client rate limit as sign-in), and the card opens the password, or the sign-up (name, office, password, confirmation, the terms and the Turnstile check). The title above the field is "Entrar" while the address has an account and "Cadastrar" when it does not. When the step changes, its fields come in one after another (`data-enter`, 60ms apart, GSAP); reduced motion shows the change at once. The chosen address shows in a row with "Alterar", which starts over. Invitations and message claims open the card in its mode with a line about the context. A person already signed in sees "Abrir a Justisia". `/sign-in` and `/sign-up` only redirect here. Its colors come from the tokens and white: the field is white with ink text, and the button is the ink pill.

**Motion** belongs to the landing's scenes, each pinned while the page scrolls through it and scrubbed by the scroll (GSAP `ScrollTrigger`): the stages give way to one another, the hands meet. The header slides in, the hero's film loops, and the star in Justisia's hand floats. Under reduced motion every scene is a plain block in its final state (all stages listed, the hands together and the sentence whole), the hero's film holds its poster and the presentation waits for play. Nothing else moves, and hover changes color only, over `duration-150 ease-(--ease)`.

**Media**: photographs and drawings of real things (the statue, the courthouse, papers, clouds, hands) and real people are allowed. Data is not, except in the product demo, which says "Demonstração com dados fictícios" beside it and shows only what the product does. Media is decorative and `aria-hidden`; the text beside it says what it shows. A photograph meets the page through a fade into the paper or the sky, never a frame line.

**Public surfaces** speak the landing's language, in Geist and light only, with `LumeLogo`:

- **Access and recovery screens** (`src/components/auth-shell.tsx`: password recovery, client sign-in and client invitations) are the landing's hero: the `day-sky` with `sky-lines`, the film on a computer (`HeroVideo` from `landing-sections.tsx`) with the sky's blue over its left side, the logo and "Justisia" in white, a heading at 400 (28px to 40px), one paragraph at 85% white, and the form in one white `rounded-xl` card under `--shadow-float`. Fields and the full-width ink submit (`Button size="lg"`) are 44px at every width, and the way back sits under the card. Their `theme-color` is the sky (`viewport` in `(recovery)/layout.tsx`, `client/layout.tsx` and the invitation pages).
- **Client portal** (`src/components/client-portal/`) is daylight on the tokens: `canvas` under a `day-sky` band with the logo, and its sections as choice pills (`secondary`, ink when chosen).
- **Invitations and message claims** (`/invite/[token]`, `/messages/claim/[token]`) open in the access frame, signed in or not: "Entrar" (ink) and "Criar conta" (outline), or the invitation and the claim themselves in the card. Never a bare page.
- **Legal pages and not found** sit in `PublicPage` (`src/components/landing/public-frame.tsx`): light whatever theme the office uses, Geist, the landing's glass header pill held at the top ("Entrar" and "Criar conta" lead to the landing's card), titles at 400, the ink pill and the landing's footer grid with the courthouse. The landing itself uses the same `PublicHeaderLinks` and `PublicFooter`. No theme switch. **Errors** (`app/error.tsx`) are the same daylight and voice with the logo and "Tentar novamente", without the access links, since a signed-in person reaches them from the office too; `global-error` is light only, in the system's sans, with the ink pill. The terms gate (`TermsGate`) is daylight in Geist too.
- **E-mails** share one frame (`src/lib/email-frame.ts`): the paper ground, a white card with 24px corners under a 6px `day-sky` band, the ink logo (`lume-logo-escuro.png`, from the site) beside "Justisia", the subject at 400, ink text, a fully rounded ink button, and a quiet foot. Geist where the reader has it, a system sans otherwise. Sign-up and e-mail confirmation, the e-mail change notice, password recovery and the portal's invitation and notices all use it.
- **Offline** (`public/offline.html`) is the same daylight, standalone: the install icon the service worker keeps as the logo, the heading at 400 and the ink pill.

## What the demo shows

`product-demo.tsx` is the target for the office, its look and its behavior: the product grows into what the demo shows (decision of 25/10/2026). These parts are not built yet, and each is planned in `docs/plano-app-na-landing-nova.md`:

- Pages Justisia changed say so in their meta ("atualizada pela Justisia há 1 h").
- A draft opens in its tab as Justisia writes it, under "A Justisia está escrevendo · seção N de M", and its citations are underlined as they are found and filled as they are checked, ending in the "Citações conferidas" list.
- On a phone the canvas shows the draft while Justisia writes it, and the conversation comes back when the writing ends or an approval waits (the phone has no strip of tabs: modules change from the top bar's menu).

Two parts of the demo do not apply: the panel header keeps the logo alone (no name, no status), and the logo never animates. Remove each item above from this list as it ships.

## Artifact review

Review is a set of comments on the text, as in a shared document (`document-comments.tsx`). A comment is a point Justisia registered (`validationIssues`: `title`, a `reason` that says why it needs a look, never just "não verificada", and the `quote` it sits on), a citation the check found wanting, or the person's own. From `lg` the comments are a 340px column beside the text in Editar; below it, "Comentários (N)" in the quiet line opens them in a bottom sheet, from Ver as well.

- The text shows a citation's state (`comment-marks.ts`, decorations only, never in the Markdown or the Word file): a citation that checked out has a green underline and no fill, one the source backs in part or not at all an amber underline with a light fill, and one the source contradicts a red one. A point of Justisia's or the person's comment keeps the brand underline. Choosing a comment fills its mark and scrolls the text to it; clicking a mark chooses its comment.
- A card sits on `canvas` with 18px corners, and an inset hairline when chosen. A citation leads with its status in color, then the quote in Lora and the source as a link. A point of Justisia's leads with its title in medium, then the quote, the reason and "Detalhes". The person answers in the card ("Responder" opens the field), edits the answer, or resolves it ("Resolver"); resolved comments fold under "Resolvidos", with "Reabrir".
- Selecting text offers "Comentar" beside "Pedir à Justisia" in the selection menu. The person's comment (`artifact_comment`, up to 500 characters of quote and 2,000 of text) is "Seu comentário": they edit it, delete it ("Excluir") or resolve it, and it goes to Justisia as written. It belongs to the document, not a version, and only its author sees it.
- "Enviar N à Justisia" shows beside the title once something is ready to send. It sends every answered comment and every open comment of the person's in one message, each with its point, quote and answer, and marks them "Enviado à Justisia". When Justisia writes the next version, those comments are resolved. Answers follow their comments into the person's later versions.
- "Citações" heads the column (`document/checked-citations.tsx`, with `citation-summary.tsx`), from the latest stored check (`GET /api/artifacts/:id/citations`): the bar and the counts in color, and the version it checked when it is an older one. It shows nothing until a check found citations.
- "Fontes e citações" folds at the foot of the column: the document's sources and "Conferir citações", which saves and runs the citation check again. Justisia already checks the citations of each version it writes, so this is the recheck after the person edits. Loading shows three quiet card shapes; with nothing open, one line says where comments come from.
- From `lg` the column folds away for a wider text. A toggle at the end of the quiet line folds it (`PanelRightClose`/`PanelRightOpen`, `aria-expanded`, `aria-controls="document-comments"`), and reads "Comentários (N)" while it is folded; the column stays mounted, hidden, so replies being typed are kept, and nothing animates. The choice is kept per browser (`lume:document-comments`). Clicking a comment's mark in the text opens a folded column for that visit only. Below `lg` the same button opens the bottom sheet.

Honorários carries BetaLabel alongside its name, through the shared navigation model.

The Gmail Justisia menu has two actions: Resumo and Classificar. Resumo opens the period selector;
no summary request runs until the person chooses Dia, Semana or Mês.
