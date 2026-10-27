# Primeiros passos e tour na conta

Iniciado em 27/10/2026, na branch `feat/onboarding-checklist`. O comportamento atual está em
[onboarding.md](onboarding.md).

Cada frente segue o mesmo formato:

- **Situação anterior** registra o diagnóstico antes da mudança, para comparação.
- **Feito** lista o que está no código.
- **Pendente** lista o trabalho restante.
- **Decisões** registra as escolhas tomadas e as que continuam abertas.

## Estado geral

| Frente | Estado |
| --- | --- |
| Tour com o lugar salvo na conta | Feito; falta conferir no navegador |
| Primeiros passos no Início | Feito; falta conferir no navegador |

## Tour com o lugar salvo na conta

### Situação anterior

O tour guardava o lugar só em `localStorage` (`lume:tutorial:v1:<userId>:<officeId>`). Quem
escolhia "Agora não" ou saía do tour num navegador via o convite de novo em outro aparelho, em
outro navegador, no app instalado, numa janela anônima ou depois de limpar os dados do site. O
código nunca apagava a escolha: ela só não existia fora daquele navegador.

### Feito

- Migration `0122_onboarding_state.sql`: tabela `onboarding_state` por pessoa e escritório, com
  `tour_step`. A exclusão de escritório a remove pela coluna `office_id`.
- O layout do escritório lê `tour_step` no servidor e passa para `OnboardingTour`. Com qualquer
  valor salvo, o convite não abre sozinho, só pelo botão Tutorial.
- O tour grava cada etapa, a saída e a conclusão por `PATCH /api/onboarding`. A cópia local só é
  apagada depois que o servidor confirma.
- No primeiro acesso depois da mudança, a escolha antiga do navegador é copiada para a conta.
- O texto da última etapa passou a dizer que o progresso fica na conta.

### Pendente

- Conferir no navegador, no desktop e no celular: dispensar num navegador e abrir em outro.

### Decisões

- Saída, conclusão e etapa salva valem igual: o tour só volta pelo menu Tutorial.
- O estado fica numa tabela própria, não em `user_profile`, porque pertence ao escritório e entra
  na exclusão de escritório sem código novo.

## Primeiros passos no Início

### Situação anterior

O tour só mostrava as telas, sem escrever dados. Nada acompanhava se a pessoa nova chegava a
fazer o uso principal do produto.

### Feito

- Cartão "Primeiros passos" no topo da coluna principal do Início, com quatro passos: cadastrar
  um cliente, criar um caso com documento no Cofre, pedir algo ao Lume sobre o caso e criar uma
  tarefa com prazo.
- Cada passo se marca pelos registros do escritório (`crm_client`, `vault_document` de caso,
  `content_submission` com caso ou documento no contexto e `agenda_activity` com `due_on`). O
  passo do Lume mostra "Processando o documento…" enquanto nenhum documento do caso está pronto,
  e abre o caso mais recente com documento.
- "Pular" em cada passo pendente e "Dispensar" na lista, guardados em `onboarding_state`. A lista
  some quando é dispensada ou quando todos os passos estão concluídos ou pulados.
- Foco e leitor de tela: depois de pular, o foco fica na lista; depois de dispensar, vai para o
  conteúdo. Uma região viva anuncia as duas ações.
- Testes em `apps/web/tests/onboarding.test.ts`.

### Pendente

- Conferir no navegador (desktop, celular, teclado, falha ao salvar).
- Rodar `pnpm test` e `pnpm build`, localmente ou no CI.

### Decisões

- Os passos se marcam pelo que existe no escritório, nunca por marcação manual. Assim valem em
  qualquer aparelho, e quem já usava o sistema não vê a lista se já fez tudo.
- Quem já usava o sistema e fez só parte dos passos verá a lista uma vez, com "Dispensar".
- Conectar o Google ficou fora: depende da liberação por escritório e não faz parte do caminho
  principal.
- O pedido ao Lume conta pela pessoa, não pelo escritório: um pedido sobre caso compartilhado é
  registrado no escritório dono do caso.
- Sem lista, ou com falha ao carregar, o Início fica como antes: o cartão é opcional e não mostra
  estado de erro.
