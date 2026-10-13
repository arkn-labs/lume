# Ensaio da pesquisa por peça

Em 13/10/2026, após habilitar o acesso a arquivos da extensão e reconectar o Chrome, foi executado um único envio da peça sintética. Upload e recomendação responderam HTTP 200. A tela apresentou 20 julgados, todos identificados como STJ. Nenhum código de aplicação foi implementado.

## Entrada e sequência observada

A [peça sintética](evidencias/documento-sintetico/peticao-sintetica-investigacao.pdf) tem uma página e 2.744 bytes. Descreve um cenário fictício de negativação, com questões sobre prova de contratação e inscrição anterior. Não contém cliente, CPF, endereço ou processo real. O contexto opcional pede priorizar STJ e distinguir cenários com e sem inscrição legítima anterior.

1. A seleção exibiu o nome do PDF e habilitou Buscar jurisprudências para a minha peça.
2. Um clique iniciou POST `/ai/upload`. O campo multipart foi `files`, com o arquivo original.
3. A resposta trouxe `documents`, com `filename`, `gcs_uri`, `mime_type` e `size`. O MIME foi `application/pdf` e o tamanho, 2.744 bytes.
4. O navegador iniciou POST `/ai/recommend` com `documents` contendo URI/MIME e o `hint`. Não enviou consulta temática, filtros ou texto extraído em outro campo.
5. A resposta trouxe `total`, `page`, `size`, `hits` e `ai`. A tela apresentou os hits com ementas destacadas, referência e link de inteiro teor.

A captura contém exatamente um POST em cada endpoint. Os preflights OPTIONS foram observados e não entram nos dois registros do HAR. Não foi acionado Refazer recomendação.

As capturas mostram o [arquivo selecionado](evidencias/documento-sintetico/formulario-selecionado.jpg), o [estado de análise](evidencias/documento-sintetico/analisando.jpg) e os [resultados](evidencias/documento-sintetico/recomendacao-resultados.jpg). O [texto da tela](evidencias/documento-sintetico/recomendacao-resultados.txt) registra os vinte cartões.

## O que a resposta revelou sobre a busca

O objeto `ai` informou `searches=3`, `pool=40` e estas consultas:

- `negativação indevida dano moral ônus da prova inexistência de débito`
- `dano moral súmula 385 stj inscrição anterior legítima inexistência`
- `ônus da prova contratação dívida tela de sistema negativação indevida`

A resposta final informou `total=20`, `page=0`, `size=20` e trouxe vinte hits com IDs distintos. Todos os hits continham `court=STJ`. Essa amostra atendeu à preferência de tribunal do contexto; não prova uma restrição rígida de tribunal em todos os envios.

Os valores e as consultas são dados retornados pelo servidor. Não foram capturadas as pesquisas internas. É consistente com uma operação que formula várias consultas e seleciona resultados de um conjunto maior. Permanecem desconhecidos o significado operacional exato de `pool`, a deduplicação desse conjunto, os pesos, a seleção final e eventual reranking.

O frontend consome hits e total para os cartões. Não expõe na tela o objeto `ai`, suas consultas ou o conjunto de candidatos. Os scores pertencem aos hits retornados e não demonstram, por si, pertinência jurídica à peça.

## Consistência dos metadados

Quatro hits, nas posições 5, 6, 10 e 14, contêm um registro embutido em `case_number` diferente de `registration_number` e `cd_acordao`. O link de inteiro teor acompanha o segundo registro. Em três desses hits, posições 5, 6 e 10, a data `dt_publicacao` do link também difere de `publication_date`.

Por exemplo, o quinto cartão se identifica como AgInt no REsp 1978383, com registro textual 2022/0001143-0. Seus campos de registro e a URL usam 201600898689. A data de publicação do cartão é 10/04/2023 e a URL usa 19/04/2023.

Essa comparação demonstra divergência entre campos da própria resposta. Não estabelece qual campo está correto, porque os documentos de destino no tribunal não foram abertos neste ensaio. Para o Lume, o plano inclui conferir a identidade do material, seu registro e sua origem antes de aprovar uma referência para a minuta.

## Captura e REA

- [HAR da recomendação](evidencias/documento-sintetico/recomendacao.har): 136.474 bytes, SHA-256 `3bff65c3f6608c8e8472c07fcb995631c26d734b7246ad1413fc04b1d8d32de9`, dois registros.
- [Resposta de upload](evidencias/documento-sintetico/upload-resposta.json), [request de recomendação](evidencias/documento-sintetico/recomendacao-request.json) e [resposta completa](evidencias/documento-sintetico/recomendacao-resposta.json).
- [Resumo do ensaio](evidencias/documento-sintetico/ensaio-executado.json): contagem de envios, campos, consultas e divergências de identidade/data.
- [Exportação REA após o ensaio](evidencias/documento-sintetico/rea-ensaio-documento.json): 12.967.679 bytes e onze registros acumulados da investigação.

REA analisou o HAR com `inspect_web_network_capture`, sem contactar os URLs registrados. Evidence ID `ev_2598e0a0711a4e0fbe107140952346f4cab12949b11c22dd46bb20be8375cae3`, autoridade historical-reference, confiança observed e runtime_attribution unknown. A observação ao vivo vem do controle do Chrome; a análise REA é offline sobre essa captura.

O buffer desta captura não informou truncamento. Headers e cookies foram omitidos. A URI privada de storage foi substituída de forma consistente no upload e na recomendação. O HAR conserva o JSON decodificado, sem bytes originais de transporte ou do multipart. Os zeros de timings são placeholders, não medidas de desempenho.

## Limites e aplicação ao Lume

Foi demonstrado o caminho completo para um PDF textual. DOC/DOCX, PDF escaneado, OCR, arquivos grandes, erro e saldo não foram ensaiados. A UI anuncia consumo de conversa, mas o débito efetivo não foi medido. Não houve nova busca temática no navegador durante esta operação; o processamento interno de pesquisa ficou no servidor.

Já podemos planejar no Lume uma versão autorizada do documento, contexto, geração de consultas, recuperação de candidatos e seleção de julgados rastreáveis. A revisão das consultas, o cancelamento, a retomada idempotente e a conferência de identidade são escolhas propostas para o Lume. O provedor de IA, a extração e o algoritmo exato da Jusfy permanecem desconhecidos.
