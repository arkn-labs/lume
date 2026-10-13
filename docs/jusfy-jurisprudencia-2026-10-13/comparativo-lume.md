# Jusfy e Lume: visão comparativa da jurisprudência

A Jusfy apresenta mais controles na pesquisa direta e mais informação na lista de resultados. O Lume já implementa pesquisa, leitura, histórico, avaliação de pertinência e referências versionadas que entram no trabalho de casos e minutas. A evolução deve ampliar essa base, com atenção à cobertura das fontes.

Esta comparação histórica usa a página da Jusfy observada em 13/10/2026 e o código do Lume anterior à implementação documental dessa data. A coluna do Lume e as prioridades abaixo descrevem essa base histórica. As etapas 1–3 foram depois integradas e verificadas, incluindo busca por identificador, filtros e pesquisa por documento; o estado posterior está no [registro da implementação](../jurisprudencia-lume-2026-10-13/implementacao.md). Inclui um envio de PDF sintético à Jusfy. Não houve ensaio do Lume em produção ou medição de seu acervo. Os recursos de outros módulos da Jusfy não foram investigados.

A [segunda rodada](implementacao-jusfy.md) recuperou o frontend da Jusfy. Ela confirmou o pipeline por documento e corrigiu a interpretação do histórico: a Jusfy repassa o termo, sem restaurar os filtros salvos; o Lume restaura a pesquisa persistida com seus filtros. O [ensaio por peça](ensaio-documento.md) confirmou a execução e revelou três consultas e vinte julgados selecionados, com pool informado de quarenta candidatos.

## Recursos e diferenças

| Recurso | Jusfy observada | Lume antes da implementação de 13/10/2026 | Diferença prática naquela base |
| --- | --- | --- | --- |
| Pesquisa por tema | Campo único, consulta imediata e resultados | Pesquisa do acervo, com consulta opcional a fontes oficiais habilitadas | A base funcional existe |
| Abrangência | Catálogo de 97 códigos de tribunal e resultados de vários tribunais na amostra | Acervo público admitido; consulta temática TJDFT habilitável e STJ por recursos ingeridos; busca web separada no agente | Falta medir cobertura, atualização e qualidade do Lume; o catálogo da Jusfy não prova completude |
| Filtros | Vários tribunais, tipo, período e ordem | Tribunal único em campo textual na tela; intervalo de datas já aceito pelo backend; sem seletor de tipo ou ordem na tela | Parte da melhoria é UI, parte exige contrato e metadados |
| Número de processo | Um número conhecido retornou o julgado esperado | O formulário e o recuperador são temáticos; não há caminho específico de identidade no recuperador conferido | Implementar correspondência por identificador, preservando números nativos |
| Prévia do resultado | Trechos destacados, campo encontrado, datas, citação e botão de cópia | Título, tribunal/número, ementa em três linhas e fonte oficial | Melhorar a lista para facilitar comparação e uso da citação |
| Leitura | Ementa expandida na lista; inteiro teor como link ao tribunal | Leitor interno de ementa/inteiro teor disponível, estados de obtenção, original e fonte | O leitor do Lume pode ser preservado e receber atalhos na lista |
| Paginação | Páginas numeradas de 20 resultados | Lotes de 20 e Carregar mais, com páginas persistidas | Existe paginação; a interação é diferente. Salto arbitrário depende da fonte |
| Histórico | Exibe termo/data; registra filtros na API, mas seu clique repassa só o termo | Histórico privado da pessoa, combinado com marcas, e reabertura por ID com filtros persistidos | Preservar a restauração do Lume e melhorar o resumo dos critérios |
| Busca por peça | Formulário de arquivo único PDF/DOC/DOCX, limite anunciado de 10 MB, contexto e consumo de conversa | O chat já aceita documentos e fontes selecionadas; o agente pode pesquisar na web e avaliar julgados. Não há esse formulário dedicado na Pesquisa | Aproveitar documentos e IA existentes para criar uma jornada guiada, com questões revisáveis |
| Avaliação por IA | Ensaio retornou três consultas e vinte hits do STJ; UI não apresenta explicação individual de pertinência ou as consultas | Jev avalia aderência e natureza de decisões encontradas na web; o código confere a origem dos links. Há também avaliação de material do acervo frente ao perfil do caso | Já temos avaliação implementada; é preciso validar qualidade e configuração, não prometer ausência de erro |
| Uso no caso e na minuta | Não examinado nesta página | Perfil do caso, pertinência, referência com versão fixada, notas e seleção de trechos autorizados para a minuta | Esse fluxo já implementado é uma base para diferenciar o Lume; não comprova ausência de equivalente na Jusfy |

## O que já podemos aproveitar

O módulo Pesquisa, seu histórico, as páginas persistidas, o catálogo de materiais, o leitor, os jobs e as referências não precisam ser substituídos. O Lume também possui busca web e avaliação de julgados no agente. Essa busca web é um caminho distinto do acervo estruturado e não equivale a um índice nacional completo.

O arquivo anexado ao chat já pode fornecer contexto ao agente. Isso não comprova uma operação determinística de peça para consultas e resultados na tela de Pesquisa. A jornada dedicada precisa definir extração, revisão das questões, execução, proveniência e uso de orçamento.

As referências fixadas e a revisão dos trechos para a minuta permitem continuar o trabalho depois da descoberta do julgado. A comparação do concorrente foi limitada à página de pesquisa, portanto não sustenta dizer que a Jusfy não possui esses recursos em outro lugar.

## Prioridades propostas

1. Conferir a cobertura real do Lume, as fontes aptas e a atualidade dos materiais. Uma pesquisa bem apresentada precisa de resultados úteis e rastreáveis.
2. Ampliar os critérios de busca e enriquecer os resultados com destaques, datas e citação copiável. Essa etapa melhora a pesquisa já existente.
3. Criar a entrada guiada por documento, reutilizando Cofre, anexos, contexto do caso e IA. Preservar a conversa única do Lume.
4. Expandir aquisição e atualização de fontes como uma frente própria de dados e operação. Não confundir disponibilidade de busca web com cobertura do acervo.

Não atribuir percentual de paridade sem um conjunto de jornadas e dados medido. A UI da Jusfy está mais completa nos controles observados; a infraestrutura do Lume já cobre boa parte do percurso da pesquisa até a minuta. A diferença mais incerta é o corpus em operação.

## Fontes da comparação

- [Comportamento da Jusfy](comportamento.md) e [contratos capturados](contratos.md).
- [Formulário e resultados do Lume](../../apps/web/src/components/jurisprudence-workspace.tsx), [recuperação do acervo](../../apps/web/src/lib/research/retrieval.ts) e [contratos de critérios](../../apps/web/src/lib/research/contracts.ts).
- [Leitor](../../apps/web/src/components/research-reader.tsx) e [histórico](../../apps/web/src/components/research-history.tsx).
- [Avaliação dos julgados encontrados na web](../../apps/web/src/lib/research/jurisprudence-score.ts), [capacidades de pesquisa](../../apps/web/src/lib/capabilities/research.ts) e [avaliação frente ao caso](../../apps/web/src/lib/research/case-assessment.ts).
- [Referências versionadas](../../apps/web/src/components/research-case-references.tsx), [entrada de minuta](../../apps/web/src/components/research-draft-starter.tsx) e [workflow documental](../../apps/web/src/lib/document-workflows.ts).
- [README da aplicação](../../apps/web/README.md), incluindo anexos, busca web e fontes de jurisprudência.

O [plano detalhado](plano.md) descreve as etapas posteriores. Nenhum código de aplicação ou teste local foi executado para produzir esta comparação.
