# APIs de descoberta por OAB e acompanhamento processual

Pesquisa em fontes oficiais consultadas em 17/10/2026. Este levantamento compara Judit, Jusbrasil Soluções e TrackJud. Não realizou consultas pagas, cadastro, compra, contato comercial ou testes de infraestrutura. As capacidades abaixo são documentadas pelos fornecedores, sem homologação de cobertura ou qualidade no Lume.

## Recomendação para a decisão

Judit e Jusbrasil documentam as três operações necessárias ao produto: descoberta histórica por OAB, descoberta contínua de novos processos e acompanhamento de movimentos por CNJ. A implementação deve tratá-las como serviços separados. Encontrar processos na carteira não significa que cada CNJ já está contratado para acompanhamento. A primeira escolha deve depender da cobertura dos tribunais dos clientes e da cotação do custo conjunto, não apenas do preço da busca inicial. Os fluxos que sustentam essa conclusão estão descritos nas seções seguintes.

TrackJud merece uma avaliação para descoberta inicial em tribunais atendidos, pois tem compra pequena de créditos. Sua cobrança por verificação e blocos de dez processos pode ficar cara para carteiras grandes. A documentação comercial também apresenta divergências de cobertura entre páginas. Por isso, não é a recomendação principal para acompanhamento nacional de um SaaS jurídico.

## Judit

### Descoberta e acompanhamento

