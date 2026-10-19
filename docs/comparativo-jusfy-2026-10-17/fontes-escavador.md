# Escavador API para descoberta por OAB e acompanhamento

Pesquisa documental em 17/10/2026. Escopo limitado às páginas oficiais públicas do Escavador Business e do suporte da API. Não houve criação de conta, consulta com OAB/CNJ real, consumo de créditos ou contato comercial. Não foram usados preços da assinatura do site para consumidor.

## Conclusão para o Lume

O Escavador tem os componentes necessários, mas a implementação precisa separar a importação inicial da carteira, a descoberta de processos futuros e o acompanhamento de cada CNJ. São operações diferentes, com custos que não podem ser somados como se fossem uma única busca por OAB.

A recomendação de engenharia é usar a listagem v2 para importar a carteira já indexada, avaliar o monitoramento estruturado por OAB da v1 para tribunais prioritários e cadastrar cada processo escolhido no monitoramento por CNJ da v2. Essa combinação depende de homologação e da tabela comercial da conta. A pesquisa pública confirma os contratos técnicos; não confirma preços unitários atuais.

## Operações e diferenças

| Necessidade | Contrato documentado | O que entrega e o que não resolve |
| --- | --- | --- |
| Importar carteira já indexada | `GET /api/v2/advogado/processos` | OAB/UF na base do Escavador. Não dispara uma pesquisa nova em todos os tribunais. |
| Pesquisar uma OAB no tribunal | `POST /api/v1/tribunal/{origem}/busca-por-oab/async` | Pesquisa pontual diretamente no tribunal escolhido, com resultado assíncrono. Não mantém acompanhamento contínuo. |
| Descobrir processos futuros por OAB | `POST /api/v1/monitoramentos-tribunal` com `tipo=NUMDOC` | OAB em `valor`, `estado_oab` e `tribunal`. Acompanha novos processos relacionados ao documento. |
| Receber andamentos de um processo | `POST /api/v2/monitoramentos/processos` | Acompanha o CNJ e envia movimentações/publicações. Descobrir outro CNJ é uma operação separada. |
| Monitorar termo na base | `POST /api/v2/monitoramentos/novos-processos` | Busca termos em capas/envolvidos. A documentação não oferece campos OAB/UF estruturados nessa rota. |
| Recuperar processos citados em diários | `GET /api/v1/oab/{estado}/{numero}/processos` | Índice extraído de publicações. A própria documentação diz que pode não trazer toda a carteira. |

As linhas acima são detalhadas e citadas nas seções seguintes. Os nomes `pesquisaOAB`, `monitorarOAB` e `monitorarCNJ` não foram confirmados como códigos oficiais de produtos na documentação pública lida. Devem ser tratados como rótulos internos, até verificar o catálogo da conta.

### Carteira da base v2

