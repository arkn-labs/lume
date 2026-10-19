# Comparativo entre Lume e Jusfy e prioridades de implementação

17 de outubro de 2026. Comparação do K5, cujo produto é o Lume, com a área autenticada da Jusfy. Acesso autenticado confirmado no navegador: catálogo de petições, formulário de monitoramento por CNJ, prazos, cliente existente, JusSign e outras áreas internas carregaram. O código do Lume foi analisado no checkout `897bdf71ea6cf5dd2b4c4e7f701c4ceb3b4aa08c`.

O maior ganho para o Lume está em fechar o acompanhamento contínuo do caso e oferecer uma biblioteca de peças reutilizáveis. Já existem editor, minutas por IA, casos, tarefas, pesquisa, cálculos e cobrança. A prioridade é conectar essas capacidades ao trabalho diário do advogado, com cobertura judicial explícita.

Este documento contém o comparativo e a ordem de investimento. O [plano de implementação](plano.md) detalha entregas, dependências e critérios de aceite. O [registro de evidências](evidencias.md) permite conferir as observações e os limites de cada conclusão.

O [plano aprofundado de processos e OAB](processos-oab.md) acrescenta a arquitetura de descoberta/monitoramento, fontes contratáveis, restrição atual do DataJud e simulações mensais de custo. Suas estimativas específicas substituem o dimensionamento preliminar dessa funcionalidade abaixo.

## 1. Acompanhamento de processos

### O que a Jusfy oferece e o que foi possível confirmar

| Capacidade | Evidência na Jusfy | Situação do Lume | Lacuna concreta |
| --- | --- | --- | --- |
| Localizar a carteira pela OAB | OAB cadastrada, importação em segundo plano e, depois, lista com 164 processos. Permite adicionar outra OAB. B01, B20, R02 | OAB no perfil, mas nenhuma descoberta de carteira localizada no código. K01 | Implementar descoberta por OAB/UF e seleção dos processos encontrados. |
| Adicionar processos pelo CNJ | Formulário aceita vários números separados por vírgulas/espaços e vincula a OAB cadastrada. Mostrou capacidade de 70 entradas nessa busca. B02 | Vínculos de CNJ/fonte por caso, confirmação e atualização manual. K01 | Inclusão em lote, validação por item, associação ao cliente/caso e monitoramento como ação visível. |
| Coletar publicações automaticamente | Tela anuncia monitoramento e e-mail. Inicialmente `hasMonitoring:false`; na rodada posterior `true`, com sincronização ainda incompleta. B01, B20, R01, R02 | DJEN, fila, scheduler e repositório de assinaturas existem. Não foi encontrado chamador de `createSubscription` no produto. K02 | Conectar ativação do monitoramento à assinatura e expor última coleta, próxima tentativa, falha e pausa. |
| Consultar dados e andamentos dos processos | Ficha aberta com abas de movimentos, prazos e documentos; caso ainda sincronizando, sem movimentos carregados. B21–B23, R02 | Único conector judicial implementado é DJEN. Ele declara `lookupCase` e `fetchDocument` sem suporte. K03 | Fonte processual para dados estruturados e movimentos; publicações DJEN não substituem os autos. |
| Ficha integrada e histórico | “Mapa do Caso” observado com status, última movimentação, valor, próximos prazos, vínculo de cliente e mapa de relações. Campos judiciais ainda desconhecidos na amostra. B21 | Caso do Cofre reúne documentos, vínculos e publicações. K01, K04 | Destacar situação judicial, novidade e próxima ação na ficha existente. |
| Gerar tarefa a partir da novidade | Vinculação de prazo a andamento documentada no manual. F01 | Agenda, tarefas vinculadas a caso/cliente, responsáveis e lembretes existem. K05 | Ação direta na publicação para criar tarefa com referência ao evento e revisão da data. |
| Lista e calendário de prazos | Lista, calendário, status e formulário com título, descrição, cliente, responsável, data e Google Agenda observados. B03 | Tarefas/reuniões, calendário, responsáveis, Kanban de tarefas e integração Google. K05 | Priorizar ligação com o evento judicial. Recriar uma agenda teria pouco retorno. |
| Avisos de atualização | Aviso de novo processo observado durante a navegação. E-mail anunciado; entrega de e-mail não exercitada. B01, B24 | Notificações internas e push, com eventos judiciais e worker. K04 | Validar entrega, deduplicação e preferências; adicionar resumo periódico de novidades se houver demanda. |
| Contagem automática de prazo jurídico | Não comprovada. O formulário observado recebe data final manualmente. B03 | Não há motor de contagem por regra processual e calendário de tribunal. K05 | Possível evolução, distinta da paridade confirmada com Jusfy. |

