# Calendário, Escritório, Início e ajuda contextual

Reorganização pedida depois do PR #71 (módulos fixados na barra).

## Frente 1 — Calendário e Escritório

**Situação anterior.** Escritório (`/app/agenda`) tinha seis abas internas: Tarefas, Agenda, Clientes, Associados, Convites e Atividade. O launcher listava Tarefas, Agenda e Clientes como entradas separadas, todas em `/app/agenda?view=…`. A aba do módulo na barra continuava se chamando "Escritório" em qualquer uma delas, e cada visão mostrava as seis abas.

**Feito.**
- Calendário (`/app/calendar`) junta Agenda (padrão) e Tarefas (`?view=tasks`); uma tarefa abre em `/app/calendar/tasks/[id]`.
- Escritório (`/app/office`) tem Clientes (padrão), Associados (`?view=associates`, com os convites recebidos e enviados) e Atividade (`?view=activity`); um cliente abre em `/app/office/clients/[id]`.
- Cada módulo tem a própria aba na barra e só as próprias abas internas.
- `/app/agenda…` redireciona para o lugar novo, com os parâmetros (`src/lib/office-routes.ts`, `legacyAgendaHref`); o canvas, as abas salvas e os links do Lume também convertem endereços antigos. Um módulo fixado como `agenda` vira Calendário e Escritório.

**Pendente.** Verificação no navegador; `pnpm help:publish` no deploy (o manual foi regenerado).

**Decisões.** Rotas novas em vez de manter `/app/agenda`, porque o módulo de uma aba vem do primeiro segmento do caminho. A capability `k5_agenda_*` e a categoria de notificação `agenda` mantêm o nome, pois agentes e dados gravados dependem deles.

## Frente 2 — Início

**Situação anterior.** O Início tinha botão Atualizar, Próximas reuniões, Notificações, "O que o Lume fez hoje" e Atividade nos casos.

**Feito.**
- Saíram o botão Atualizar, Notificações, "O que o Lume fez hoje" (com a carga no servidor) e Atividade nos casos (com as consultas por caso em `/api/home`). O `command-center.tsx` antigo, sem uso, foi apagado.
- A coluna lateral tem o widget Calendário (`inicio/day-calendar.tsx`): o mês do `MonthCard` da Agenda, com marca nos dias com reuniões ou tarefas abertas, e os itens do dia escolhido (hoje por padrão), cada um abrindo seu lugar no Calendário.

**Pendente.** Verificação no navegador; dias do `MonthCard` têm 40px no celular (o DESIGN.md pede 44px).

**Decisões.** Mês em vez de semana: sete colunas de 39px cabem nos 300px da coluna e as marcas mostram o mês de relance.

## Frente 3 — Lume: cabeçalho e áudio

**Situação anterior.** Enquanto o agente trabalhava, o cabeçalho do painel mostrava "trabalhando · N de M tarefas" ao lado da marca. Com o Agente em Claude e sem modelo de transcrição definido, o microfone ficava desligado.

**Feito.**
- O texto ao lado da marca saiu; a marca animada continua indicando o trabalho.
- Sem transcrição definida e com um Agente que não ouve áudio, a nota de voz usa uma conexão OpenAI (modelo de transcrição) ou Google (Gemini) ativa. Sem nenhuma delas, o microfone continua desligado e a mensagem diz o porquê.

**Decisões.** O Claude não recebe áudio pela API, então o áudio nunca é enviado a ele: é transcrito antes.

## Frente 4 — Ajuda contextual

**Situação anterior.** Poucos controles explicavam os conceitos do Lume.

**Feito.** —

**Pendente.** Tooltips nas features e conceitos principais.
