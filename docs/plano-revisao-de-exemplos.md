# Revisão de exemplos: fluxo de revisão mais direto

## Frente única — UX da Revisão de exemplos (`/app/dataset-review`)

**Situação anterior.** A tela era uma lista longa de cartões ("gerar-001 · GERAR / Civil · petição inicial") ao lado de um detalhe em coluna única: "Prompt (user)" numa caixa enorme, a saída do modelo e só então o formulário (veredito, cinco notas, nove problemas, think, confiança, saída corrigida em 16 linhas, comentários), com o botão "Salvar revisão" no fim da rolagem. O progresso era uma frase ("0 de 45 exemplos revisados por você. Sua identidade sai da sua sessão; nada disso é digitado aqui."), os ids brutos eram o nome dos exemplos, aprovar exigia passar por todos os campos e nada tinha atalho.

**Feito.**
- Progresso no topo: "X de 45 exemplos revisados", barra (`role="progressbar"`), resumo por veredito e "Revisando como {nome}" (e-mail e escritório saíram do texto). Uma linha `role="status"` confirma o último salvamento.
- Fila compacta com nome humano ("Petição inicial · Civil", tarefa "Redigir peça" e o id em mono como detalhe), ícone de status (pendente, aprovado, com correções, reprovado) com texto para leitor de tela, filtros Pendentes/Revisados/Todos (com contagem) e por tarefa. No computador fica ao lado; no celular abre numa sheet pelo botão "Fila".
- Um exemplo por vez: o pedido ao modelo vem recolhido em quatro linhas ("Ver completo"), o planejamento `<think>` recolhido, e a resposta do modelo é o conteúdo principal. "Prompt (user)" virou "Pedido ao modelo".
- Barra de decisão fixa na base: Aprovar, Corrigir, Reprovar. Aprovar salva na hora com os valores neutros de antes e abre o próximo pendente. "Corrigir" abre a edição lado a lado (original à esquerda, "Sua versão" à direita; no celular, textarea com o original recolhido), com contagem de caracteres alterados e "Restaurar original"; Aprovar passa a dizer "Aprovar com correções". "Reprovar" abre o motivo (problemas e comentário) e pede "Confirmar reprovação".
- Notas, problemas, comentário, avaliação do planejamento e confiança ficam em "Detalhes da avaliação (opcional)".
- Teclado: J/K próximo e anterior, A aprovar, C corrigir, R reprovar, D detalhes, P pedido completo, Esc cancela, Ctrl/Cmd+Enter salva. Letras soltas não valem em campos, menus nem janelas. Botões mostram a tecla no computador.
- Rascunhos não salvos (texto corrigido, comentário) sobrevivem a trocar de exemplo e voltar na mesma visita.
- Estados: carregando (esqueleto), erro com "Tentar novamente", sem exemplos, filtro vazio com "Limpar filtros", erro de salvamento junto da barra e "Tudo revisado" com "Baixar dataset corrigido" e "Rever exemplos". "Baixar dataset corrigido" continua no cabeçalho, com uma dica de que exporta só os aprovados.
- Lógica pura extraída para `src/lib/dataset-review/queue.ts` (progresso, próximo pendente, vizinho, filtros, estatística da correção, formulário inicial, atalhos), com `tests/dataset-review-queue.test.ts`. O componente foi dividido em `review.tsx` (fila e fluxo), `review-panel.tsx` (exemplo e decisão), `review-queue.tsx` e `api.ts`.
- Corrigido de passagem: o avanço automático usava a lista de revisões anterior ao salvamento e podia voltar ao mesmo exemplo.

**Pendente.**
- Verificação no navegador (computador e celular, teclado, estados de carregamento, erro e "Tudo revisado"); nada foi aberto nesta frente.
- A barra fixa no celular flutua 5,25rem acima da base para não ficar sob a pílula do Lume; confirmar a posição em aparelhos reais.

**Decisões.**
- Sem migração e sem mudança de API ou de formato: o POST continua exigindo o formulário completo; "Aprovar" envia as notas neutras (3/5) e a confiança "Alta" já usadas antes, e o veredito é `approved_with_corrections` quando o texto difere do original, `approved` caso contrário.
- Para exemplos sem `<think>`, o campo de avaliação do planejamento fica oculto e o valor inicial é `not_applicable` (antes era `adequate`), só para revisões novas.
- A edição inclui o bloco `<think>`, porque o exportado é o texto completo do assistente.
- Reprovar passa por uma confirmação (com motivo opcional) e a tecla R não confirma, para não reprovar por engano; aprovar e corrigir salvam direto e podem ser refeitos depois.
- Filtro padrão "Todos", para a fila não se reordenar a cada decisão; o avanço automático vai ao próximo pendente da fila filtrada e, sem ele, de qualquer exemplo.