Na conta observada, a importação inicialmente aparecia em 25%. Antes da conclusão da análise, surgiu aviso de novo processo e a lista passou a mostrar 164 processos, com exemplos de TJPE e TRF5 na primeira página. A ficha aberta ainda informava sincronização e não tinha andamentos/publicações carregados. Assim, foi possível confirmar descoberta, aviso e estrutura da ficha, sem medir completude, cobertura ou entrega recorrente de novidades. A ajuda oficial também combina linguagem de acesso ilimitado com referências a limites e pacotes de monitoramento. Não foi apurada uma quota comercial definitiva.

O [manual de Processos da Jusfy](https://help.jusfy.com.br/manual-de-uso-jusprocessos) complementa a observação com consultas diárias, novas distribuições, criação de prazo a partir de andamento e resumo diário por e-mail. A frequência e a entrega desses fluxos permanecem documentadas pelo fornecedor, sem validação operacional nesta conta. O próprio manual condiciona o resultado à informação dos tribunais e exclui processos sigilosos do monitoramento. F01

**Recomendação:** primeiro fechar vínculo confirmado → assinatura → coleta → novidade → tarefa. Em seguida, ampliar dados processuais e descoberta por OAB com um fornecedor ou conector homologado. A interface deve mostrar separadamente a cobertura de publicações, movimentos e documentos.

## 2. Modelos de petição

| Capacidade | Evidência na Jusfy | Situação do Lume | Lacuna concreta |
| --- | --- | --- | --- |
| Biblioteca de peças prontas | Catálogo autenticado com títulos, área, tipo e paginação. B04, B05, R01 | Não foi localizado catálogo de peças em rotas, navegação e serviços atuais. K06 | Criar biblioteca com conteúdo próprio ou licenciado e curadoria. |
| Busca de modelos | Pesquisa por “contestação” retornou modelos. API trouxe títulos, classificação, pontuação e trechos. B05, R01 | Busca do Cofre e pesquisa jurídica existem, mas não esse catálogo. K06, K09 | Busca textual, filtros simples, sinônimos e apresentação de trechos. |
| Classificação | API de categorias com tipos de peça; área/tipo aparecem nos resultados. R01 | Há contexto do caso/cliente, mas não taxonomia editorial de peças. K06 | Área, tipo de peça, finalidade, tags e variáveis necessárias. |
| Prévia e download | Detalhe mostrou título, tipo, botão de download e iframe Office apontando a um `.doc`. O documento não foi baixado. B04, R01 | Editor, histórico, DOCX, PDF e timbrado já implementados. K07 | “Usar modelo” deve criar uma cópia editável, ligada ao caso, reaproveitando o editor. |
| Peça personalizada por IA | Catálogo encaminha para JusGPT. Tela de IA oferece geração e análise de documentos. B04, B12 | Minutas por IA com fontes, lacunas e referência de estilo. K07 | Adicionar o modelo selecionado como estrutura e pedir os dados faltantes antes de preencher. |
| Biblioteca própria do escritório | Não comprovada nesta inspeção. A oferta de IA personalizada menciona modelos do escritório. B12 | Um DOCX efetivo por pessoa/legado do escritório define timbrado e exportação. Não equivale a uma coleção de petições. K06 | Coleção de modelos pessoais/do escritório, com versões e permissões. |
| Qualidade e atualização editorial | Não auditadas. A amostra tem títulos heterogêneos e classificação ampla. B04, B05 | Infra de versões/revisão de documentos pode ser reaproveitada. K07 | Autor/revisor, revisão em data identificada, finalidade e versão editorial visíveis. |

A resposta do catálogo informou 1.000 páginas; a busca de contestação informou 500. Esses valores são paginação retornada, não uma contagem comprovada de modelos únicos. O resultado intermediário vazio capturado durante o carregamento tampouco prova ausência de conteúdo. R01

**Recomendação:** começar com 15 a 20 modelos úteis ao segmento piloto e usar o editor atual. Um acervo pequeno e revisado, preenchido com os dados do caso, tem melhor relação entre manutenção e benefício inicial que importar milhares de arquivos sem curadoria. A quantidade é uma proposta de escopo, não uma medição de demanda. Os textos da Jusfy não devem virar conteúdo do Lume por cópia do acervo.

## 3. Demais features

“Implementado” abaixo significa código e fluxo encontrados. Contas conectadas, dados, workers, configuração e qualidade de uso em produção não foram validados nesta análise.

| Feature | Jusfy nesta investigação | Lume hoje | Decisão de investimento |
| --- | --- | --- | --- |
| Clientes e CRM | Lista/quadro, status, responsável e ficha com documentos, tarefas, processos e financeiro. B06, B07 | Cadastro, contatos, áreas, notas, casos e atividades; três estados fixos. K08 | Evoluir funil comercial e responsáveis se aquisição de clientes for relevante no piloto. |
| IA jurídica | Chat, histórico, resumo, geração, análise e oferta de personalização. B12 | Agente com ferramentas do escritório, fontes e fluxos de documentos. K07 | Melhorar jornadas integradas, sem criar outro chat. Qualidade das respostas não comparada. |
| Jurisprudência | Busca por tema, número ou peça; filtros e histórico. B13 | Tema/número/documento, análise de questões, histórico e referências por caso. Fontes dependem de TJDFT e acervo STJ ingerido. K09 | Priorizar cobertura e qualidade do acervo. Número de filtros não prova cobertura nacional. |
| Calculadoras | Catálogo de 15 entradas observado, incluindo atualização fácil/completa e famílias especializadas. B16 | Catálogo com 16 calculadoras e despacho real dos motores, versões e memória. Beta. K10 | Homologar profundidade e resultados por família. Não adicionar calculadoras apenas para aumentar a contagem. |
| Financeiro e cobrança | PIX, boleto/cartão e acompanhamento anunciados no painel. Criar cobrança bloqueado por identificação. B11 | Honorários, parcelas, recebimentos, propostas e integração Asaas com webhook de conciliação. K11 | Validar operação e experiência do que existe. Carteira própria e antecipação não são prioridades. |
| Assinatura eletrônica | JusSign com estados de documento e fluxo upload → propriedades → assinantes. B08, B09 | Portal orienta gov.br manual. Há migrações de assinatura, mas nenhum fluxo de envelope/callback ativo localizado. K12 | Integrar provedor ao portal/documentos, aproveitando o esquema que for compatível. |
| Drive e documentos | Pastas, upload, busca, filtros, lixeira e documentos por processo ligados ao Meu Drive. B14, B23 | Cofre, casos, versões, acesso por participante, extração e busca. K13 | Preservar essa base e melhorar reutilização das peças. |
| Portal do cliente | Equivalente dedicado não confirmado no recorte inspecionado. | Portal implementado com documentos/cobranças publicados, arquivos e comprovantes. K14 | Usar como canal de entrega, assinatura e acompanhamento autorizado. Não afirmar que Jusfy não tem portal. |
| WhatsApp do escritório | Abriu oferta comercial de atendimento/triagem automática e distribuição. Operação não testada. B10 | Caixa e ferramentas de leitura/envio, sob piloto Flagship e Zernio. Sem atendente autônomo/roteamento encontrado. K15 | Consolidar piloto; depois triagem com transferência ao advogado. |
| Assistente dentro do WhatsApp | Botão “Usar no WhatsApp” na IA. B12 | Canal equivalente para conversar com o agente não localizado; integração atual é caixa do escritório. K15 | Avaliar após adoção do agente web e WhatsApp compartilhado. |
| Consultas cadastrais/patrimoniais | Catálogo por nome, CPF/CNPJ, telefone, placa, imóveis, sociedades, veículos e crédito; uso por créditos. Nenhuma consulta executada. B15 | Sem provedor/operação equivalente encontrados; cadastro CPF/CNPJ e pesquisa de marcas não equivalem. K16 | Integrar fornecedor apenas se houver demanda de execução/cobrança e margem por consulta. |
| Prospecção de clientes | Oportunidades, filtros, resumos e desbloqueio por créditos observados. Dados dos leads excluídos do relatório. B18 | Sem marketplace ou fila de oportunidades encontrada. K16 | Adiar marketplace. Primeiro organizar os leads que já chegam ao escritório. |
| Site do escritório | JusPage abriu criação em quatro etapas, com opção de logo por IA. Publicação não testada. B17 | Sem construtor de site público de escritório encontrado. K16 | Baixa prioridade para retenção; produto simples ou parceiro se aquisição pedir. |
| E-mail profissional | Assistente de escolha de domínio, etapa 1 de 3. Contratação e caixa não testadas. B19 | Gmail/Calendar/Drive/Docs integrados mediante OAuth e operação configurada. K17 | Priorizar conexão existente. Hospedar e-mail é outro serviço, com suporte e custo recorrente próprios. |
| Equipe e colaboração | Responsáveis em clientes/prazos; oferta de subusuários no WhatsApp. B03, B06, B10 | Associados por caso, tarefas compartilhadas e mensagens/documentos por versão. K18 | Evolução pontual, sem substituir o modelo de acesso por escritório/caso. |
| Notificações e uso móvel | Avisos e divulgação de app iOS/Android na tela de prazos. App não testado. B03 | Inbox, Web Push, lembretes e PWA. K04, K18 | Medir uso móvel antes de financiar aplicativos nativos. |
| Diligências, comunidade e cursos | Entradas de menu observadas. Conteúdo e contratação não inspecionados. B06 | Não equivalentes ao fluxo central encontrado no Lume. | P3. Nenhuma recomendação de construção sem uma hipótese comercial. |
| Contabilidade e antecipação processual | Entradas no menu Jusfy Pay. Operação não inspecionada. B11 | Não encontradas como produto do Lume. | P3. Avaliar parceria se surgir demanda, sem entrar em operação financeira própria. |

Não há evidência suficiente para comparar velocidade, precisão dos cálculos, qualidade da IA, cobertura efetiva ou confiabilidade dos alertas entre os produtos. O Lume não foi iniciado nem exercitado em navegador neste trabalho.

## 4. Prioridade por tempo, custo e benefício

As estimativas são hipóteses de planejamento para uma pessoa de engenharia familiarizada com o monorepo. Um dia representa aproximadamente 6 horas de trabalho focado e inclui implementação/revisão/validação do escopo descrito. Não são medições, orçamento ou compromisso de prazo. Complexidade baixa: até 4 dias; média: 5 a 10; alta: 11 a 20; muito alta: mais de 20, ou forte dependência externa. Faixas que atravessam categorias são classificadas pela borda superior.

P0 fecha fluxos centrais com ativos existentes. P1 remove dependência de outro produto ou melhora retenção, com investimento maior. P2 depende de demanda ou de especialização. P3 fica fora do próximo ciclo. O benefício é uma avaliação qualitativa para autônomos e pequenos escritórios, sem telemetria comercial disponível.

| Ordem | Prioridade | Entrega | Complexidade | Engenharia | Benefício esperado e justificativa | Custo adicional |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | P0 | Ativação de monitoramento DJEN, estados e entrega de alertas | Média | 4–7 dias | Alto. Aproveita infraestrutura e cria motivo de retorno recorrente ao caso. | Operação do coletor; homologação da fonte. |
| 2 | P0 | Biblioteca de petições com “Usar no caso” | Média | 6–10 dias | Alto. Reduz o tempo para começar uma peça e usa editor/exportação já existentes. | 3–6 dias de curadoria jurídica inicial, além da engenharia; manutenção editorial. |
| 3 | P0 | Publicação → tarefa e painel de próximas ações | Baixa | 2–4 dias | Alto. Transforma informação em trabalho com responsável e data revisada. | Notificações já existentes; IA opcional. |
| 4 | P0, decisão | Escolher fonte de dados processuais e medir cobertura | Baixa | 2–3 dias | Alto. Reduz risco de investir num conector que não atende a carteira. | Cotação, limites e condições do fornecedor ainda desconhecidos. |
| 5 | P1 | Andamentos e ficha processual para fonte piloto | Alta | 10–20 dias após a decisão | Muito alto no contencioso. É a maior lacuna funcional frente à oferta Jusfy. | API por consulta/processo, contrato e operação. |
| 6 | P1 | Descoberta por OAB, importação em lote e revisão da carteira | Alta | 7–15 dias, com API apta | Alto. Reduz cadastro e encontra novas distribuições. Depende da fonte escolhida. | Cobrança por OAB/consulta/monitorado, conforme fornecedor. |
| 7 | P1 | Assinatura integrada no portal e documentos | Alta | 8–15 dias | Alto para contratação e procurações. Fecha a entrega de documentos. | Provedor, envelopes/assinaturas e suporte. |
| 8 | P1 | Ampliar cobertura de jurisprudência priorizada pela carteira | Alta | 10–20 dias por fonte piloto | Alto onde a cobertura atual é insuficiente. O fluxo de pesquisa já existe. | Acesso, ingestão, armazenamento, indexação e eventualmente IA. |
| 9 | P1, manutenção | Homologar calculadoras e cobrança existentes | Média | 3–6 dias por família/fluxo delimitado | Protege confiança e receita. Contar motores não comprova qualidade. | Revisor especializado e ambiente/provedor. |
| 10 | P2 | Funil comercial básico ligado ao cadastro atual | Média | 5–8 dias | Médio. Ajuda escritórios com volume de contatos; menor valor para carteira estável. | Baixo custo recorrente. |
| 11 | P2 | Triagem assistida/automática no WhatsApp | Alta | 8–15 dias após piloto estável | Médio/alto com volume de leads. Exige transição clara para pessoa e limites operacionais. | Zernio/WhatsApp, IA e suporte. |
| 12 | P2 | Consultas cadastrais/patrimoniais via fornecedor | Alta | 8–15 dias após contrato | Alto para um nicho de execução; incerto para o conjunto do produto. | Dados por consulta, créditos, auditoria e suporte. |
| 13 | P2 | Motor jurídico de prazo para um recorte específico | Muito alta | 15–30 dias + calendário/revisão | Alto potencial, custo e responsabilidade elevados. Não é lacuna de paridade comprovada na Jusfy. | Calendários, atualizações de regras e especialista contínuo. |
| 14 | P3 | Site simples por escritório | Média | 5–8 dias | Médio para aquisição, baixo para a rotina do caso. | Domínio, publicação e suporte. |
| 15 | P3 | Mapa gráfico das partes | Média | 4–7 dias após dados estruturados | Baixo para o piloto generalista; útil em casos complexos. | Qualidade da fonte de relações. |
| 16 | P3 | Marketplace de leads/diligências, e-mail hospedado, apps nativos, carteira/antecipação | Muito alta | Requer estudo próprio | Benefício não demonstrado para o estágio atual; exige operação além de desenvolvimento. | Aquisição, moderação, parceiros, infraestrutura e suporte. |

Para transformar esforço em dinheiro, use `dias de engenharia × custo diário carregado`, somando curadoria, contratação e consumo das integrações. O custo diário carregado inclui remuneração, encargos e estrutura. Não foi inventado um valor em reais nem presumido um plano comercial de fornecedor.

Compare fornecedores judiciais por custo mensal por escritório ativo e por processo efetivamente monitorado. Inclua descoberta por OAB, coleta inicial, histórico, atualizações, retries, documentos e webhooks na cotação. Para modelos, acompanhe custo editorial por peça usada; para IA e WhatsApp, custo por caso/atendimento concluído. São critérios de decisão propostos, não métricas já coletadas.

## 5. Sequência recomendada

1. Fechar recorrência DJEN e alertas. Em paralelo à decisão da fonte processual, produzir a curadoria dos primeiros modelos.
2. Entregar biblioteca, preenchimento e criação de tarefas a partir de publicações. As três entregas P0 de produto somam 12–21 dias de engenharia, sem a decisão de fonte nem curadoria jurídica. As faixas não são um calendário: revisão, disponibilidade da fonte e tarefas compartilhadas podem alterar o prazo.
3. Com cobertura e preço aprovados, entregar fonte processual piloto e depois OAB/importação. Só ampliar tribunais após conciliar resultados e custo na carteira piloto.
4. Assinatura integrada e expansão jurisprudencial conforme os bloqueios comerciais do piloto. Homologação de cálculos e cobrança acompanha as famílias/fluxos usados, sem esperar uma expansão geral.
5. Funil, WhatsApp e consultas patrimoniais entram conforme uso e receita. Motor de prazo jurídico merece escopo e revisão próprios.

O sucesso deve ser medido pelo trabalho concluído: tempo entre novidade e revisão, peça revisada produzida a partir de modelo, assinatura concluída, cobertura de processos e custo por escritório. A quantidade de menus ou modelos cadastrados não é uma boa medida de paridade.

## Verificação e limites

Foi feita navegação autenticada na Jusfy, captura seletiva de rede e análise offline pelo REA, além de leitura e buscas no código atual do Lume. Foram verificadas integridade das evidências, referências locais e coerência do plano. Nenhum recurso da Jusfy foi comprado, nenhuma consulta por crédito foi executada e nenhum processo/prazo/cliente foi criado.

Somente documentação e evidências locais foram adicionadas. Não foram executados lint, typecheck, testes, e2e, build, servidor ou banco temporário; não são necessários para esta entrega documental. A implementação futura deverá seguir os checks do repositório e solicitar autorização antes de iniciar recursos locais de teste.