`GET /api/v2/advogado/processos` recebe `oab_estado`, `oab_numero` e, opcionalmente, `oab_tipo`. Os tipos incluem advogado, suplementar, estagiário e consultor estrangeiro. `limit` permite 20, 50 ou 100 processos por página. Há filtros por tribunais, datas de início e status. O status ativo/inativo é uma classificação de IA baseada na última versão disponível. O retorno inclui `advogado_encontrado`, quantidade de processos e itens. [Documentação da consulta v2](https://api.escavador.com/v2/docs/consulta-de-processos#processos-de-um-advogado-por-oab).

O artigo oficial descreve a busca por OAB como consulta à base do Escavador. Portanto, é uma boa primeira importação, mas a resposta não comprova atualização naquele instante nem cobertura completa. [Explicação oficial das rotas v2](https://suporte-api.escavador.com/hc/pt-br/articles/16486878217883-Novas-rotas-de-busca-na-API-v2).

O exemplo da listagem já inclui capa, envolvidos, fontes e datas de verificação por CNJ, mas não o histórico das movimentações. O `links.next` usa cursor. Pode-se preencher a carteira sem outro GET de capa por item. O histórico deve ser carregado separadamente, de preferência sob demanda. Essa economia é uma inferência de implementação a partir do payload documentado. [Exemplo de retorno OAB v2](https://api.escavador.com/v2/docs/consulta-de-processos#processos-de-um-advogado-por-oab).

### Busca pontual diretamente no tribunal

Na v1, a rota assíncrona exige `origem`, `numero_oab` e `estado_oab`. `send_callback=1` pede o resultado por webhook. A resposta inicial traz ID, estado pendente e `link_api` do resultado. `permitir_parcial=1` aceita sucesso em parte dos sistemas do tribunal; o padrão é zero. O tempo depende do tribunal e de CAPTCHA. A rota v1 de processos provenientes de diários é outra consulta, com paginação por `page` e cobertura expressamente incompleta. [Documentação de processos v1](https://api.escavador.com/v1/docs/processos#pesquisar-processos-no-site-do-tribunal-por-oab-assncrono).

Trecho documental: "não é garantido vir todos os processos da OAB informada". O trecho se refere à rota de diários, não a uma garantia inversa sobre as outras rotas. [Rota de diários por OAB](https://api.escavador.com/v1/docs/processos#buscar-processos-dos-dirios-oficiais-por-oab).

### Descoberta contínua por OAB

`POST /api/v1/monitoramentos-tribunal` permite `tipo=NUMDOC`, que aceita CPF, CNPJ ou OAB. Para OAB, são necessários `estado_oab`, número em `valor` e tribunal. O objetivo é encontrar novos processos. O evento correspondente é `novo_processo_envolvido`. A frequência pode ser `DIARIA`, de segunda a sexta, ou `SEMANAL`, uma vez na semana em dia escolhido pelo Escavador. O padrão é diário. A documentação distingue esse monitoramento de `UNICO`, que procura novos andamentos do CNJ já conhecido. [Monitoramento de tribunal v1](https://api.escavador.com/v1/docs/monitoramento-no-site-do-tribunal#registrar-novo-monitoramento).

Trecho documental: "O monitoramento vai procurar processos novos relacionados a esse documento". [Mesma documentação](https://api.escavador.com/v1/docs/monitoramento-no-site-do-tribunal#registrar-novo-monitoramento).

### Acompanhamento contínuo por CNJ

`POST /api/v2/monitoramentos/processos` exige `numero`, permite tribunal alternativo e frequência diária ou semanal. A busca diária ocorre de segunda a sexta. `documentos_publicos=1` adiciona captura de documentos. O monitor começa pendente, passa a encontrado quando o robô localiza o processo e vira não encontrado se falhar na localização. A documentação informa que não cobra o processo não encontrado. Ela lista eventos de movimentação, documento, verificação sem novidade e localização. Criar o recurso aparece como grátis na documentação, mas isso não comprova gratuidade das capturas recorrentes. [Monitoramento por CNJ v2](https://api.escavador.com/v2/docs/monitoramento-de-processos).

Trecho documental: "Se o processo não for encontrado, o status será atualizado para NAO_ENCONTRADO e não haverá cobrança". [Mesma documentação](https://api.escavador.com/v2/docs/monitoramento-de-processos).

### Monitoramento de termo v2

O monitoramento v2 de novos processos recebe `termo`, até duas variações, condições auxiliares e tribunais opcionais. Sem filtro de tribunais, pesquisa todos. O limite padrão é de 10.000 novos resultados mensais; ao atingi-lo, interrompe a captura até o mês seguinte. Aumentar o limite tem custo adicional. A página cita nome, CPF/CNPJ e termo genérico, sem um contrato específico de OAB/UF. Usá-la como substituta da descoberta estruturada por OAB exigiria comprovar o formato e a precisão do vínculo. [Monitoramento de novos processos v2](https://api.escavador.com/v2/docs/monitoramento-de-novos-processos).

## Cobertura e acesso restrito

O catálogo v1 `GET /api/v1/tribunal/origens` informa separadamente `busca_oab`, `busca_processo`, documentos e certificado. `busca_oab` indica disponibilidade de busca e monitoramento por OAB. Logo, cobertura nacional de dados não significa OAB pesquisável em todos os tribunais. Os exemplos de resposta são ilustrativos e não constituem inventário operacional atual. O Lume deve ler o catálogo autenticado e registrar disponibilidade por fonte antes de anunciar cobertura. [Catálogo v1](https://api.escavador.com/v1/docs/tribunais-e-orgaos-administrativos).

A v2 também oferece `GET /api/v2/tribunais/sistemas` com filtros de tribunal, certificado e 2FA. Essa lista ajuda no diagnóstico de credenciais, mas não substitui o indicador de OAB da v1. [Sistemas v2](https://api.escavador.com/v2/docs/tribunais).

Autos completos/restritos exigem atualização com `autos=1` e certificado ou usuário/senha. A documentação declara ausência de suporte a autos com a combinação usuário/senha mais 2FA/MFA. Não se pode prometer que fornecer a OAB libera segredo de justiça. O fornecedor também permite escolher `certificado_id`; sem ele, pode selecionar certificado da conta. Isso exige atenção em uma integração que atende vários escritórios. [Atualização e autos v2](https://api.escavador.com/v2/docs/atualizacao-de-processos).

O suporte esclarece que o titular do e-CPF deve ser advogado com CPF previamente cadastrado no tribunal. Credencial válida e habilitação no tribunal continuam necessárias. [Acesso a autos com certificado](https://suporte-api.escavador.com/hc/pt-br/articles/30114576118555-Acessando-os-Autos-de-Processos-via-API-v2-com-Certificado-Digital).

Essa limitação não significa ausência de qualquer suporte a MFA. Outro guia oficial permite vincular TOTP do tribunal ao certificado digital, com cadastro do QR Code e confirmação do código no painel. Ele cita sistemas EPROC. A viabilidade deve ser avaliada pela combinação de tribunal, sistema e método de autenticação. [Configuração MFA para certificado](https://suporte-api.escavador.com/hc/pt-br/articles/39344638701211-Como-obter-o-QR-Code-para-Autentica%C3%A7%C3%A3o-Multifator-MFA-e-cadastrar-no-Escavador).

## Webhooks, limites e recuperação

A documentação geral exige PAT Bearer exclusivamente no servidor. O limite por minuto depende do contrato/configuração e é compartilhado pela conta, inclusive entre tokens. Excesso retorna 429 com espera informada. Webhooks usam URL cadastrada no painel e token em `Authorization`. O custo da requisição aparece em centavos no header `Creditos-Utilizados`. A paginação deve seguir os links/cursor da resposta, com persistência do progresso e deduplicação. Não foi confirmado um limite numérico padrão atual de requisições por minuto. [Introdução v2](https://api.escavador.com/v2/docs/index).

Os exemplos v2 incluem `uuid` para os callbacks. `nova_movimentacao` distingue `ANDAMENTO` de `PUBLICACAO` em `movimentacao.tipo`. Isso permite preservar a origem no Lume e evitar que uma publicação seja apresentada como andamento de tribunal. [Eventos v2](https://api.escavador.com/v2/docs/callbacks).

A documentação v1 prevê 11 tentativas de entrega no total, com intervalos exponenciais de `2^n` minutos, além de listar/reenviar callbacks. Essa política não foi confirmada como compromisso da v2. [Callbacks v1](https://api.escavador.com/v1/docs/callbacks). A integração deve responder após persistir o evento, processar em fila e ter reconciliação periódica. Esta última frase é uma recomendação de arquitetura, não uma declaração do fornecedor.

## Custos confirmados, desconhecidos e exemplos

Os preços efetivos ficam em [Serviços e preços](https://api.escavador.com/servicos), que redirecionou para login durante esta pesquisa. O [artigo oficial de cobrança](https://suporte-api.escavador.com/hc/pt-br/articles/13615780917531-Como-funciona-a-cobran%C3%A7a-na-API) manda consultar essa página e informa negociação para grande volume. Não houve acesso ao catálogo da conta.

| Item de orçamento | Situação em 17/10/2026 |
| --- | --- |
| Preço real da primeira listagem OAB v2 | Desconhecido |
| Valor real por bloco adicional de processos v2 | Desconhecido |
| Busca OAB pontual por tribunal v1 | Desconhecido, incluindo cobrança de falha e resultado vazio |
| Monitoramento recorrente OAB por tribunal | Desconhecido, incluindo unidade mensal ou por execução |
| Monitoramento recorrente de CNJ diário/semanal | Desconhecido, incluindo unidade e proporcionalidade |
| Leitura de capa, movimentações e atualização avulsa | Desconhecido |
| Documentos públicos e autos restritos | Desconhecido |
| Recarga mínima ou compromisso mínimo mensal | Valor desconhecido |
| Créditos pré-pagos | Validade padrão confirmada de 90 dias |

O suporte oferece pré-pago e pós-pago negociado em contrato. [Contratação da API](https://suporte-api.escavador.com/hc/pt-br/articles/14147763285659-Como-contratar-e-come%C3%A7ar-a-usar-a-API-do-Escavador). A recarga tem um piso, sem valor textual publicado no artigo atual, e renova a validade do saldo anterior junto à nova recarga. [Compra e validade de créditos](https://suporte-api.escavador.com/hc/pt-br/articles/11463230719259-Como-comprar-cr%C3%A9ditos-na-API).

### A listagem OAB é cobrada por blocos acessados

A primeira consulta cobre 200 processos acessados; cada bloco adicional de 200 tem tarifa reduzida. Página técnica não equivale a bloco comercial. Repetição idêntica tem cobrança reduzida; mudar parâmetro gera nova pesquisa. O artigo alterna mesmo dia e 24 horas, exigindo confirmação da janela. [Tarifação OAB v2](https://suporte-api.escavador.com/hc/pt-br/articles/49180507067163-Entendendo-a-Cobran%C3%A7a-na-API-v2-Listar-Processos-por-Pessoa-ou-Advogado-OAB).

Os R$ 4,50 iniciais mais R$ 0,05 por bloco são hipotéticos, introduzidos por "Assim, supondo um valor de consulta". Para 430 itens, o exemplo soma R$ 4,60. [Mesma fonte](https://suporte-api.escavador.com/hc/pt-br/articles/49180507067163-Entendendo-a-Cobran%C3%A7a-na-API-v2-Listar-Processos-por-Pessoa-ou-Advogado-OAB).

O artigo de consultas CNJ descreve cobrança da diferença entre serviços de capa, movimentações, documentos e atualização usados no mesmo processo em 24 horas. Os números R$ 0,10, R$ 0,15 e R$ 0,20 são explicitamente hipotéticos. Não se deve transformá-los em tarifa de monitoramento mensal. [Cobrança de processo v2](https://suporte-api.escavador.com/hc/pt-br/articles/27682373298331-Como-funciona-a-cobran%C3%A7a-do-processo-na-v2).

Atualização em lote aceita até 500 processos e cobra por processo com a tarifa unitária, descartando duplicatas de CNJ no lote. O lote retorna progresso, sem o payload processual; a leitura atualizada é outra etapa. Lote economiza orquestração, sem desconto comercial comprovado. [Atualização em lote](https://suporte-api.escavador.com/hc/pt-br/articles/48033244810267-Como-atualizar-m%C3%BAltiplos-processos-de-uma-vez-usando-a-API-do-Escavador).

### Modelo calculável para a cotação

As fórmulas abaixo são propostas do Lume. As letras de preço precisam ser preenchidas com a proposta do fornecedor.

Para uma importação inicial por OAB com `N` itens efetivamente lidos, preço inicial `B` e preço adicional `E` por bloco de 200:

```text
C_importação = B + max(ceil(N / 200) - 1, 0) × E
```

Essa fórmula pressupõe uma primeira consulta e navegação sem reiniciar a pesquisa nem mudar parâmetros. Preço de pesquisa vazia continua pendente.

| Carteira importada | Requisições mínimas com limit=100 | Blocos de 200 | Custo paramétrico |
| --- | --- | --- | --- |
| 164 processos | 2 | 1 | B |
| 430 processos | 5 | 3 | B + 2E |
| 1.000 processos | 10 | 5 | B + 4E |

Para um contrato que cobrar monitoramentos por mês, com `A` OABs, `T` tribunais selecionados por OAB, `P` CNJs distintos e tarifas mensais `M_OAB` e `M_CNJ`:

```text
C_mensal = A × T × M_OAB + P × M_CNJ + consultas extras + documentos + infraestrutura
```

Se o contrato cobrar por execução, substituir cada tarifa mensal pela tarifa por execução multiplicada pelas execuções faturadas. Não assumir que semanal custa exatamente um quinto do diário. Também não assumir isenção em dia sem novidade.

Um escritório com uma OAB, cinco tribunais e 164 CNJs teria `5 × M_OAB + 164 × M_CNJ`, antes dos extras. Dez escritórios equivalentes teriam 50 monitores OAB/tribunal e até 1.640 CNJs, antes de eventual deduplicação autorizada no contrato. Cada R$ 0,10 no preço mensal por CNJ altera esses cenários em R$ 16,40 e R$ 164,00, respectivamente. Isso é análise de sensibilidade, não preço observado.

## Itens a fechar na homologação e contratação

1. Obter a tabela autenticada para cada operação, com unidade de cobrança, cobrança de erro/resultado vazio, pró-rata e mínimos.
2. Confirmar se assinatura OAB também entrega a carteira histórica ou apenas descobertas posteriores ao cadastro. Manter a importação inicial separada até obter essa resposta.
3. Confirmar quantos monitores OAB são necessários por inscrição/tribunal e cobertura real dos tribunais usados pelo piloto.
4. Validar eventuais limites de processos por consulta no tribunal, resultado parcial, duração esperada e janela de atualização.
5. Confirmar se criar monitor CNJ inclui a captura inicial ou se exige atualização e leitura adicionais.
6. Confirmar política de retenção, armazenamento, apresentação e reuso dos dados no Lume, inclusive CNJ compartilhado entre escritórios.
7. Confirmar recorrência e recuperação de webhook na v2, reenvio, ordenação, validade dos IDs e custos de consultas de reconciliação.
8. Validar credenciais restritas por escritório, limites de 2FA e certificado. Não habilitar autos em uma conta compartilhada sem escopo de credencial comprovado.

O trabalho desta pesquisa termina na documentação pública. Preços atuais, inventário operacional autenticado, latência real e cobertura com dados autorizados permanecem pendentes.
