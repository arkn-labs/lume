# Registro de evidências e cobertura

Alvo autorizado: [Jusfy Jurisprudência](https://app.jusfy.com.br/jurisprudencia), na aba Chrome já autenticada do usuário. Observação em 13/10/2026. Não foram examinadas outras contas ou áreas da plataforma.

## Evidência REA

A referência R usada nos documentos é `ev_14002349f02bcd1f56509c255904d8649dfa27736d87216d14d4cb0fdd44439f`, operação `inspect_web_network_capture`, sobre [rede.har](evidencias/rede.har).

- Autoridade retornada: `historical-reference`.
- Confiança retornada: `observed`.
- Atribuição ao runtime: `unknown`.
- Parser: `har-schema@2.0.0`, `jsonc-parser@3.3.1`, `lossless-json@4.3.1`.
- Nove registros, posições `/log/entries/0` a `/log/entries/8`.
- Tamanho do HAR: 557.213 bytes.
- SHA-256: `1a1c173625d65060781307465b343d6399942dd771ba6d8992f0f9eb5a6c45a1`.

A [exportação REA](evidencias/rea-evidence-bundle.json) conserva o registro final e o registro preliminar `ev_75c5bdd16869ffc52eb4302be89f1322878d91861b85acf8f30783c1cb410d7d`. O preliminar tinha somente a primeira resposta e hash `34fcaf467bb1fd2d8ab0ac7433c45a695c27eb0668dbe3fe97ffe845cff3c54a`; o HAR final ampliou essa captura. O conteúdo preliminar está retido na exportação, embora o arquivo HAR no mesmo caminho agora seja a versão final.

REA analisou o arquivo offline. Não observou cliques, não atribuiu as requisições a uma execução e não acessou os URLs registrados. A associação entre cenários e requisições vem da captura CDP feita durante as ações da UI. Os campos `_scenario` e `_producer` do HAR são anotações do exportador, não metadados fornecidos pela Jusfy.

O HAR conserva textos decodificados pelo Chrome, não os bytes originais de transporte. Headers e cookies foram omitidos; IDs privados do histórico foram substituídos antes da análise. Tempos e tamanhos desconhecidos permanecem identificados como desconhecidos. Não usar o valor zero dos timings como medida de desempenho.

## Registro de rede

| Referência | Ação observada | Registro REA | Resultado |
| --- | --- | --- | --- |
| R0 | Buscar tema com padrões | 0 | GET /search, 200, 20 hits, total 1.735.550 |
| R1 | Próxima página | 1 | GET /search, 200, page 1 |
| R2 | Abrir filtros no fluxo de resultados | 2 | GET /facets, 200, catálogos |
| R3 | Aplicar STJ, Acórdãos, cinco anos, recentes | 3 | GET /search, 200, total 1.286 |
| R4 | Acrescentar STF no atalho | 4 | GET /search, 200, court repetido, total 1.298 |
| R5 | Aplicar datas explícitas | 5 | GET /search, 200, from/to, total 467 |
| R6 | Buscar termo artificial | 6 | GET /search, 200, total 0 |
| R7 | Buscar número encontrado na amostra | 7 | GET /search, 200, total 1 |
| R8 | Voltar à entrada e carregar histórico | 8 | GET /history, 200, seis entradas |

Cada registro conserva método, URL com os critérios de observação, status e corpo da resposta. A exportação não inclui tráfego de analytics, WhatsApp, perfil ou autenticação.

## Observações do navegador

As referências B são rótulos locais de observações do navegador, não Evidence IDs do REA.

| Referência | Estado ou ação | Artefatos |
| --- | --- | --- |
| B01 | Entrada desktop, iframe e modos | [Inicial](evidencias/01-inicial.jpg) |
| B02 | Painel, tipos, períodos, ordem e grupos de tribunal | [Filtros](evidencias/02-filtros.jpg), [tribunais](evidencias/tribunais.txt), [grupos expandidos](evidencias/tribunais-expandidos.txt) |
| B03 | Busca temática e carregamento | [Resultados](evidencias/03-resultados.jpg), [árvore dos resultados](evidencias/resultados.txt), [primeiro estado](evidencias/busca-primeiro-estado.txt) |
| B04 | Expansão e paginação | [Ementa expandida](evidencias/04-ementa-expandida.jpg), R0 e R1 |
| B05 | Filtros aplicados e datas | [STJ](evidencias/05-filtro-stj.jpg), [árvore STJ](evidencias/filtro-stj.txt), R3 a R5 |
| B06 | Sem resultados e busca por número | [Vazio](evidencias/06-sem-resultados.jpg), [árvore vazia](evidencias/estado-vazio.txt), [busca por número](evidencias/busca-numero.txt) |
| B07 | Histórico inicial e carregado | [Estado intermediário](evidencias/historico.txt), [histórico carregado](evidencias/historico-carregado.txt), R8 |
| B08 | Formulário por peça sem envio | [Desktop](evidencias/07-busca-peca.jpg), [árvore](evidencias/busca-peca.txt), [mobile](evidencias/08-peca-mobile.jpg) |
| B09 | Reabertura pelo histórico com override solicitado de 390 × 844 | [Resultado mobile](evidencias/09-resultados-mobile.jpg) |
| B10 | Filtros mobile após a transição | [Painel mobile](evidencias/10-filtros-mobile.jpg), [árvore](evidencias/filtros-mobile.txt) |
| B11 | Retorno ao tema, filtros padrão e viewport original | [Estado final](evidencias/11-estado-final.jpg) |

As capturas pertencem à sessão da Jusfy e ilustram o comportamento do concorrente. O override mobile solicitado foi 390 × 844; as imagens exportadas têm 390 × 843. Não são screenshots de uma implementação nova do Lume. Os textos de resultados são os julgados devolvidos pelo serviço; não são pareceres jurídicos produzidos nesta investigação.

## Perguntas e cobertura da primeira rodada

A tabela registra o estado ao fim da observação inicial. A [segunda rodada](evidencias-rodada-2.md) recuperou o frontend e atualizou as respostas sobre tipos, citação, histórico e transporte do documento. O [ensaio por peça](ensaio-documento.md) confirmou upload e recomendação com um PDF sintético.

| Pergunta | Estado | Evidência e limite |
| --- | --- | --- |
| Como entrar, buscar tema e consultar resultados? | Respondida na amostra | B01/B03, R0 |
| Como o número de processo é tratado? | Parcial | Um número CNJ conhecido retornou o registro esperado, B06/R7; outras formas não testadas |
| Como filtros e paginação alteram a rede? | Respondida nos cenários exercitados | R1/R3/R4/R5 |
| Qual é o mapeamento de todos os tipos da UI? | Parcial | Acórdãos confirmado; grupos Decisões/Sentenças não exercitados; R2 mostra onze tipos internos |
| Quais datas controlam período e ordem? | Parcial | Parâmetros confirmados; campo efetivo, limites inclusivos e nulos não estabelecidos |
| Ementa e inteiro teor são o mesmo material? | Respondida na UI observada | Ementa recebida; inteiro teor é link externo, B04; disponibilidade externa não testada |
| Qual texto Copiar ementa entrega? | Em aberto | Controle observado, clipboard não acionado |
| Como histórico aparece e reabre? | Parcial | B07/B09/R8; isolamento entre contas e Ver mais não testados |
| Como funciona a busca por peça até o resultado? | Parcial | Formulário e limite anunciado observados; envio, contrato e resultado não exercitados |
| Quais são carregamento, vazio e erro? | Parcial | Carregamento e vazio observados; erro externo não provocado |
| Qual é o comportamento mobile/teclado? | Parcial | 390 × 844, Enter e Escape no seletor; auditoria de acessibilidade completa não feita |
| Qual é a origem, atualização e qualidade do corpus? | Em aberto | Contagens e códigos reportados não revelam ingestão, proveniência completa ou deduplicação |
| Qual é o stack interno e o ranking? | Em aberto | Origens e contratos conhecidos; bundles e backend não analisados |

## Próximas observações úteis

Para fechar as lacunas runtime, falta conferir consumo efetivo, cópia de ementa e um link oficial, selecionar os grupos de tipos restantes e comparar datas no limite do intervalo. O envio sintético foi concluído na continuação após resolver o acesso da extensão. Uma rodada separada pode observar um erro controlado e o isolamento de histórico com contas de teste autorizadas.

Esses passos não foram executados nem convertidos em endpoints presumidos. A [proposta para o Lume](plano.md) define escolhas próprias onde a observação da Jusfy é insuficiente.
