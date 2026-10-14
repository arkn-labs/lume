# Contratos observados da Jusfy

Os contratos de pesquisa comum abaixo foram capturados pelas ações da UI e analisados pelo REA. Não são uma API pública documentada nem uma autorização para integração. A referência principal é R no [registro de evidências](evidencias.md), com ordinais de zero a oito no HAR. O contrato por documento e outros detalhes recuperados do frontend estão na [segunda rodada](implementacao-jusfy.md), com distinção entre código estático e execução observada.

## Origens e autenticação

- Página da plataforma: `https://app.jusfy.com.br/jurisprudencia`.
- Aplicação embutida: `https://jusfy-jurisprudencia.jusfy.com.br/jurisprudencia/`.
- Serviço de dados: `https://api-jurisprudencias.jusfy.com.br`.

O cabeçalho Authorization estava presente na consulta observada. Seu valor, os cookies e todos os demais cabeçalhos foram excluídos do HAR. Na primeira rodada, origem e formato da credencial e comunicação com o iframe não foram analisados. A continuação recuperou o recebimento de token por init, armazenamento local e envio Bearer, conforme a [análise do frontend](implementacao-jusfy.md). A duração da credencial continua desconhecida. Preflights OPTIONS responderam 204 em consultas observadas; o HAR conserva os GET relevantes, todos com resposta 200.

## Pesquisa, GET /search

| Parâmetro | Evidência observada | Limite da conclusão |
| --- | --- | --- |
| `q` | Texto do tema ou número de processo | Gramática avançada e normalização não estabelecidas |
| `page` | 0 inicial e 1 na segunda página | Não foi testado o limite máximo |
| `size` | 20 em todas as buscas | Outros tamanhos não foram testados |
| `court` | STJ; STJ e STF como parâmetros repetidos | Sem inferência sobre códigos não apresentados |
| `decision_type` | `acordao` na seleção Acórdãos | Outros mapeamentos da UI não exercitados |
| `from` | Data ISO gerada pelo período relativo ou preenchida | Campo de data filtrado e inclusão do limite desconhecidos |
| `to` | Data ISO final preenchida | Inclusão do limite desconhecida |
| `sort` | `date` para Mais recentes, ausente no padrão | Fórmula da ordenação desconhecida |

A requisição com múltiplos tribunais e período explícito continha `court=STJ&court=STF`, `decision_type=acordao`, `from=2026-01-01`, `to=2026-07-31`, `sort=date`, `page=0` e `size=20`. Nenhuma requisição manual fora da UI foi enviada.

A resposta possui `total`, `page`, `size` e `hits`. Cada hit é um julgado devolvido pelo índice. Os campos abaixo são o conjunto observado nas amostras, não um esquema exaustivo do serviço.

| Campos | Conteúdo observado |
| --- | --- |
| `id`, `court`, `cd_acordao` | Identidade do registro, tribunal e identificador de acórdão quando informado |
| `case_number`, `registration_number` | Identificadores textuais; não exigir formato CNJ para todos os tribunais |
| `score` | Número de ranking retornado; não é probabilidade de êxito jurídico |
| `decision_type`, `classe_assunto` | Tipo interno e descrição de classe/assunto |
| `rapporteur`, `judging_body`, `comarca` | Relator, órgão e comarca, com conteúdo variável ou vazio |
| `judgment_date`, `publication_date`, `collected_at` | Datas de julgamento, publicação e coleta, quando informadas |
| `ementa` | Texto integral de ementa na resposta observada |
| `official_url`, `inteiro_teor_url` | Endereços de origem e inteiro teor; podem apontar a páginas, não apenas arquivos |
| `highlights` | Objeto de campo encontrado para lista de fragmentos |
| `highlight`, `ementa_highlight` | Representações adicionais de destaque presentes na resposta |

Os fragmentos incluem marcação `mark`. Na primeira amostra, `highlights.ementa` era uma lista de textos destacados. A UI também exibiu classe/assunto como campo encontrado. A precedência entre as três representações de destaque não foi estabelecida. Qualquer implementação deve interpretar somente marcações permitidas, tratando o restante como texto.

