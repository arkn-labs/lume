# Busca por OAB e acompanhamento automático no Lume

Plano aprofundado em 17/10/2026. O objetivo é informar OAB e UF, importar a carteira, encontrar novas distribuições e receber novidades dos processos dentro do Lume. O [comparativo original](README.md) registra a experiência observada na Jusfy; este plano trata da construção no Lume e dos custos das fontes.

Recomendo uma API comercial para descoberta e movimentos, com DJEN como fonte complementar de publicações. Judit é a referência inicial de orçamento porque publica tabela e simulador. Escavador e Jusbrasil devem concorrer na mesma amostra e volumes. A escolha final depende de cobertura efetiva e contrato, não apenas da presença de um endpoint OAB.

O piloto completo tem estimativa revisada de 25 a 40 dias de engenharia. O cenário de referência com 10 escritórios, 10 OABs e 1.000 CNJs fica em R$ 1.662,50/mês de dados na simulação Judit descrita abaixo, antes de infraestrutura e extras. Um piloto com apenas um escritório ainda encontra o mínimo de R$ 1.000/mês do modelo anual. Esses valores são simulações condicionadas, não propostas comerciais.

## 1. O produto precisa de quatro operações diferentes

| Operação | Quando acontece | Resultado esperado |
| --- | --- | --- |
| Buscar carteira histórica | No cadastro da OAB e quando a pessoa pedir reconciliação | CNJs que o fornecedor relaciona à inscrição, com fonte, data e cobertura. |
| Descobrir processos novos | Em segundo plano depois da primeira carga | CNJs ainda desconhecidos e vínculos acrescentados posteriormente. |
| Acompanhar cada CNJ | Enquanto o processo estiver selecionado e ativo | Movimentos e alterações da ficha. |
| Acompanhar publicações | Por OAB ou CNJ, conforme a fonte habilitada | Comunicações publicadas e suas versões/datas. |

Buscar OAB em uma base indexada não mantém os processos atualizados. Monitorar novas distribuições também não significa contratar os movimentos de cada CNJ encontrado. O preço precisa cobrir as quatro operações, inclusive o histórico inicial e a ativação dos processos selecionados.

## 2. Fontes disponíveis

| Fonte | Uso proposto | Limite relevante | Situação do preço |
| --- | --- | --- | --- |
| Judit API | Carteira histórica, novas ações por OAB e CNJ com callback | Serviços separados; cobertura, histórico e regras de cobrança precisam de homologação | Tabela anual e simulador públicos; pré-pago é outro modelo. |
| Escavador API | Carteira indexada v2, busca/monitor OAB por tribunal v1, CNJ v2 | OAB contínua pode exigir um monitor por tribunal; listagem não atualiza a origem | Tarifas reais não confirmadas sem login/proposta. |
| Jusbrasil Soluções, API Digesto | Módulo OAB e monitoramento de CNJ/diário | Importação assíncrona; histórico inicial de movimentos pode ser parcial | Piso anunciado de R$ 1.000/mês; unitários OAB/CNJ sob proposta. |
| DJEN/Comunica, CNJ | Publicações pela inscrição e processos citados nelas | Não descobre toda a carteira nem todos os movimentos; sem SLA comercial constatado | Nenhuma tarifa por consulta identificada na documentação pública. Há custo de operar a coleta. |
| DataJud público | Não integrar à produção comercial nesta proposta | Portaria atual restringe uso comercial; não há filtro OAB público documentado confirmado | Acesso público não resolve a autorização de uso no SaaS. |
| APIs/MNI de cada tribunal | Complemento posterior onde houver acesso e vantagem econômica | Habilitação, contrato, comportamento e manutenção por instalação | Sem tarifa nacional única; custo de integração e operação por tribunal. |

As condições técnicas/comerciais dos fornecedores estão em [Escavador](fontes-escavador.md) e [Judit e Jusbrasil](fontes-fornecedores.md), com links primários por operação. TrackJud foi examinado como alternativa de entrada, mas sua cobertura e escopo documentados não justificam escolhê-lo como base deste acompanhamento nacional.

