# Mapa de funcionalidades do Lume

Produzido em 15/10/2026 a partir do checkout `6747fb8`. O levantamento é documental, confrontado com rotas e implementação; não é homologação do ambiente de produção.

## Entregas

- [Mapa em PDF, 31 páginas em 16:9](../../output/pdf/Lume-Apresentacao-Comercial.pdf).
- [Versão HTML navegável](../../output/pdf/Lume-Apresentacao-Comercial.html).
- [Mapa em texto](mapa-comercial.md), com 119 recursos e seus casos de uso, organizado em 30 grupos.
- [Conteúdo editável dos slides](conteudo.json).

O material descreve o que cada recurso faz e quando usá-lo. Não tem chamada de venda ou detalhes de arquitetura. Cada um dos 119 itens possui uma descrição e um caso de uso ilustrativo. Esses itens agrupam operações relacionadas, não representam uma contagem de comandos ou telas. A administração interna da plataforma não entra no mapa destinado ao cliente.

As cinco páginas após a abertura tratam dos cálculos: uma sobre a preparação e o uso das memórias e quatro com os 16 tipos, cada um acompanhado de um caso de uso. A apresentação não usa etiqueta de maturidade para cálculos, conforme solicitado. Essa é uma escolha editorial deste material, sem alteração no aplicativo.

## Geração

Usa os componentes PDFcn `Heading`, `Text` e `PdfcnThemeProvider` já presentes no projeto, renderizados pelo Forme 0.27.0. A composição parte do tema Professional, com Lora como fonte dos títulos e do corpo, conforme a revisão solicitada. O PDF tem slides de 960 × 540 pt e texto selecionável. Incorpora Lora regular, negrito e itálico. O HTML também incorpora as três fontes e abre sem precisar baixá-las.

Os slides e o catálogo passaram pela skill [unslop](C:/Users/douglas.araujo/.agents/skills/unslop/SKILL.md). Os títulos nomeiam as funções, as descrições explicam seu comportamento e os exemplos mostram situações de uso. Os critérios e limites dos recursos continuam indicados quando afetam o uso.

Referências oficiais consultadas: [Professional](https://www.pdfcn.dev/docs/themes/professional), [Theme Builder Forme](https://www.pdfcn.dev/theme-builder/forme), [temas PDFcn](https://www.pdfcn.dev/docs/theming/forme) e [Lora no Google Fonts](https://fonts.google.com/specimen/Lora).

Da raiz do repositório, com as dependências já instaladas:

```powershell
pnpm --filter @k5/web exec tsx --tsconfig tsconfig.json ../../docs/comercial/render.tsx
```

As fontes estão em [fonts](fonts/), junto da [licença SIL Open Font License](fonts/OFL.txt) e do [registro dos downloads oficiais](fonts/sources.json). O gerador usa esses arquivos locais. Não inicia Next.js, banco, workers ou build da aplicação. PDF, HTML e mapa Markdown são gerados pelo mesmo JSON para manter recursos e exemplos iguais. O HTML tem navegação entre páginas e se adapta a telas menores. Os nomes dos arquivos anteriores foram mantidos para preservar os links de entrega.

## Fontes do levantamento

| Escopo comercial | Evidência principal |
| --- | --- |
| Inventário de áreas e navegação | [README raiz](../../README.md), [navegação](../../apps/web/src/lib/navigation.ts), rotas em `apps/web/src/app/app` |
| Assistente, preferências, Cofre, documentos, portal e comunicação | [Manual do Lume](../manual-lume.md), [ferramentas do agente](../toolkit-lume-2026-10-14.md) |
| Colaboração, propriedade pessoal e permissões | [Colaboração](../colaboracao.md), `apps/web/src/lib/case-tasks/`, `apps/web/src/lib/collaboration/` |
| Limites do produto e recursos internos | [Matriz de funcionalidades de 12/10](../auditoria-produto-2026-10-12/matriz-funcionalidades.json), conferida contra atualizações posteriores |
| Pesquisa de jurisprudência atual | [Jornada e contratos](../jurisprudencia-lume-2026-10-13/README.md), [implementação](../jurisprudencia-lume-2026-10-13/implementacao.md), `apps/web/src/components/research-new-search.tsx` |
| Marcas WIPO e retirada do acervo INPI | [Pesquisa de marcas](../implementacao-pesquisa-marcas.md), considerando as atualizações no topo do documento |
| Clientes, agenda e Início | Manual do Lume; `apps/web/src/lib/application/agenda-service.ts`, `apps/web/src/lib/home-overview.ts` |
| Honorários, propostas e cobrança | [Honorários](../honorarios.md), [cobranças](../../apps/web/docs/cobrancas.md), `apps/web/src/components/honorarios/quote-panel.tsx` |
| Portal e assinatura manual | [Portal do cliente](../../apps/web/docs/portal-cliente.md), Manual do Lume |
| 16 modalidades de cálculo atuais | [Catálogo implementado](../../apps/web/src/lib/calc/contracts.ts), [famílias](../calc/familias.md), [metodologia](../calc/README.md), [jornadas](../calc/jornadas.md) |
| Integrações Google | [Integração Google](../integracao-google.md), Manual do Lume |
| Mensagens e compartilhamentos | [Mensagens](../mensagens.md), Manual do Lume |
| Tutorial e adoção | [Onboarding](../onboarding.md), Manual do Lume |
| Exportação e exclusão de dados | [Seus dados](../exclusao-de-escritorio.md) |

Documentos antigos ainda mencionam sete modalidades de cálculo e ausência de cobrança bancária. O material usa as 16 modalidades do catálogo implementado e o fluxo Asaas documentado atualmente. As referências da auditoria anterior não foram tratadas como fonte final para esses dois pontos.

## Revisão e limites

O PDF foi renderizado para revisão de todas as páginas, com inspeção de tipografia, quebras e contraste. A conferência de conteúdo verifica títulos, textos, quantidade de páginas, proporção, acentos e posições. O HTML foi conferido com a ferramenta de preview antes da publicação no chat.

Nenhum teste, e2e, build, banco temporário ou servidor local da aplicação foi iniciado. O trabalho produz apenas documentação e artefatos. Os casos de uso são exemplos, sem dados reais de clientes ou resultados jurídicos presumidos. A disponibilidade das integrações e as condições contratuais devem ser confirmadas para cada escritório.
