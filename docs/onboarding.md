# Tutorial e primeiros passos

O primeiro acesso a uma pessoa/escritório neste navegador oferece o tour do Lume.
A pessoa escolhe Começar tutorial ou Agora não. O botão Tutorial no menu desktop e em
Mais no celular permite retomar, recomeçar ou abrir os vídeos por módulo.

O tour navega pelas telas com Voltar e Próximo, destaca o controle apresentado e permite
sair com Escape. O foco fica dentro do diálogo; ao sair, volta ao acionador ou ao conteúdo.
O cartão se ajusta à tela e respeita redução de movimento. As etapas não escrevem dados.

O progresso fica na conta, em `onboarding_state.tour_step` (por pessoa e escritório), e vale em
qualquer navegador. O layout do escritório lê esse valor no servidor: com qualquer valor salvo
(etapa, `dismissed` ou `completed`), o tour não abre sozinho, só pelo botão Tutorial. Enquanto o
servidor não confirma a gravação, o navegador guarda uma cópia na chave
`lume:tutorial:v1:<userId>:<officeId>`. Quem dispensou o tour antes desta mudança tem essa
chave copiada para a conta no primeiro acesso. WhatsApp, Anúncios e Administração só entram no
tour quando a sessão tem acesso a essas áreas; a verificação de autorização no servidor permanece
em cada rota.

## Primeiros passos no Início

O Início mostra uma lista curta com o caminho mais comum do escritório: cadastrar um cliente,
criar um caso no Cofre com um documento, pedir algo ao Lume sobre o caso e criar uma tarefa com
prazo. Cada passo se marca sozinho quando o registro existe no escritório. O passo do Lume conta
pedidos da pessoa enviados com um caso ou documento no contexto. Enquanto nenhum documento do
caso está pronto, ele aparece como "Processando o documento…". A pessoa pode pular um passo ou
dispensar a lista. As duas escolhas ficam em `onboarding_state` e valem em qualquer aparelho. A
lista some de vez quando é dispensada ou quando todos os passos estão concluídos ou pulados.

Os passos e textos estão em `apps/web/src/lib/onboarding-checklist.ts`. A leitura e a gravação
ficam em `apps/web/src/lib/onboarding-state.ts`, atrás de `GET`/`PATCH /api/onboarding`, e o
cartão em `apps/web/src/components/inicio/first-steps.tsx`.

As etapas estão em `apps/web/src/lib/onboarding.ts` e o diálogo em
`apps/web/src/components/onboarding-tour.tsx`. A página autenticada `/app/tutorial` apresenta
a biblioteca de vídeos organizada por módulo. Cada tutorial abre em `/app/tutorial/<videoId>`,
com controles nativos, legendas, duração e download próprios. Os filtros de módulo ficam na URL,
e o retorno do vídeo mantém o módulo selecionado. Administração aparece somente para quem
tem esse acesso na sessão. O catálogo compartilhado fica em `packages/tutorial-library/src/index.ts`;
`apps/web/public/tutorial/library.json` registra os vídeos publicados. A produção está documentada
em [apps/tutorials](../apps/tutorials/README.md).

## Verificação

`apps/web/tests/onboarding.test.ts` cobre as etapas do tour por acesso, o lugar do tour salvo
na conta, a marcação de cada passo pelos registros do próprio escritório, o isolamento entre
escritórios, pular, dispensar e o fim da lista. O tour e o cartão não têm teste de navegador:
confira em um navegador real, no desktop e no celular, com teclado. Também execute lint,
typecheck, testes e build a partir da raiz.

## Reprodução na Cloudflare

O Worker atende os MP4s em `/tutorial/videos/<videoId>/video.mp4` antes da camada de assets para responder a
pedidos HTTP Range. Isso permite avançar e voltar no vídeo. As demais URLs mantêm o
roteamento habitual. `tests/tutorial-video.test.ts` cobre trechos, sufixos, limites,
validador de versão e cancelamento do fluxo após os bytes solicitados.