### DJEN pode reduzir o custo das publicações

O [contrato OpenAPI oficial](https://comunicaapi.pje.jus.br/swagger/djen.yml), obtido por GET documental em 17/10, confirma `GET /api/v1/comunicacao` com `numeroOab`, `ufOab`, janela de disponibilização, tribunal e paginação. É possível consultar por inscrição e identificar os CNJs das comunicações. Isso descobre processos mencionados no período, não a carteira histórica inteira.

A especificação limita buscas OAB/textuais a 10.000 resultados e documenta páginas de 5 ou 100 itens. O coletor deve particionar janelas e indicar incompletude quando atingir o teto. Ela também exige respeitar os limites por IP, orienta aguardar um minuto após HTTP 429 e considera abusivo distribuir IPs para evitar o limite. Frequência de polling não é garantia de que novas publicações estarão disponíveis. [Especificação](https://comunicaapi.pje.jus.br/swagger/djen.yml)

Proposta inicial: uma assinatura de publicações por OAB, com consultas espaçadas, sobreposição de janela e reconciliação. Evitar uma chamada por CNJ quando uma coleta pela inscrição já atende o escritório. Processos que precisam de acompanhamento por CNJ e não aparecem nessa inscrição mantêm cobertura separada. Captura oficial e parsing ainda precisam ser homologados com os termos de uso/cache aplicáveis.

### DataJud exige correção do plano anterior

A [Portaria CNJ 374/2026](https://atos.cnj.jus.br/atos/detalhar/6972), vigente e publicada em 19/08/2026, acrescentou restrições expressas ao uso comercial e à redistribuição dos dados. Também não garante atualidade das remessas. Por isso, este plano retira o DataJud da sugestão de enriquecimento padrão para o Lume comercial. Qualquer mudança dessa decisão exige condição de uso documentada e compatível.

O texto normativo prevê alguns dados das partes quando pessoas jurídicas. Portanto, a justificativa correta não é afirmar que o DataJud nunca contém partes. A [API pública](https://www.cnj.jus.br/sistemas/datajud/api-publica/) oferece metadados; o [glossário público](https://datajud-wiki.cnj.jus.br/api-publica/glossario/) consultado não estabelece descoberta por OAB. Remessa diária prevista na norma, com período de transição, não é garantia de atualização diária percebida pelo Lume.

## 3. Jornada da pessoa

1. Em Processos, escolher “Buscar pela minha OAB”. Reaproveitar a inscrição do perfil, permitindo outras inscrições e UF. Preservar zeros, categoria/letra suplementar quando a fonte as diferencia e o valor originalmente informado.
2. Mostrar fonte, cobertura oferecida e estimativa antes de iniciar uma operação cobrada. Um cadastro de OAB declarada não deve receber selo de validação oficial apenas porque a pesquisa retornou resultados.
3. Iniciar um trabalho durável e liberar a navegação. Informar páginas/fontes consultadas e estados como “Buscando”, “Resultados parciais” e “Busca concluída”. Evitar percentuais inventados quando o fornecedor não informa total.
4. Apresentar os CNJs encontrados, com possível correspondência a casos existentes. Permitir vincular a um caso, criar um novo caso ou ignorar. Importação em lote precisa devolver resultado por item.
5. Separar encontrados, importados e monitorados. A pessoa seleciona quais acompanhar dentro do limite contratado. Para repetir o comportamento simples da Jusfy, pode escolher “Acompanhar todos até meu limite”, com a política de seleção visível.
6. Manter a detecção de novas distribuições. Novos candidatos entram na fila de revisão. Ativação automática de CNJs só acontece se a pessoa habilitou essa política e ainda há orçamento; encontrar um novo CNJ não gera custo ilimitado.
7. Na ficha existente do caso, mostrar situação processual, cobertura, data da origem, última consulta, movimentos, publicações e ações. Permitir criar tarefa referenciada ao evento. O sistema não calcula prazo jurídico automaticamente neste escopo.
8. Avisar novidade e falha de coleta por canais já existentes. Histórico importado entra como histórico, não como centenas de alertas novos. Pausa e cancelamento precisam alcançar também o monitor remoto para interromper cobrança.

Os textos e estados seguem `apps/web/DESIGN.md`, em pt-BR. A lista e a seleção em lote devem funcionar no celular e por teclado. Uma resposta vazia só permite mostrar “Não encontrado nesta fonte”; falha ou truncamento não viram “Nenhum processo”.

## 4. O que aproveitar e o que implementar

| Parte | Base atual | Alteração necessária |
| --- | --- | --- |
| Vínculo ao caso | [Serviço judicial](../../apps/web/src/lib/application/judicial-service.ts) e [links](../../apps/web/src/lib/judicial/repositories/links.ts) | Importação revisável e política para candidatos de OAB. |
| Recorrência | [Assinaturas](../../apps/web/src/lib/judicial/repositories/subscriptions.ts) | Ligar ativação ao produto e acrescentar alvos de descoberta por OAB/movimentos. A busca atual só encontra a definição de `createSubscription` no módulo judicial. |
| Agendamento | [Scheduler](../../apps/web/src/lib/judicial/jobs/scheduler.ts) | Hoje só executa `publications_by_case`. Implementar os novos alvos com orçamento. |
| Worker | [Collector](../../apps/web/src/lib/judicial/jobs/collector.ts) | Hoje recusa operação diferente de `listChanges` e ingere publicações. Adicionar carga de carteira, ficha e movimentos. |
| Conectores | [Factory](../../apps/web/src/lib/judicial/connectors/index.ts) e [contratos](../../apps/web/src/lib/judicial/contracts.ts) | Factory só DJEN. Criar adaptador do fornecedor e contratos específicos de descoberta/monitoramento. |
| Modelo de eventos | `listChanges` retorna `NormalizedPublication`; existe `NormalizedMovement` | Não colocar andamentos no formato de publicação. Criar operação tipada de movimentos e migrar seus chamadores no mesmo incremento. |
| Persistência | [Esquema judicial](../../apps/web/db/postgres/0001_initial.sql) já tem registros, movimentos, publicações, snapshots e jobs | Usar tabelas existentes para os eventos. Acrescentar somente cadastro de inscrição, descoberta, vínculo remoto e controle de custo que faltam. |
| Entrega | Notificações, tarefas e ficha do Cofre existentes | Projeção de novidades, estado de leitura, vínculo evento/tarefa e resumo opcional. |

O fato de `judicial_movement` existir não significa que movimentos já são ingeridos pelo coletor. O esforço inclui conectar persistência, ingestão e tela. O plano não se resume a trocar o endpoint do DJEN.

### Modelo de dados proposto

Os nomes abaixo são propostas internas, a ajustar ao esquema atual. Toda associação de produto é por `office_id`; nenhum ID de escritório do navegador ou callback concede acesso.

| Registro | Dados e invariantes |
| --- | --- |
| Inscrição acompanhada | Escritório, pessoa autorizadora, OAB/UF/tipo, fonte e estado. Uma inscrição pode ter mais de uma origem de busca. |
| Execução de descoberta | Inscrição, fornecedor, pedido remoto, cursor opaco, janela, totais, fontes concluídas e estado. Retomar sem reiniciar a busca paga. |
| Processo candidato | CNJ normalizado, identificação da fonte, grau/tribunal, primeira descoberta, data da origem e decisão de importação. Duas OABs podem apontar ao mesmo candidato. |
| Vínculo remoto de monitoramento | Fonte/conta, identificador remoto, alvo OAB ou CNJ, frequência, estado solicitado e confirmação remota. Cancelamento pendente deve continuar visível. |
| Evento recebido | Identificador do fornecedor, tipo, origem, instante recebido, payload restrito e estado de processamento. Unicidade por conta do fornecedor e ID de evento. |
| Lançamento de consumo | Escritório, operação, unidades, versão da tabela de preço e valor estimado. Separar reserva, consumo confirmado e resultado comercial incerto após timeout. |

O CNJ agrupa a apresentação do processo, mas a identidade da fonte/grau deve ser preservada. Não fundir movimentos de instâncias diferentes pela coincidência do número. Compartilhar um caso com associado não importa a carteira inteira da OAB dele nem altera a autorização de outros escritórios.

## 5. Execução em segundo plano

```mermaid
flowchart TD
  A[OAB e UF autorizadas] --> B[Job de descoberta histórica]
  B --> C[Paginação e candidatos]
  C --> D[Importação e seleção]
  D --> E[Monitores por CNJ]
  A --> F[Monitor de novas distribuições]
  F --> C
  E --> G[Webhook ou consulta de reconciliação]
  G --> H[Normalização e persistência]
  I[Publicações DJEN por OAB ou CNJ] --> H
  H --> J[Novidade na ficha e notificações]
  J --> K[Tarefa com origem vinculada]
```

O cron e os processadores judiciais existentes podem orquestrar as operações. Já há leases, checkpoints e orçamento de requisições. A [operação atual](../processadores-cloudflare.md) mantém o estado no PostgreSQL e roda o processamento judicial em Container. A expansão deve preservar esse mecanismo e confirmar capacidade/egresso de rede; a região `SAM` não garante um país específico de saída.

### Fluxo de descoberta

Buscar primeiro na base indexada quando ela reduz custo e tempo. Mostrar a data da origem. Atualização diretamente no tribunal fica separada e sob orçamento. Continuar páginas/cursor até o fim ou até um limite explicitado. Ao parar por orçamento, preservar cursor e estado parcial. O watermark só avança após persistência da janela concluída.

Uma reconciliação periódica da carteira pode localizar processos antigos recém-associados ao advogado, substabelecimentos e correções que um detector de novas distribuições não cobre. A frequência e o preço dependem da fonte; não repetir uma consulta histórica inteira todo dia sem calcular o consumo.

### Fluxo de monitoramento

Ao ativar, criar ou recuperar o monitor remoto pelo identificador externo suportado pelo fornecedor. Depois de timeout, consultar o estado remoto antes de repetir um pedido que pode ter sido cobrado. Confirmar o estado no banco e associar ao caso. O mesmo comando repetido não deve criar dois monitores.

Webhooks entram em rota autenticada conforme o contrato do fornecedor. Localizar conta/monitor pela associação do servidor, persistir o evento e responder no prazo documentado; o worker faz o processamento. Na Judit, callbacks podem ter `callback_id`, várias entregas por requisição e uma conclusão separada; não concluir uma carga na primeira resposta de cache. [Contrato de callbacks](https://docs.judit.io/webhook/callbacks)

Se o fornecedor não assina os eventos, definir com ele um mecanismo de origem suportado e reconciliação autenticada. Não presumir HMAC disponível. Eventos repetidos não duplicam movimentos nem alertas. Eventos fora de ordem não fazem a versão antiga substituir a mais nova. A indisponibilidade do callback exige reentrega ou consulta de recuperação, com seu custo contabilizado.

A frequência do cron local não define a frequência de visita ao tribunal. Usar o monitor remoto na cadência contratada e consultar reconciliação com parcimônia. Um refresh a cada seis horas pode multiplicar custo quando o fornecedor cobra por execução, sem melhorar a atualidade da origem.

Manter datas do fato, disponibilização, publicação, atualização da fonte, consulta e ingestão. Relacionar movimento e publicação quando forem do mesmo ato, conservando ambos os originais. Ausência de resposta e ausência de novidade são estados diferentes.

## 6. Quanto custaria

### Referência pública de fornecedor

Na faixa anual inicial da Judit, a tabela publica R$ 1,50 para acompanhamento processual, R$ 15 para novas ações por documento/OAB e R$ 0,25 por processo capturado. O simulador usa quantidade por preço numa estimativa mensal, com franquia de R$ 1.000. Na faixa de R$ 10 mil, usa R$ 0,90/CNJ e R$ 12,50/OAB. [Tabela oficial](https://judit.io/planos-api/), [simulador oficial](https://judit.io/calculadora-api/)

**Condição da simulação:** tratar essas unidades como CNJ/mês e OAB/mês, conforme a construção do simulador. A tabela também usa a expressão “por transação”; contrato precisa confirmar mês, dias/frequência, cobrança sem alteração, reativação e excedentes. Não inferir desconto semanal. As tarifas anuais pressupõem 12 meses; o pré-pago começa em outro desembolso e tem outra tabela. Não há compromisso assumido pelo Lume.

Fórmula de orçamento, se a proposta confirmar essas regras:

```text
consumo_mensal = CNJs × tarifa_CNJ + OABs × tarifa_OAB
                 + novas_capturas × tarifa_captura + operações_extras
fatura_mensal = máximo(franquia_contratada, consumo_mensal)
custo_total = fatura_mensal + infraestrutura_incremental
              + mensagens/IA opcionais + suporte + tributos aplicáveis
```

Os valores de captura abaixo são hipóteses de volume para comparar cenários, não uma taxa observada. Uma conta agregada atende os escritórios do Lume somente se o contrato autorizar essa forma de operação. O mínimo não foi multiplicado por escritório.

| Cenário | Carteira e novas capturas no mês | Consumo de dados calculado | Fatura de dados simulada | Dados por escritório |
| --- | --- | ---: | ---: | ---: |
| 1 escritório, faixa R$ 1 mil | 1 OAB, 100 CNJs, 5 capturas | R$ 166,25 | R$ 1.000,00 | R$ 1.000,00 |
| 10 escritórios, faixa R$ 1 mil | 10 OABs, 1.000 CNJs, 50 capturas | R$ 1.662,50 | R$ 1.662,50 | R$ 166,25 |
| 100 escritórios, faixa R$ 10 mil | 100 OABs, 10.000 CNJs, 500 capturas | R$ 10.375,00 | R$ 10.375,00 | R$ 103,75 |
| Carteira semelhante à observada na Jusfy | 1 OAB, 164 CNJs, 8 capturas | R$ 263,00 | R$ 1.000,00 | R$ 1.000,00 |
| 10 carteiras de 164 processos | 10 OABs, 1.640 CNJs, 80 capturas | R$ 2.630,00 | R$ 2.630,00 | R$ 263,00 |

Os totais acima são cálculos próprios sobre os parâmetros publicados. Excluem consultas históricas, documentos, enriquecimentos, recuperação adicional, tributos e suporte. Foram preservados no [modelo de custos](evidencias/modelo-custos-oab.json). A faixa maior no cenário de 10 mil CNJs é uma hipótese de contratação comparada, não um desconto automaticamente adquirido ao atingir volume.

### Carga inicial e custos que não aparecem no monitor mensal

Para a Judit, a faixa inicial publica histórica em base por R$ 1,50 e histórica on-demand por R$ 6,00 a cada 1.000 processos retornados. Arredondamento por busca/OAB e consumo dos resultados devem ser confirmados. Uma carteira de 164 não autoriza assumir cobrança proporcional de 16,4% do bloco. A consulta por CNJ aparece a R$ 0,25; não solicitá-la outra vez se a carga/monitor já entrega o necessário. [Tabela](https://judit.io/planos-api/)

No Escavador, página técnica e bloco comercial são diferentes. A listagem OAB v2 admite 100 itens por página, enquanto a explicação de cobrança considera blocos de 200 acessados. Assim, 164 itens exigem duas páginas e um bloco inicial; 430 exigem cinco páginas e três blocos. Tarifa inicial e tarifa adicional reais estão pendentes. Os valores de R$ 4,50 e R$ 0,05 do artigo são exemplos hipotéticos. [Regra publicada](https://suporte-api.escavador.com/hc/pt-br/articles/49180507067163-Entendendo-a-Cobran%C3%A7a-na-API-v2-Listar-Processos-por-Pessoa-ou-Advogado-OAB)

O desenho de monitoramento OAB por tribunal pode multiplicar unidades: uma inscrição em cinco tribunais pode corresponder a cinco monitores, conforme fornecedor/contrato. Evitar comparar esse preço a uma inscrição nacional como se fossem a mesma coisa. A criação gratuita de um monitor tampouco prova recorrência gratuita.

Jusbrasil divulga piso de R$ 1.000/mês e cobrança por chamadas, mas não publica os unitários necessários ao cenário OAB + CNJ. Os limites comerciais anunciados não foram tratados como pacote completo disponível por esse piso. [Oferta da API](https://conteudo.jusbrasil.com.br/api)

### Infraestrutura e orçamento completo

O Lume já tem banco, fila, worker, armazenamento e notificações. Não há medição de capacidade adicional desta feature. Para planejar caixa, proponho reservas incrementais de R$ 200/mês no piloto, R$ 400 com dez escritórios e R$ 1.200 com cem. São hipóteses de orçamento, não tarifas Cloudflare/PostgreSQL nem garantia de que esses valores bastem. Medir CPU, tempo de Container, armazenamento, requisições e impacto no banco durante o piloto antes de precificar o produto.

Somando somente essas reservas à fatura simulada de dados, os três primeiros cenários ficam em R$ 1.200, R$ 2.062,50 e R$ 11.575 por mês. Para a carteira de 164, o piloto também fica em R$ 1.200. Não incluem o custo atual do restante do Lume, suporte, tributos, IA ou envio WhatsApp. Cobrar as notificações por push/inbox existentes evita tornar WhatsApp e LLM obrigatórios para cada novidade.

No plano anual de entrada, o piso de dados representa R$ 12 mil ao longo de 12 meses antes de excedentes. Não escolher esse compromisso apenas porque o consumo de um escritório parece barato. Para um piloto pequeno, comparar com o pré-pago e a cotação Escavador, inclusive validade e saldo perdido. O Escavador documenta validade padrão de 90 dias para créditos, mas não confirmou tabela atual pública. [Créditos](https://suporte-api.escavador.com/hc/pt-br/articles/11463230719259-Como-comprar-cr%C3%A9ditos-na-API)

## 7. Como impedir custo imprevisível

- Reservar orçamento antes de enviar operação paga. Mostrar encontrado/importado/monitorado separadamente e limitar ativação automática.
- Consolidar inscrições repetidas dentro do escritório. O mesmo CNJ por duas OABs não deve criar dois monitores nesse escritório. Reuso entre escritórios depende do contrato e preserva o isolamento dos dados.
- Fazer paginação por cursor, retomando a pesquisa original. Registrar cada operação e a unidade comercial correspondente, sem inferir preço por número de requisições HTTP.
- Usar webhooks e uma reconciliação definida; não consultar o mesmo CNJ em todas as visitas à tela. Entregar a cópia salva com a data de atualização.
- Separar busca histórica, atualização pontual, monitoramento, autos e documentos. Documento e IA sob demanda, sem anexos integrais em todas as coletas.
- Confrontar o extrato do fornecedor com o consumo local. Timeouts ficam como custo incerto até conciliação; repetir uma chamada pode gerar uma segunda cobrança.
- Medir reais por CNJ ativo, OAB/tribunal, escritório e novidade entregue. Aumentar limite só depois de conferir cobertura, consumo e margem do plano.

## 8. Implementação por entregas

Estimativa para uma pessoa de engenharia familiarizada com o K5. Inclui código, revisão e validação do recorte; exclui espera de contrato/credenciais e observação longitudinal da carteira. A leitura mais profunda encontrou contratos/collector limitados a publicações, por isso substitui a soma simplificada do plano inicial.

| Entrega | Escopo verificável | Estimativa |
| --- | --- | ---: |
| 1. Homologar a fonte e fechar unidades | Amostra de cobertura, carga inicial, callback, cancelamento e regras de preço | 3 a 5 dias |
| 2. Importar carteira por OAB | Inscrições, busca assíncrona, paginação, candidatos, deduplicação e vínculo em lote | 5 a 8 dias |
| 3. Acompanhar OAB e CNJ | Novas distribuições, provisionamento remoto, ingestão de movimentos, webhook e recuperação | 8 a 12 dias |
| 4. Publicações e entrega | Recorrência DJEN, datas, deduplicação, alertas e origem da tarefa | 4 a 7 dias |
| 5. Fechar produto e operação | UI desktop/mobile, autorização, quotas, conciliação, métricas e e2e | 5 a 8 dias |
| Total | Um fornecedor comercial e DJEN no recorte contratado | 25 a 40 dias |

Isso corresponde aproximadamente a cinco a oito semanas com uma pessoa dedicada, antes de esperas externas. Como exemplo de orçamento, a R$ 1.000 por dia carregado seriam R$ 25 mil a R$ 40 mil de engenharia. O valor diário é uma hipótese de conversão, não uma cotação ou média de mercado. A manutenção deve ter reserva própria; por exemplo, dois a quatro dias de engenharia por mês para operação de conectores, conforme volume/incidentes reais.

Uma primeira entrega parcial de publicações por OAB pode vir antes. Ela precisa ser apresentada como “Publicações pela OAB”, sem prometer todos os processos/andamentos. O acompanhamento completo deste plano só fica pronto quando descoberta e monitores por CNJ estiverem integrados.

## 9. Critérios de aceite e decisão do piloto

Antes de ampliar, confrontar três a cinco inscrições autorizadas e uma amostra proposta de 30 a 50 CNJs, com tribunais e graus efetivamente usados pelo público piloto. A amostra é uma proposta, não trabalho já executado. Medir por dez dias úteis, com consulta à origem disponível e contagem explícita de lacunas.

| Verificação | Resultado exigido no recorte |
| --- | --- |
| Carteira | Totais, paginação, cobertura e CNJs ausentes explicados. Não usar só o total anunciado como prova de completude. |
| Novos processos | Nova distribuição e, quando suportado, vínculo posterior ao advogado entram com sua data real e sem duplicação. |
| Movimentos | Primeira carga histórica distinguida das novidades; atraso da fonte medido separadamente do atraso interno. |
| Confiabilidade | Reentrega, evento fora de ordem, queda do worker, callback perdido e timeout sem custo duplicado conhecido. |
| Autorização | Um escritório não consulta os dados restritos de outro; revogação e pausa interrompem o trabalho autorizado e o monitor remoto. |
| Custo | Extrato conciliado com unidades reservadas/consumidas; alertas de orçamento e comportamento ao esgotar a quota. |
| Experiência | Cadastro OAB, importação, acompanhamento, leitura da novidade e criação de tarefa funcionam por teclado e no celular. |

Não é necessário implementar cálculo jurídico de prazo, peticionamento, abertura automática de comunicação que produza ciência, captura de autos sigilosos ou todos os conectores de tribunal para validar este piloto. Esses itens alteram o escopo e as condições de acesso.

As perguntas de contratação estão no [levantamento dos fornecedores](fontes-fornecedores.md). A proposta deve cobrir expressamente incorporação ao SaaS Lume, armazenamento, apresentação por escritório e cancelamento. Esta análise não solicita contato comercial nem autoriza compra.

## 10. Verificação desta entrega

Foram lidos o código atual, o esquema judicial e documentos oficiais. Preços, regras e expressões do simulador foram confrontados com as páginas públicas dos fornecedores; a especificação DJEN e o ato CNJ foram obtidos documentalmente, sem pesquisar OAB/CNJ real. O modelo aritmético e os links locais foram conferidos.

Nenhuma consulta paga, contratação, cadastro em fornecedor, mudança de integração ou código da aplicação foi feita. Não foram iniciados servidor, build, banco ou teste de aplicação. A implementação futura deve seguir o `AGENTS.md`, inclusive autorização antes de iniciar os recursos locais de validação e limpeza dos recursos criados.
