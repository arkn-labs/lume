# Revisão como comentários, Pesquisa fora da interface e módulos fixados

Três frentes pedidas em 2026-10-23, entregues num só PR com um commit por frente.

## 1. Pesquisa sai da interface

### Situação anterior

Pesquisa aparecia no launcher (seção BETA), na busca do escritório, no menu do workspace, no tutorial, nas sugestões do Lume ("Pesquisar jurisprudência para um caso"), na seção Referências do caso e em links "Abrir Pesquisa". O Lume podia abrir `/app/research` pelo nome `pesquisa`.

### Feito

- `unreleasedModules` em `src/lib/navigation.ts` marca Pesquisa como não liberada. Launcher, busca, menu do workspace, barra e tutorial filtram por `navIsReleased`.
- `src/app/app/(office)/research/layout.tsx` responde 404 em todas as rotas de Pesquisa enquanto ela não for liberada. O código do módulo continua no repositório.
- O Lume não abre mais `pesquisa` no canvas. As sugestões de jurisprudência saíram do painel.
- A seção Referências do caso saiu do menu "Mais" e do endereço `?section=references`; o link "Abrir Pesquisa" das fontes do chat saiu.

### Pendente

- O manual (`docs/manual-lume.md`) ainda descreve Pesquisa em `/app/research`. Atualizar exige `pnpm help:generate` e `pnpm help:publish`, que reindexa a ajuda do Lume.
- As ferramentas de pesquisa do Lume (jurisprudência no chat, referências de caso) continuam ativas. Decidir se saem também.

### Decisões

- Esconder em vez de apagar: liberar de novo é tirar `research` de `unreleasedModules`.

## 2. Módulos fixados na barra

### Situação anterior

A barra mostrava uma aba fixa por módulo fora de BETA (Início, Casos, Escritório, E-mails, Mensagens e WhatsApp quando habilitado). A pessoa não escolhia quais. Módulos BETA só abriam pelo launcher ou pela busca, e iam para a aba extra.

### Feito

- Cada módulo no launcher (e "Todos os casos") tem um alfinete "Fixar … na barra" / "Desafixar … da barra". Tarefas, Agenda e Clientes dividem o alfinete do Escritório.
- A barra mostra os módulos fixados na ordem de `appNavigation`. Sem escolha salva, valem os módulos fora de BETA, como antes.
- Um módulo não fixado ganha aba própria enquanto está na tela ou guarda um lugar, depois dos fixados e com botão de fechar.
- Os fixados ficam em `localStorage` por pessoa e escritório (`lume:pinned-modules:v1:<user>:<office>`), como as abas abertas.

### Pendente

- Sincronizar os fixados entre dispositivos, se fizer falta (hoje ficam no navegador).

### Decisões

- `localStorage` em vez de tabela: segue o padrão das abas abertas e não exige migração.

## 3. Revisão vira comentários no editor

### Situação anterior

O documento tinha três abas: Editar, Página e Revisão (n). A Revisão era um quadro Para revisão / Em revisão / Revisado com um cartão por citação. Muitos cartões diziam só "Não verificada", sem dizer por quê nem onde a citação estava no texto.

### Feito

Em andamento.

### Pendente

Em andamento.

### Decisões

Em andamento.
