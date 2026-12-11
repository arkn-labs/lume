# PJe do TJPE: andamentos e autos na Justisia

Aberto em 11/12/2026. Primeiro tribunal da integração com o PJe. Escopo decidido: andamentos e autos (documentos) dos processos do escritório no TJPE, com suporte a certificado A1 do advogado se a consulta sem credencial não bastar. Peticionamento, ciência de intimação e cálculo de prazo continuam fora.

## O que a descoberta encontrou

Fonte: [página de acesso automatizado do TJPE](https://portal.tjpe.jus.br/web/transparencia/tic/dados-abertos), lida em 11/12/2026, e o contrato baixado no mesmo dia.

| Ponto | Achado | Situação |
| --- | --- | --- |
| Endpoints | `https://pjemni.app.tjpe.jus.br/1g/servico-intercomunicacao-2.2.2` e o equivalente em `/2g/` | Documentado pelo tribunal |
| Versão | MNI 2.2.2, SOAP document/literal | Contrato fixado em [`db/sources/contracts/tjpe-pje-mni-2.2.2`](../apps/web/db/sources/contracts/tjpe-pje-mni-2.2.2/SHA256SUMS) |
| Operações | O WSDL só vincula `consultarProcesso` | Verificado no WSDL |
| Entrada | `numeroProcesso`, `dataReferencia`, `movimentos`, e um entre `incluirCabecalho`, `incluirDocumentos` ou lista de `documento` | Verificado no XSD |
| Credencial | `idConsultante` e `senhaConsultante` estão comentados no XSD servido | Verificado no XSD; comportamento real não testado |
| Saída | `dadosBasicos`, `movimento[]` com data, código nacional ou local e documentos vinculados, `documento[]` com `conteudo` em base64, `mimetype`, `hash` e `nivelSigilo` | Verificado no XSD |
| Elegibilidade, limites, uso comercial, cache, IA | A página não informa | Não esclarecido |

Consequências:

- Esse endpoint não tem operação que produza ciência ou protocolo. `consultarProcesso` entra como `neutral_query`.
- A consulta é por número CNJ. Não há busca por OAB aqui: a lista de processos vem do que o escritório já vinculou e dos CNJs que o DJEN traz.
- Sem credencial, o esperado é receber só o que o sigilo permite. Se os autos de processo público vêm ou não por esse caminho é a primeira coisa a medir.
- O caminho autenticado do PJe (login do advogado, hoje atrás do SSO da PDPJ com segundo fator desde 03/11/2025) não está documentado pelo TJPE para sistemas externos. É onde o A1 entraria, e depende de resposta da SETIC.

## Primeiro contato real (11/12/2026)

Duas requisições de `consultarProcesso` no 1º grau, sem credencial, sobre um processo público (`nivelSigilo` 0) achado pelo DJEN a partir da OAB do escritório piloto. As respostas brutas não foram para o repositório.

| Pedido | Resposta |
| --- | --- |
| Capa e movimentos | HTTP 200 em 1,3 s, 11 KB. `multipart/related` com XOP (uma parte só). Capa completa e 26 movimentos. |
| `incluirDocumentos` | HTTP 200 em 2,1 s, 4 KB. Capa reduzida e nenhum documento, embora 12 movimentos apontem documento vinculado e a capa declare 3,8 MB de autos. |

O que isso fixa:

- **Andamentos saem sem credencial.** Cada movimento traz `dataHora`, `identificadorMovimento`, `codigoNacional` da TPU e complementos em texto. Não traz a descrição do movimento: o rótulo vem do catálogo TPU.
- **Autos não saem sem credencial.** A listagem veio vazia e uma terceira requisição, pedindo um documento pelo identificador que o movimento informa, devolveu só a capa (HTTP 200, 4 KB, nenhum documento).
- **Processo de família responde como inexistente.** Uma quarta requisição, sobre uma ação de alimentos que o DJEN mostra em tramitação no 1º grau, devolveu HTTP 200 com `sucesso` falso e a mensagem "Processo de número … não encontrado!". O tribunal não distingue segredo de justiça de número inexistente, então essa resposta vira `not_found_in_source` e nunca "o processo não existe". Um só processo de família foi testado.
- **A resposta é MTOM/XOP** mesmo sem anexos. O cliente precisa ler `multipart/related` antes do XML.
- **A capa anônima traz dados pessoais das partes**: CPF, nome da mãe, data de nascimento, título de eleitor e endereço. O conector deve normalizar só nome e polo das partes e o advogado com sua OAB, e o snapshot bruto precisa de regra própria de guarda.
- **A resposta marca `intimacaoPendente` por parte.** Tratar como dado informativo; não é a intimação.

## Frente 1: conector MNI de consulta

**Situação anterior.** `connectorFor` recusa `mni` com `unsupported`. O coletor só executa `listChanges` e só ingere publicações. `judicial_movement` existe sem produtor.

**Feito.**

- Contrato fixado com hash. Fichas [`tjpe-pje-1g.json`](../apps/web/db/sources/tjpe-pje-1g.json) e [`tjpe-pje-2g.json`](../apps/web/db/sources/tjpe-pje-2g.json) com as cinco permissões em `nao_esclarecido`.
- Amostras sanitizadas da resposta real em `apps/web/tests/fixtures/judicial/` (`mni-tjpe-processo.xml`, `mni-tjpe-sem-documentos.xml`, `mni-tjpe-nao-encontrado.xml`), com partes e documentos pessoais trocados por valores fictícios.
- Adaptador [`connectors/mni.ts`](../apps/web/src/lib/judicial/connectors/mni.ts), registrado em `connectorFor`: monta o envelope de `consultarProcesso`, lê a resposta em `multipart/related` (XOP) ou `text/xml`, e tem `lookupCase` e `normalize` puro para `NormalizedCase` e movimentos. Das partes saem só nome e polo; dos advogados, nome e OAB. O transporte passou a aceitar corpo SOAP e `multipart/related`. Testado só com fixtures em `apps/web/tests/judicial-mni.test.ts`; nenhuma fonte foi ligada.
- Coletor: `runJob` executa `lookupCase` com os mesmos bloqueios da coleta de publicações (fonte habilitada, permissões de consulta e de armazenamento, posse da tarefa, autorização da assinatura e orçamento de requisições). O número consultado vem do vínculo confirmado, nunca do pedido gravado na tarefa.
- Gravação em [`repositories/movements.ts`](../apps/web/src/lib/judicial/repositories/movements.ts), numa transação só: snapshot, capa em `judicial_source_record` e andamentos em `judicial_movement`, sem duplicar em nova passagem. A migração `0153` acrescenta as colunas da capa (classe, assuntos, órgão julgador, ajuizamento, sigilo, valor da causa, partes, advogados, fuso e última coleta) e, no andamento, os documentos vinculados e o sigilo.
- Coleta incremental: a partir da segunda consulta, `dataReferencia` é o andamento mais novo já gravado menos dois dias, na hora local do tribunal. A primeira consulta pede o histórico inteiro.
- Histórico e novidade: a primeira coleta de um processo grava os andamentos sem avisar ninguém. As seguintes geram um evento `new_movement` na caixa e uma notificação `judicial.movement.new` para quem acompanha o caso.
- Agendador: a assinatura `case` enfileira uma consulta por vínculo confirmado a cada 6 horas, e espera sem enfileirar enquanto as permissões da fonte não estiverem esclarecidas.
- Confirmar um vínculo numa fonte de acompanhamento cria ou reativa a assinatura `case` em nome de quem confirmou. "Atualizar" enfileira `lookupCase` nessas fontes e continua enfileirando `listChanges` nas de publicação. A escolha vem do que o conector declara em `describeCapabilities`.
- Leitura: capacidade `k5_judicial_list_movements` e rota `GET /api/judicial/movements`, com os andamentos do mais recente para o mais antigo e a capa de cada vínculo. O agente só recebe o que a fonte liberar para IA.
- Testes: minimização e fuso sem banco em `apps/web/tests/judicial-mni.test.ts`; o caminho com banco em `apps/web/tests/judicial-movements.test.ts`, executado em 11/12/2026 contra PostgreSQL temporário (9 de 9; a suíte judicial inteira, 114 de 115, com a única falha num teste do Cofre que já estava na `main`).
- Tela: em "Processos vinculados" do caso, cada vínculo confirmado numa fonte de acompanhamento mostra a capa (partes, órgão julgador e ajuizamento) e os andamentos em [`judicial-case-movements.tsx`](../apps/web/src/components/judicial-case-movements.tsx), lidos de `k5_judicial_list_movements` de oito em oito, com "Consultado em" e o "Atualizar" que o painel já tinha. Quando a última coleta termina em `not_found_in_source`, a tela diz que a consulta pública do tribunal não mostra o processo e que ele pode tramitar em segredo de justiça. A fonte passou a informar `tracksMovements` em `k5_judicial_list_sources`, para a tela não decidir pelo tipo da fonte. As regras de data, partes e estado estão em [`movement-display.ts`](../apps/web/src/lib/judicial/movement-display.ts), testadas em `apps/web/tests/movement-display.test.ts`. Falta conferir a tela no navegador.

**Pendente.**

1. Rótulo dos andamentos: a fonte manda o código da TPU e os complementos, não a descrição do movimento. Falta o catálogo.
2. Prazo de retenção dos snapshots, agora minimizados.
3. Fuso dos demais tribunais, à medida que entrarem: só o TJPE está mapeado.

## Frente 2: autos

**Situação anterior.** `fetchDocument` está declarado com efeito `unknown` e fora do worker.

**Pendente.**

1. Obter acesso autenticado: sem credencial, nem a listagem nem o pedido por identificador devolvem documento (Frente 3).
2. Listar os documentos do processo sem baixar o conteúdo; baixar sob demanda, um a um, para o Drive do caso.
3. Conferir o `hash` declarado, registrar `nivelSigilo` e recusar o que a fonte marcar como restrito.

## Frente 3: certificado A1 do advogado

A listagem anônima de documentos veio vazia, então esta frente é o caminho provável para os autos.

**Pendente.**

1. Perguntar à SETIC qual endpoint autenticado atende sistemas externos, se aceita certificado cliente e se o segundo fator se aplica.
2. Guarda do A1: arquivo `.pfx` e senha cifrados por escritório, uso só no processador judicial, nunca no navegador nem em log, com revogação imediata e registro de cada uso na auditoria.
3. `authKind: delegated_lawyer` na ficha e conexão por advogado, com validade do certificado acompanhada.
4. 2º grau: a ficha existe, mas nenhuma consulta foi testada e a fonte não foi registrada em produção.
5. No navegador ficaram sem conferência os estados de falha genérica, erro ao carregar e fonte inativa; eles têm teste de unidade.

**Verificação no navegador (11/12/2026).** Instância isolada com a fonte do 1º grau ligada de verdade, em 1440 px e 360 px: vincular e confirmar pela tela, "ainda não consultado", "Consultando o tribunal…", coleta real de um processo público (26 andamentos, capa, horário local do tribunal), "Ver andamentos anteriores" com o foco no primeiro item novo, e um processo de família real no estado "a consulta pública do tribunal não mostra este processo", com a assinatura suspensa. Sem rolagem horizontal em 360 px. No banco da instância: nenhum snapshot com CPF, filiação, nascimento, endereço ou prioridade. A verificação levou a três correções: a ficha era recusada no registro por `contractVersion` acima de 80 caracteres; o seletor de fonte mostrava duas opções iguais para o TJPE e agora diz o grau; e a consulta recorrente que vence até 30 minutos depois de outra coleta do mesmo processo termina sem consultar o tribunal.

## Decisões

- 11/12/2026: começar pelo TJPE, por andamentos e autos; A1 do advogado é aceito se necessário.
- O endpoint público entra primeiro porque é o único que o tribunal documenta e não tem operação com efeito processual.
- Nenhuma fonte é ligada com `--live` enquanto houver permissão não esclarecida, como no [runbook](Refinos-MVP/runbook-habilitacao-fonte.md).
- 11/12/2026: o snapshot é guardado minimizado. Antes de sair do conector, o envelope perde CPF, nome da mãe, data de nascimento, título de eleitor, endereços e os rótulos de prioridade (saúde e idade). De cada parte ficam nome e tipo de pessoa; de cada advogado, nome, OAB, tipo de representante e intimação. Dentro de um polo, elemento desconhecido é descartado. O envelope minimizado normaliza igual ao original, então o snapshot continua relível. Resposta com erro que não seja XML não é guardada.
- 11/12/2026: o fuso vem de um mapa explícito por tribunal (`TJPE` → `America/Recife`) em `normalization/dates.ts`. O instante é gravado em UTC com o nome do fuso ao lado. Tribunal sem fuso mapeado tem a gravação recusada com erro que não se repete, em vez de receber -03:00 por suposição.
- 11/12/2026: processo em segredo de justiça ou não encontrado encerra a coleta sem nova tentativa e sem registro de erro operacional. A tarefa guarda o código `not_found_in_source` e a mensagem, a assinatura do vínculo é suspensa com esse motivo e nenhum evento de falha vai para a caixa. "Atualizar" pode tentar de novo; se a consulta passar a responder, a assinatura volta sozinha.
- 11/12/2026: um evento por coleta e por vínculo, não um por andamento. O resumo traz a quantidade e o texto do andamento mais recente. A primeira coleta não gera evento.
- 11/12/2026: a capa é uma por escritório, fonte e número de processo. Dois casos do mesmo escritório vinculados ao mesmo processo leem os mesmos andamentos.
- 11/12/2026: consulta e armazenamento marcados como permitidos pelo responsável pelo produto, com base na publicação do serviço pelo tribunal; documentos, exibição a terceiros e envio a IA ficam restritos até resposta da SETIC. A migração `0154` registra o 1º grau já habilitado em produção, como foi feito com o DJEN. A tela diz ao advogado, em uma frase, o que a consulta ainda não traz.

## Em aberto

- Enviar o [pedido à SETIC](pedido-setic-tjpe-mni.md), já redigido. O envio depende de autorização específica.
- TRT6, TRF5 e TRE-PE ficam para depois do piloto no TJPE.