- `POST https://lawsuits.production.judit.io/lawsuits` consulta o datalake de forma síncrona. O exemplo oficial para OAB usa `search.search_type = "oab"` e `search.search_key = "99999RJ"`. Essa busca retorna o que já está indexado, sem visitar o tribunal naquele momento. Não confundir resultado imediato com coleta atual. [Hot Storage](https://docs.judit.io/cache-judit/hotstorage)
- A modalidade histórica assíncrona tem versão em base e versão on-demand que consulta tribunais. O fornecedor diferencia preço e atualidade entre essas modalidades. [Visão geral](https://docs.judit.io/introduction/introduction)
- `POST https://tracking.production.judit.io/tracking` com `search_type: "oab"` cadastra a detecção de novos processos. `recurrence` define o intervalo em dias. A primeira execução ocorre nas 24 horas seguintes, e os monitoramentos de novas ações são on-demand. Esse serviço descobre processos; não substitui a busca histórica de entrada. [Novas ações por documento](https://docs.judit.io/tracking/tracking-document)
- O mesmo endpoint com `search_type: "lawsuit_cnj"` acompanha mudanças de um processo conhecido. Aceita `recurrence`, `callback_url`, anexos opcionais e filtros de termos de movimento. Há consulta de estado, pausa, reativação e exclusão. [Monitoramento processual](https://docs.judit.io/tracking/tracking)
- O produto DJEN é outro tipo de coleta. Não deve ser usado como sinônimo de todos os movimentos que aparecem no sistema do tribunal. [Monitoramento do Diário Oficial](https://docs.judit.io/tracking/tracking-communication)

### Paginação, entrega e limites

A documentação geral usa `page` e `page_size`, com máximo de 1.000 itens por requisição. O adaptador precisa seguir o contrato específico de cada rota; a página Hot Storage consultada não esclarece seu mecanismo para carteiras que excedam uma resposta. Essa lacuna deve ser resolvida antes de implementar importação sem limite. [Paginação](https://docs.judit.io/essentialConcepts/pagination)

O limite global documentado é de 180 requisições por minuto por chave. O Lume deve dividir a fila entre escritórios sem multiplicar esse teto por cliente e respeitar HTTP 429 e os cabeçalhos de limite. [Rate limits](https://docs.judit.io/essentialConcepts/rate-limits)

Os callbacks trazem `callback_id`. A documentação pede deduplicação por esse identificador, resposta em menos de dez segundos e processamento assíncrono. Pode haver várias entregas por `request_id`, inclusive uma versão de cache seguida da atual. O término do fluxo pode vir como `application_info` com código `600`. Há retentativas com backoff, mas a documentação alerta para perda de eventos após indisponibilidade longa. A origem é validada por HTTPS e IPs informados pelo suporte; não encontrei promessa de assinatura HMAC nessa página. [Webhooks](https://docs.judit.io/webhook/callbacks)

### Preço público e condições

Referência da faixa anual pós-paga de R$ 1.000/mês. [Tabela da API](https://judit.io/planos-api/)

| Operação | Valor publicado | Unidade apresentada |
| --- | ---: | --- |
| Histórica no datalake | R$ 1,50 | A cada 1.000 processos retornados |
| Histórica on-demand | R$ 6,00 | A cada 1.000 processos retornados |
| Consulta por CNJ | R$ 0,25 | Transação |
| Monitoramento processual | R$ 1,50 | Transação, atualização diária durante o mês |
| Novas ações por OAB | R$ 15,00 + R$ 0,25 por processo capturado | Transação do monitor e captura |
| DJEN por CNJ | R$ 1,35 | Processo/mês |
| DJEN por entidade/OAB | R$ 1,35 | Bloco de 100 entregas |

A mesma tabela mostra outras faixas anuais e pré-pago com pacotes a partir de R$ 5.000. Não aplicar tarifas anuais a uma compra pré-paga. [Tabela da API](https://judit.io/planos-api/)

O HTML/JavaScript público da calculadora foi lido sem executar consultas da API. O modo anual contém `franquiaValues: [1000,3000,5000,10000,20000,35000]` e `suffix: '/mês'`. A descrição do monitoramento processual é "Atualização diária, mês todo", sua unidade é `por CNJ` e o cálculo soma quantidade multiplicada pelo preço da faixa. Calcula também `excedente = Math.max(0, totalCost - franquiaValue)`. Não há multiplicação do monitoramento por trinta dias. Essa é evidência estática do simulador de consumo mensal, com plano anual de 12 meses. Não é uma garantia contratual de faturamento. [Calculadora oficial](https://judit.io/calculadora-api/)

Simulação condicional, sem novas capturas, usando a leitura mensal do simulador e considerando pagamento de franquia mais excedente. O último exemplo escolhe a menor soma entre as faixas publicadas, sem impor que isso esteja disponível no contrato:

| CNJs acompanhados | OABs para novas ações | Faixa simulada | Consumo calculado | Franquia/consumo a orçar |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 1 | R$ 1.000 | R$ 165,00 | R$ 1.000,00/mês |
| 1.000 | 10 | R$ 1.000 | R$ 1.650,00 | R$ 1.650,00/mês |
| 10.000 | 100 | R$ 10.000 | R$ 10.250,00 | R$ 10.250,00/mês |

São cálculos sobre a [tabela pública](https://judit.io/planos-api/) e o [simulador](https://judit.io/calculadora-api/), não propostas. As tarifas aplicadas são R$ 1,50/CNJ e R$ 15/OAB na faixa inicial; R$ 0,90/CNJ e R$ 12,50/OAB na faixa de R$ 10 mil. Não incluem descoberta histórica, capturas novas, anexos ou outros serviços.

Precisam constar da proposta: mínimo contratado, arredondamento de blocos, se R$ 15 se aplica por OAB/mês, se R$ 1,50 cobre um CNJ/mês, efeito de `recurrence: 7`, cobrança sem mudança, dias úteis ou corridos, reativação, duplicidade entre escritórios, validade dos créditos, excedentes e tributos. A tabela chama os dois monitoramentos de "valor por transação". O simulador apoia estimativa mensal, mas não resolve essas regras. Não reduzir o orçamento diário a um sétimo para uma frequência semanal sem confirmação comercial. Também não encontrei definição de cobrança por leitura de polling nas páginas examinadas.

Há conteúdo oficial que propõe integrar a API a produto vendido pelo cliente. Os termos genéricos da plataforma, contudo, restringem sublicenciamento e uso comercial. A contratação deve definir expressamente o uso da API dentro do Lume e a retenção dos dados. [Exemplo oficial de produto](https://judit.io/blog/apis-dados-juridicos-integracoes/construa-produto-consulta-juridica-sem-programar/), [termos gerais](https://judit.io/termos-de-uso/)

## Jusbrasil Soluções, API Digesto

### Descoberta e acompanhamento

A API tem módulo específico chamado `(API) OAB: Cadastro e monitoramento de processos por advogados`. O fluxo começa com `POST https://op.digesto.com.br/api/monitoramento/oab/acompanhamento/`, enviando nome, número da OAB, UF e `is_active`. A coleta é assíncrona, por múltiplas fontes. A documentação indica receber os dados via webhook e depois consultar os CNJs vinculados. Não pressupor que uma assinatura de pesquisa Jusbrasil comum inclua esse módulo. [Busca por OAB](https://api.jusbrasil.com.br/docs/oab/realizando_a_busca.html)

O webhook de OAB usa evento `18` e agrupa até 10.000 processos de uma OAB por evento. A entrega ocorre quando a capa estiver completa, portanto parte do tempo de importação depende dessa coleta. [Webhook OAB](https://api.jusbrasil.com.br/docs/oab/webhook.html)

As listagens de vínculos usam `page` e `per_page`. É possível consultar uma OAB por ID/correlation ID ou por UF/número, incluindo letra suplementar. O Lume deve preservar essa letra no modelo, em vez de gravar apenas um inteiro. [Vínculos de processos](https://api.jusbrasil.com.br/docs/oab/cnjs_vinculados_oab.html), [gerenciamento de OABs](https://api.jusbrasil.com.br/docs/oab/gerenciamento_oabs.html)

O monitoramento de movimentos usa outra operação, `POST https://op.digesto.com.br/api/monitoramento/proc`, com `numero`, `is_monitored_diario` e `is_monitored_tribunal`. Isso permite contratar/ativar diário e tribunal separadamente. [Cadastro de acompanhamento por CNJ](https://api.jusbrasil.com.br/docs/monitoramento_processos/criando_monitoramento.html)

Movimentos chegam diariamente via webhook. Na primeira entrega de processo recém-monitorado, o padrão inclui os movimentos conhecidos dos últimos 16 dias; recuperar o histórico completo exige ajuste com o fornecedor. Portanto, a tela de processo não deve prometer histórico integral apenas por ativar o acompanhamento. [Movimentações](https://api.jusbrasil.com.br/docs/monitoramento_processos/movimentacoes.html)

A documentação informa consulta ao menos diária aos tribunais, início do acompanhamento de andamentos em até 48 horas e cerca de três dias até o monitoramento de novas distribuições tornar-se efetivo. Esses prazos são diferentes do tempo de resposta HTTP e do tempo de processamento no Lume. [Frequências](https://api.jusbrasil.com.br/docs/referencias/frequencia.html)

### Preço público e condições

A página oficial da API anuncia investimento a partir de R$ 1.000/mês, com faturamento mínimo e cobrança por chamada. O plano Legal anuncia até 2.000 processos ativos com andamentos diários e até 250 novas distribuições com autos. Não interpretar esses limites como franquias cumulativas garantidas por R$ 1.000. A página não apresenta tarifas unitárias nem preço específico do módulo OAB, incluído na oferta sob demanda. É necessária proposta para a combinação OAB, CNJ, diário e autos. [Planos da API](https://conteudo.jusbrasil.com.br/api)

As métricas comerciais de captura não equivalem a garantia de 100% dos processos em tempo real. O SLA documentado promete disponibilidade mensal do endpoint de pelo menos 98%, sob condições e exclusões, e apresenta tempos de captura por tipo de serviço. A contratação pode estabelecer parâmetros diferentes. [SLA](https://api.jusbrasil.com.br/docs/referencias/sla.html)

Não foi localizado teto global de requisições nas páginas examinadas. Cotar limite por chave, concorrência, número de OABs, replay de webhook, histórico completo, volume de eventos e autorização de redistribuição dentro de SaaS. O antigo domínio `op.digesto.com.br` aparece nos exemplos oficiais atuais do Jusbrasil, portanto não tratá-lo como um quarto fornecedor independente.

## TrackJud, API Vigilant

### Adequação ao caso

O endpoint `POST /api/v1/consults` recebe documento e tribunais. O resultado chega por `GET /api/v1/consults/{id}` ou `consult.completed`. Existem `monitor.alert` e `monitor.digest`, com assinatura HMAC-SHA256 no cabeçalho `x-vigilant-signature`. A página de desenvolvedores anuncia fontes estaduais e federais e exclui Justiça do Trabalho. A lista possui fontes ainda marcadas como "em breve". A contagem do título não deve ser interpretada como disponibilidade de OAB em todas as linhas. [API e cobertura](https://trackjud.com.br/developers)

A página de solução ainda declara busca por CNJ e webhook via API como itens futuros, embora a página de desenvolvedores já descreva os webhooks. Há também diferenças de contagem entre materiais de preços indexados e a página atual. Essa divergência exige homologar o contrato atual de API e a disponibilidade tribunal a tribunal antes da escolha. [Monitoramento por documento](https://trackjud.com.br/solucoes/monitoramento-distribuicoes), [documentação interativa](https://vigilant.trackjud.com.br/api/docs?locale=pt_BR)

### Custo por carteira

Créditos avulsos vão de R$ 0,10, no pacote de 200 por R$ 20, a R$ 0,07, no pacote de 10.000 por R$ 700. Há plano mensal opcional. Uma consulta custa um crédito por tribunal a cada bloco de dez processos. Cada verificação de monitor custa cinco créditos por tribunal por bloco, com mínimo de um bloco. A busca inicial custa uma consulta comum e webhook não acrescenta cobrança. [Preços](https://trackjud.com.br/pricing)

Fórmula estimativa para acompanhamento diário por 30 dias, usando apenas créditos avulsos:

`custo = 30 × 5 × preço_do_crédito × soma_por_tribunal(max(1, teto(processos / 10)))`

Exemplo calculado: uma OAB com 164 processos em um único tribunal custa 17 créditos na descoberta e 2.550 créditos por mês no acompanhamento diário. O consumo equivale a R$ 1,19 a R$ 1,70 inicial e R$ 178,50 a R$ 255 mensais, conforme o preço do crédito. Isso é valor de consumo; a compra real deve atender aos pacotes. A fragmentação entre tribunais ou verificações a cada seis horas aumenta o custo. Os números são cálculo sobre a tabela, não cotação.

Os termos excluem dados sigilosos e proíbem revenda de acesso e compartilhamento de API keys. A integração comercial no Lume precisa de confirmação contratual, sem inferir que compra de créditos autoriza sublicenciamento. [Termos](https://trackjud.com.br/terms)

## O que a proposta comercial precisa responder

Estas são condições de compra sugeridas para o Lume, não capacidades já confirmadas:

1. Quais tribunais, graus e sistemas aceitam descoberta por OAB/UF e letra suplementar? Como informa cobertura parcial?
2. Há detecção de processo antigo que acaba de ser vinculado ao advogado, além de nova distribuição? Como trata substabelecimento, retirada do advogado e migração de sistema?
3. O monitoramento da OAB inclui monitoramento de cada CNJ? Existe cobrança adicional por instância, consulta inicial ou reaproveitamento entre escritórios?
4. Qual é o preço de uma carteira piloto e o custo marginal com mais escritórios? Quais mínimos, fidelidade, créditos, excedentes, anexos e tributos entram?
5. Quais latências contratuais de descoberta, primeira sincronização e atualização? Como informa falha do tribunal e coleta atrasada?
6. Como assina/autentica webhooks, deduplica, reentrega e recupera eventos perdidos? Qual retenção e limite de API?
7. O contrato permite incorporar, armazenar e apresentar os dados no Lume? Qual comportamento após cancelamento e exclusão?

O próximo passo verificável é obter as propostas com o mesmo volume e homologar a mesma amostra de OABs e CNJs. Este levantamento não realizou esse teste e não sustenta uma classificação de completude ou qualidade entre fornecedores.
