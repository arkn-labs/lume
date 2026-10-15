# Verificações da pesquisa e do painel

Data: 12/10/2026. O escopo foi pesquisa e artefatos de análise, sem alterações no aplicativo.

## Painel

Verificação no `html_preview` nativo do T3, sem iniciar servidor local do Lume:

- Renderização em desktop de 728px no tema claro e mobile de 360px no tema escuro; layout inspecionado e contraste secundário ajustado.
- Sete verificações aritméticas independentes: Luna com um milhão de jobs ilustrativos = US$550; H100 em 730h = US$5.840; equilíbrio de 10.618.181,818 jobs; fallback de 100% sem equilíbrio; embedding de 410k tokens = US$0,0082; tarifa manual = US$250 no exemplo; revisão valorizada contabilizada uma vez.
- Troca das seis abas, presets de volume, modelo comparador, caso de embedding e desativação de saída/raciocínio, cotação ausente/presente, fallback de 100% e retorno à configuração inicial.
- Seleção de embeddings restrita a tarifas de embeddings; nenhuma rolagem horizontal da página nas larguras verificadas.
- Console sem erros nas verificações. A lógica e os dados permanecem no arquivo independente para reprodução.

As verificações não medem qualidade dos modelos, throughput, tokens de workloads reais ou capacidade de uma GPU. O cálculo de payback foi revisado para distinguir custo de tempo valorizado de desembolso efetivamente evitável.

## Pesquisa e arquivos

Revisões independentes dos achados financeiros e do paralelo comercial corrigiram o rótulo de payback, o alcance da política Projuris, a ausência de cálculo automático de prazo e a apresentação de possíveis economias como hipóteses.

Os dados incluem 30 tarifas publicadas e dois registros de especialista próprio sem preço por token confirmado, dez workloads hipotéticos, sete registros de deployment e sete de compatibilidade. Foram conferidos 47 links locais em sete arquivos Markdown, sem caminho ausente, e três arquivos JSON válidos. Os relatórios referenciam 89 URLs externas distintas. URLs externas foram consultadas durante as pesquisas, mas não se garante acesso contínuo a páginas dinâmicas; as limitações de acesso CNJ/termos constam no relatório de normas.

`git diff --check` foi conferido; também foram buscados espaços ao fim de linhas e marcadores de conflito nos novos artefatos, sem ocorrência. Alterações de outros trabalhos presentes no aplicativo foram preservadas. Somente a pasta desta pesquisa foi criada por esta tarefa.

## Checks da aplicação

`pnpm lint`, `pnpm typecheck`, `pnpm test`, e2e e build não foram executados: este trabalho não altera código da aplicação. Não houve treino, deploy, API paga, processo local do Lume ou banco temporário. Não há processo, banco, build ou cache de teste criado por esta tarefa para remover.

## Complemento: priorização por valor e velocidade

O gráfico `prioridade-casos.html` foi verificado no preview T3 em 728px/claro e 360px/escuro. Os onze pontos têm IDs únicos, faixas de ganho iniciadas em zero e unidades explícitas. Foram conferidas as fórmulas de valor de trabalho e custo de API, mudança de seleção e ausência de overflow horizontal. Console sem erros. Prazos e minutos são hipóteses próprias; o gráfico não mede ROI real nem o ganho marginal de um modelo especializado. A tarifa Luna/H100 foi reconferida em fontes oficiais na mesma data.
