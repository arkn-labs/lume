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

- O documento tem só Editar e Página. A revisão virou comentários ao lado do texto (coluna de 320px a partir de `lg`, folha inferior "Comentários" abaixo disso), em `document-comments.tsx`.
- Cada comentário marca o trecho a que se refere (`quote`) no editor, por decoração (`comment-marks.ts`); escolher o comentário rola até o trecho, e clicar no trecho escolhe o comentário.
- A pessoa responde cada comentário, edita a resposta ou resolve. "Enviar respostas ao Lume" manda todas as respostas numa mensagem (`review-replies.ts`) e marca os comentários como "Enviado ao Lume". Quando o Lume grava a versão seguinte, eles são resolvidos (`settleSentReplies`).
- As respostas acompanham o comentário nas versões seguintes da pessoa: antes, cada salvamento automático zerava a revisão.
- Citações nunca conferidas não viram comentário (eram os "Não verificada"). Viram comentário as que a conferência achou fracas, contraditas ou sem fonte, e os pontos do Lume.
- A pessoa comenta qualquer trecho: "Comentar" no menu da seleção, ao lado de "Pedir ao Lume". O comentário (tabela `artifact_comment`, migração `0110`) aparece como "Seu comentário", pode ser editado, excluído ou resolvido, e vai ao Lume junto com as respostas. Pertence ao documento, não a uma versão, e só o autor o vê.
- O Lume e o redator registram cada ponto com `reason` (o motivo concreto da conferência) e `quote` (o trecho exato). O prompt do chat pede para ajustar o documento com `k5_artifacts_revise` quando chegam as respostas.

### Pendente

- Um ponto cujo trecho sumiu do texto continua na lista, sem marca no editor.
- A landing ainda cita "Quadro de revisão humana" entre os recursos.

### Decisões

- Os comentários da própria pessoa ganharam tabela própria (`artifact_comment`), mas decidem pelas mesmas linhas de `artifact_human_review`, sob a chave `sha256('comment:' + id)`. Excluir o comentário apaga essas decisões.
- Reaproveitar `artifact_human_review` para os pontos do Lume em vez de criar tabela: `note` é a resposta, `in_review` é "respondido", `needs_adjustment` é "enviado ao Lume", `confirmed` é "resolvido". Sem migração.
- A chave de cada comentário continua o hash do que o item dizia antes de haver `quote`, para não perder decisões já salvas.

## 4. "Enviar ao Lume" no topo dos comentários e coluna recolhível

Pedido de 2026-10-24: "Conferir citações" estava no lugar errado; o topo da coluna deve mandar os comentários ao Lume, e a coluna deve recolher para dar mais largura ao texto.

### Situação anterior

- O topo da coluna "Comentários" tinha o botão "Conferir citações". O envio ao Lume já existia, mas num rodapé fixo ("Enviar N ao Lume" / "Enviar ao Lume"), longe de onde a pessoa lê os comentários, sem dizer por que ficava desabilitado.
- A coluna de 320px era fixa a partir de `lg`. Só abaixo de `lg` havia um botão "Comentários n" na linha Editar/Página, que abria a folha inferior.

### Feito

- O envio reaproveita o caminho que já existia (`useReviewComments().send` → `repliesMessage` → `workspace.ask` → painel do Lume, que revisa com `k5_artifacts_revise`). Nada de pipeline novo, rota nova ou migração. O botão subiu para o topo da coluna, no lugar de "Conferir citações", e o rodapé saiu.
- O estado do botão vem de `sendState` (`review-replies.ts`, com teste): conta o que espera envio e, quando não há nada, diz o motivo numa linha visível sob o botão (sem comentário aberto, tudo já enviado, ou pontos do Lume ainda sem resposta). `isOpen` e `isReplied` foram para o mesmo arquivo.
- "Conferir citações" continua alcançável, dentro de "Fontes e citações" (recolhido, no pé da coluna), junto das fontes do documento.
- O botão "Comentários n" da linha Editar/Página agora existe também a partir de `lg` e recolhe/mostra a coluna (`aria-expanded`, `aria-controls="document-comments"`). A coluna recolhida fica montada e oculta, sem animação. O estado fica em `localStorage` por navegador (`useStoredLayout("document-comments")`, que agora tolera armazenamento bloqueado). Clicar na marca de um comentário no texto abre a coluna recolhida só naquela visita.

### Pendente

- Sem verificação em navegador (largura da coluna, foco, celular).
- "Enviar ao Lume" manda os comentários abertos ainda não enviados; os pontos do Lume sem resposta da pessoa não vão (não há o que dizer). Se o produto quiser mandar também esses, é mudar `isReplied`.

### Decisões

- Reaproveitar o envio existente e movê-lo, em vez de criar um segundo botão ou uma ferramenta do agente que lê `artifact_comment`: a mensagem já traz cada comentário com o trecho citado, e o chat já sabe revisar o documento a partir dela.
- Não apagar a conferência de citações: o Lume já confere as citações de cada versão que grava, mas a pessoa que edita o texto precisa de uma reconferência. Fica em "Fontes e citações", que é onde a pergunta "a fonte sustenta isto?" mora, em vez de no Exportar, que não tem relação com ela.
- A coluna fica por navegador, como a largura do painel e das pastas do e-mail; não vale uma tabela.