## Facetas, GET /facets

A resposta observada contém `courts`, `court_tree`, `classes` e `decision_types`. `courts` trouxe 97 códigos; `classes` trouxe 50 entradas. `court_tree` é uma lista hierárquica com nós de tribunal/grupo e disponibilidade, usada pela seleção. São catálogos devolvidos, sem comprovação de completude do corpus.

As facetas de tipo retornaram chaves e `doc_count`: `acordao`, `decisao_monocratica`, `acordao_turma_recursal`, `admissibilidade`, `decisao_terminativa`, `resolucao`, `duvida_competencia`, `sentenca`, `homologacao`, `questao_ordem` e `outros`. Há mais tipos internos que opções visíveis no formulário. O código recuperado na continuação confirma Acórdãos como acordao, Decisões como decisao_monocratica e decisao_terminativa e Sentenças como sentenca. Outros tipos não são incluídos explicitamente nesses grupos.

Contagens de facetas descrevem a resposta do índice. Não demonstram ausência de duplicação, atualização ou quantidade de documentos únicos.

## Histórico, GET /history

A requisição observada usou `size=50&offset=0`. A resposta possui `size`, `offset` e `items`. Cada item contém `id`, `query`, `filters` e `created_at`. Os IDs privados foram substituídos no arquivo de evidência.

Os filtros persistidos incluem `from`, `to`, `size`, `sort`, `court`, `classe`, `comarca`, `rapporteur` e `decision_type`. `court` apareceu como nulo, string ou lista, conforme a seleção. Campos `classe`, `comarca` e `rapporteur` estavam nulos e não tiveram controle próprio observado na UI. Sua presença no histórico não comprova suporte a filtros ativos de mesmo nome.

O histórico capturado tem seis itens: busca padrão, três variações de filtros, busca sem resultados e busca por número. A UI mostrou cinco inicialmente. Na continuação, o código confirmou que Ver mais expande os registros já recebidos e que o clique inicia busca somente pelo termo, sem restaurar os filtros gravados. Há helper DELETE para limpeza, mas não foi acionado e sua existência não prova um controle visível na rota.

## Busca por peça

O contrato visual é um arquivo único, extensões PDF/DOC/DOCX, limite anunciado de 10 MB e contexto opcional. A ação fica desabilitada sem arquivo, e a página informa consumo de uma conversa por envio.

O frontend recuperado e o [ensaio ao vivo](ensaio-documento.md) confirmaram POST /ai/upload com FormData files, seguido de POST /ai/recommend com documents e hint. Upload devolveu documents com filename, gcs_uri, mime_type e size. Recomendação devolveu total, page, size, hits e ai. O objeto ai reportou três consultas, searches 3 e pool 40; vieram vinte hits do STJ. A [implementação recuperada](implementacao-jusfy.md) descreve os consumidores desses dados. Algoritmo do servidor, cobrança e limites efetivos continuam desconhecidos.

## Respostas conservadas

| Ordinal | Cenário | Metadados reportados |
| --- | --- | --- |
| 0 | Tema padrão | total 1.735.550, page 0, size 20 |
| 1 | Segunda página | total 1.735.550, page 1, size 20 |
| 2 | Facetas | catálogo de tribunais, árvore, classes e tipos |
| 3 | STJ, Acórdãos, últimos 5 anos, recentes | total 1.286, page 0 |
| 4 | STJ e STF, demais filtros preservados | total 1.298, page 0 |
| 5 | STJ e STF, 01/01/2026 a 31/07/2026 | total 467, page 0 |
| 6 | Termo artificial sem correspondência | total 0, hits vazio |
| 7 | Número conhecido do TJSP | total 1, um hit |
| 8 | Histórico | size 50, offset 0, seis itens |

As datas e contagens correspondem à sessão capturada. O HAR foi produzido a partir de texto decodificado pelo Chrome; os bytes originais da resposta, tempos de transporte e atribuição ao runtime pela análise offline permanecem desconhecidos.
