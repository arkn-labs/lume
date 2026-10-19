# Evidências do comparativo Lume e Jusfy

Investigação em 17/10/2026. Rótulos B identificam observações do navegador; K identifica código do Lume; F identifica fonte pública do fornecedor. Esses rótulos não são IDs REA. R01 e R02 são registros REA efetivamente produzidos nesta investigação.

## Navegador autenticado

O acesso foi confirmado pelo carregamento de áreas internas e respostas autenticadas, sem inserir novas credenciais. A aba do usuário foi reutilizada e devolvida a [Petições](https://app.jusfy.com.br/peticoes). Não foi criado nenhum processo, prazo, cliente, cobrança ou envelope. A pesquisa de modelo foi apenas uma busca; não houve download do documento.

As [observações locais](evidencias/observacoes.json) guardam texto de acessibilidade ou nota descritiva. Identificação do titular, OAB e parâmetros de token foram removidos dos textos. B18 exclui cartões com dados e relatos dos leads; B19 é uma nota sem os domínios sugeridos ao titular. A [captura da biblioteca](evidencias/peticoes.png) mostra a área acessada sem incluir credenciais.

| ID | Página/ação | O que sustenta | O que não sustenta |
| --- | --- | --- | --- |
| B01 | `/jusprocessos-v2/meus-processos` | Importação por OAB, progresso em 25%, adição por OAB/CNJ, promessa de publicação/andamento/e-mail. | Qualidade, prazo da coleta, cobertura e funcionamento de um processo monitorado. |
| B02 | `/jusprocessos-v2/meus-processos/adicao-cnj` | Inclusão em lote por separadores, OAB vinculada, 70 entradas mostradas na busca. | Quota definitiva da conta/plano ou sucesso de importação. |
| B03, B03a | `/jusprocessos/prazos/lista`, formulário sem envio | Lista/calendário, campos de prazo, cliente, responsável, status, data e agenda externa. | Motor automático de contagem jurídica, criação e entrega de lembretes. |
| B04, B04a | `/peticoes/visualizar/344269/` e catálogo | Classificação, prévia Office, botão de download, ligação para IA e listagem. | Qualidade jurídica e completude do arquivo. |
| B05 | Busca por “contestação” | Retorno de modelos na interface. | Relevância média do acervo, atualização editorial e número total de peças únicas. |
| B06, B07 | `/clientes` e ficha de cliente fictício já existente | Lista/quadro como opções, status, responsável e abas da ficha. | Funil configurável completo ou automações comerciais. |
| B08, B09 | `/assinaturas` e `/assinaturas/form` | Estados de documentos e etapas de preparação de assinatura. | Envio, ordem de assinantes, certificado e conclusão real. |
| B10 | `/assistente-whatsapp` | Oferta comercial de atendimento, triagem, distribuição e integração Google no plano apresentado. | Assistente funcionando nesta conta. |
| B11 | `/jusfypay/charges` | Painel autenticado, meios de pagamento anunciados e bloqueio por identificação. | Emissão, taxas efetivas aplicadas, liquidação e conciliação. |
| B12 | `/gpt` | Histórico/chat, resumo, geração, análise, personalização e botão WhatsApp. | Qualidade das respostas ou execução de uma peça. |
| B13 | `/jurisprudencia` | Busca por tema/peça, filtros e histórico. | Quantidade de decisões anunciada no banner e cobertura efetiva de tribunais. |
| B14 | `/meu-drive` | Pastas, upload, filtros, busca, lixeira e espaço anunciado. | Qualidade da indexação ou ciclo completo de um arquivo. |
| B15 | `/jusfinder/query` | Catálogo de consultas e consumo de créditos indicado. | Disponibilidade, exatidão e retorno de uma consulta. |
| B16 | `/calculadoras` | 15 entradas de calculadoras e suas famílias. | Fórmulas, abrangência, importação ou precisão. |
| B17 | `/page` | Assistente JusPage em quatro etapas, com opção de logo IA. | Publicação de um site e domínio próprio. |
| B18 | `/oportunidades` | Listagem, filtros e desbloqueio por crédito. | Qualidade dos leads ou conversão comercial. |
| B19 | `/space/domain` | Primeiro passo de escolha de domínio. | Contratação de domínio ou caixa de e-mail funcionando. |
| B20 | Carteira após a importação inicial | Lista com 164 processos e estados de sincronização; exemplos TJPE/TRF5 na primeira página. | Completude da carteira e igualdade entre encontrados e monitorados. |
| B21 | Ficha “Mapa do Caso” | Resumo, vínculo de cliente, pausa/exclusão, próximos prazos, movimentos, publicações e mapa de relações. | Dados completos do processo: os campos judiciais ainda estavam desconhecidos e o caso em sincronização. |
| B22, B23 | Abas de tarefas e documentos da ficha | Tarefas do processo e Drive incorporado com upload/documentos por processo. | Criação de tarefa/arquivo ou recuperação de documentos oficiais. |
| B24 | Aviso recebido durante a navegação | Mensagem de novo processo encontrado na OAB, com acesso à carteira. | Entrega de e-mail ou detecção recorrente de toda nova distribuição. |

## R01 Análise REA de contratos capturados

REA foi usado através de `inspect_web_network_capture` sobre o [HAR seletivo anonimizado](evidencias/contratos.har). A página estava acessível pela automação do navegador, mas nenhum endpoint CDP de loopback foi identificado nos processos locais. A captura usou a capacidade CDP do navegador; a análise REA foi offline. Não foi declarada uma inspeção direta da página pelo REA.

- Evidence ID: `ev_b7df8872ca77361362e4825868374a8232a24a4c5d77d28b17a7b52c6c157193`.
- Autoridade: `historical-reference`; confiança: `observed` dentro dos registros fornecidos.
- Adaptador: `har-schema/lossless-json`.
- SHA-256 do HAR: `7f7beaf75e3f6c9098845a22b8ea82fe26adebe54ca5c425c511ebcd42bb8cad`.
- 17 registros decodificados. [Evidência completa](evidencias/rea-contratos.json).

| Ordinais, base zero | Contrato observado | Conclusão limitada |
| --- | --- | --- |
| 0–2 | `GET /api/monitoring/info?complete=true` | Campos de importação por OAB, sincronização e monitoramento. Estado `searching`, zero CNJs sincronizados, monitoramento ainda falso. Identificação removida. |
| 3 e 9 | `POST /api/petitions/categories` | Taxonomia de área/tipo devolvida pelo servidor. |
| 4–7 e 10–16 | `POST /api/petitions` | Estados intermediários vazios, listas de dez resultados, paginação, classificação, score e snippets. Catálogo com `pages:1000`; busca com `pages:500`. |
| 8 | `GET /api/petitions/344269` | Metadados do arquivo `.doc`, classificação e URL de origem; coerentes com o iframe de prévia observado. |

Os HARs são recortes produzidos pelo analista. Não incluem cookies, cabeçalhos de autorização ou corpos de requisição. A identificação em respostas de monitoramento foi substituída antes da análise. Os corpos foram decodificados como JSON e reserializados, portanto seu tamanho é o tamanho retido e os bytes originais não foram preservados. Tempos de rede não foram medidos; valores zero no HAR são campos estruturais, não latência.

Houve evicção parcial do buffer de eventos em uma janela e um corpo de resposta indisponível na tentativa de retenção. O detalhe da petição também foi capturado em outro registro e está no ordinal 8. A [cobertura](evidencias/cobertura.json) registra a falha e o recorte. Não há base para inferir ausência de outros endpoints ou todas as regras de backend. REA não refez chamadas aos URLs e não atribui execução ao vivo ao HAR. A ligação dos cenários aos registros vem da observação do navegador.

## R02 Carteira descoberta e ficha processual

A descoberta terminou sua primeira etapa durante o trabalho. A listagem mudou para 164 processos e uma ficha passou a ser acessível. Um [segundo HAR](evidencias/processos.har) conserva seis contratos selecionados da rodada, sem alterar o primeiro arquivo nem sua identidade.

- Evidence ID: `ev_7824fbc095deb37f38b4acdb1debfc565becd95f312bb99b6c26fff09dd655d2`.
- SHA-256: `504cd90a76e0452897340ba4a697f7b40ffd657bce1f3e9ca1a6968102d9b1d4`.
- Autoridade `historical-reference`, seis registros, adaptador `har-schema/lossless-json`.
- [Evidência completa](evidencias/rea-processos.json) e [cobertura da rodada](evidencias/cobertura-processos.json).

| Ordinal | Resposta | O que demonstra |
| --- | --- | --- |
| 0 | `monitoring/info`, HTTP 200 | `hasMonitoring:true`, `syncedCnjs:0` e `totalCnjs:4` nesta resposta. |
| 1 | `monitoring/v4/lawsuit`, HTTP 200 | Lista, `total:164`, nove páginas e paginação. Não foi presumida equivalência semântica entre esse total e `totalCnjs` do endpoint de informações. |
| 2 | `monitoring/lawsuit-details/[id]`, HTTP 200 | Estrutura de detalhe `cnj`, associação OAB e `manageCase`. |
| 3 | `monitoring/lawsuit/[id]/steps`, HTTP 404 | Resposta daquela consulta durante a sincronização; mensagem removida, estrutura preservada. |
| 4 | `publications/[id]`, HTTP 404 | Resposta daquela consulta de publicações, ainda sem dados na ficha. |
| 5 | `monitoring/lawsuit/[id]?listType=all`, HTTP 200 | Lista vazia de movimentos no caso aberto. |

Os corpos da segunda rodada foram desidentificados com maior intensidade: strings substituídas salvo candidatos de enum de estado, e números substituídos salvo contadores/paginação. Por isso não permitem reconstruir os dados pessoais, textos das mensagens ou os valores detalhados dos processos. URLs mantêm os identificadores internos dos contratos e cabeçalhos/corpos de requisição foram omitidos. Essa transformação do produtor está registrada em cada entrada.

As respostas 404 e a lista vazia descrevem a amostra em sincronização; não comprovam defeito geral da Jusfy. A ficha confirma sua organização visual, mas não a qualidade dos movimentos coletados nem a frequência de atualização. Não foi acionado monitorar, pausar, excluir, vincular cliente ou adicionar documento.

## Código atual do Lume

Escopo: `apps/web/src`, serviços usados pelos componentes, migrações e documentação corroborada. As buscas negativas são limitadas a esse checkout. Não foi feita verificação do ambiente publicado, workers ativos, contas conectadas ou conteúdos ingeridos.

| ID | Implementação e local verificável | Conclusão |
| --- | --- | --- |
| K01 | [Ficha do caso](../../apps/web/src/components/vault-case-view.tsx), linha 246; [serviço judicial](../../apps/web/src/lib/application/judicial-service.ts), linhas 150, 197 e 266; [links](../../apps/web/src/lib/judicial/repositories/links.ts), linhas 110 e 148 | Vínculos, confirmação e atualização manual por caso. |
| K02 | [Assinaturas](../../apps/web/src/lib/judicial/repositories/subscriptions.ts), linha 94; [scheduler](../../apps/web/src/lib/judicial/jobs/scheduler.ts), linhas 40, 64 e 105; [confirmação](../../apps/web/src/lib/judicial/repositories/links.ts), linha 148 | Infraestrutura de recorrência. Busca `createSubscription` em `src` e scripts encontrou somente sua definição. A confirmação atual não cria assinatura. |
| K03 | [Factories de conectores](../../apps/web/src/lib/judicial/connectors/index.ts), linha 15; [DJEN](../../apps/web/src/lib/judicial/connectors/djen.ts), linhas 182, 206 e 214 | DJEN é a única factory judicial implementada; não consulta autos nem busca documentos. Outros contratos de fonte não provam integração. |
| K04 | [Evidência judicial](../../apps/web/src/lib/judicial/repositories/evidence.ts), linhas 201, 228 e 254; [eventos de notificação](../../apps/web/src/lib/notifications/contracts.ts), linha 23; [worker](../../apps/web/src/lib/notifications/worker.ts), linha 51 | Persistência, deduplicação, publicações/republicações e infraestrutura de notificações. `JudicialInbox` foi encontrado só na própria definição, sem montagem em uma tela. |
| K05 | [Agenda](../../apps/web/src/lib/application/agenda-service.ts), linha 100; [workspace](../../apps/web/src/components/agenda-workspace.tsx), linha 62; [manual](../manual-lume.md), linha 93 | Tarefas, reuniões e calendário. Ausência de motor jurídico de prazo é consistente com código e manual. |
| K06 | [Modelo Word](../../apps/web/src/lib/agent-profile.ts), linhas 48–76; [configuração](../../apps/web/src/components/agent-settings.tsx), linha 42; [navegação](../../apps/web/src/lib/navigation.ts) | Timbrado/estilo pessoal e legado, sem catálogo de peças localizado. |
| K07 | [Minutas](../../apps/web/src/lib/document-workflows.ts), linhas 169–193; [documentos](../../apps/web/src/lib/documents/service.ts), linha 48; [exportação](../../apps/web/src/lib/document-export.ts), linha 188; [capacidades](../../apps/web/src/lib/capabilities/contracts.ts), linhas 396 e 462 | Redação, fontes, editor, versões e exportação existentes. |
| K08 | [Cadastro](../../apps/web/src/lib/capabilities/agenda.ts), linhas 72–86; [ficha](../../apps/web/src/components/client-detail.tsx), linha 76; [lista/Kanban](../../apps/web/src/components/agenda-workspace.tsx), linhas 62 e 275 | Clientes existem. Estados fixos; Kanban é de tarefas, sem funil comercial configurável encontrado. |
| K09 | [Pesquisa](../../apps/web/src/components/jurisprudence-workspace.tsx), linhas 50–71; [serviço](../../apps/web/src/lib/application/research-service.ts), linha 219; [documento](../../apps/web/src/lib/application/research-document-service.ts), linha 131; [worker](../../apps/web/src/lib/research/worker.ts), linhas 46 e 131 | Jornadas atuais de pesquisa; cobertura depende de TJDFT/acervo STJ e operação. |
| K10 | [Catálogo de cálculos](../../apps/web/src/lib/calc/contracts.ts), linhas 91–108; [motor](../../apps/web/src/lib/calc/engine.ts), linhas 28–47 | 16 entradas e despacho real dos motores. Nenhuma conclusão de precisão apenas pelo catálogo. |
| K11 | [Honorários](../../apps/web/src/lib/honorarios/service.ts), linha 154; [emissão Asaas](../../apps/web/src/lib/asaas/charges.ts), linha 137; [webhooks](../../apps/web/src/lib/asaas/webhooks.ts), linha 49; [interface](../../apps/web/src/components/honorarios/asaas-charge.tsx), linha 82 | Cobrança via Asaas já implementada, além de controle manual de honorários. |
| K12 | [Portal gov.br](../../apps/web/src/components/client-portal/portal.tsx), linha 49; [migração assinatura](../../apps/web/db/postgres/0051_document_signatures.sql); [migração webhook](../../apps/web/db/postgres/0052_signature_webhooks.sql); [rotação](../../apps/web/src/lib/credential-rotation.ts), linha 12 | Fluxo manual e esquema legado, sem envelope/callback ativo localizado. Não significa ausência absoluta de base de dados. |
| K13 | [Capacidades do Cofre](../../apps/web/src/lib/capabilities/contracts.ts), linhas 189–361; [anexos](../../apps/web/src/lib/annexes.ts), linha 121 | Casos, documentos, acesso, busca e anexos reaproveitáveis. |
| K14 | [Portal do cliente](../../apps/web/src/lib/client-portal/service.ts), linhas 51, 111 e 193 | Compartilhamento publicado, arquivos, cobranças e revogação. |
| K15 | [Rollout WhatsApp](../../apps/web/src/lib/whatsapp/rollout.ts), linha 5; [capacidades](../../apps/web/src/lib/capabilities/whatsapp.ts), linhas 4–20; [worker](../../apps/web/src/lib/whatsapp/worker.ts), linhas 43 e 127; [envio](../../apps/web/src/lib/whatsapp/send.ts), linhas 28 e 49 | Caixa, recepção e envio. Não foram encontrados gerador automático de resposta, triagem e distribuição. |
| K16 | Inventário de rotas e [navegação](../../apps/web/src/lib/navigation.ts); busca por provedores/termos de consulta cadastral/patrimonial, domínio, site de escritório e descoberta OAB em `src` | Não foram localizados serviços equivalentes a JusFinder, construtor de site, marketplace e descoberta de carteira por OAB. CPF/CNPJ em cadastro/Asaas não provam consulta patrimonial. |
| K17 | [Capacidades Google](../../apps/web/src/lib/capabilities/google.ts), linhas 171–286; [Calendar](../../apps/web/src/lib/google/calendar/service.ts), linha 177; [Gmail](../../apps/web/src/lib/google/gmail/service.ts), linha 384; [Drive](../../apps/web/src/lib/google/drive/service.ts), linha 260 | Integrações existentes, condicionadas a conexão e operação. |
| K18 | [Tarefas de caso](../../apps/web/src/lib/case-tasks/contracts.ts), linha 22; [mensagens](../mensagens.md); [README do app](../../apps/web/README.md) | Colaboração por caso, mensagens e PWA. Mensagens foi verificada em escopo menor que os módulos prioritários. |

O README da raiz afirma que Honorários ainda não emite cobrança bancária, mas a interface, serviço Asaas e manual atual mostram implementação posterior. O plano competitivo de 03/10 e documentos judiciais antigos também contêm descrições superadas. Foram usados como histórico, não como inventário atual. Não foram reescritos nesta entrega.

## Fontes públicas e inferências

- F01: [Manual de Processos da Jusfy](https://help.jusfy.com.br/manual-de-uso-jusprocessos), identificado pela página como atualizado em 03/09/2026 e consultado em 17/10/2026. Corrobora funções internas não acessíveis enquanto a importação está pendente. A inconsistência sobre limites foi preservada no comparativo.
- F02: [Visão oficial das ferramentas Jusfy](https://help.jusfy.com.br/conhe%C3%A7a-as-ferramentas-e-solu%C3%A7%C3%B5es-da-jusfy), identificada como 12/08/2026. Orientou o inventário de áreas; não substitui ensaio de funcionamento.
- F03: [API pública DataJud, CNJ](https://www.cnj.jus.br/sistemas/datajud/api-publica/). A proposta de usá-la como enriquecimento é uma inferência arquitetural; não foi integrado nem consultado um processo nesta investigação.

Prioridades, esforços, tamanho do acervo inicial e critérios de piloto são escolhas de planejamento. Não são comportamento observado da Jusfy, métricas de usuários nem resultados de testes do Lume.

## Fechamento das perguntas

| Pergunta original | Estado |
| --- | --- |
| Existe acesso autenticado à Jusfy? | Respondida, com telas internas, contratos e captura. |
| Acompanhamento processual foi mapeado primeiro? | Respondida; fluxos OAB/CNJ, descoberta de carteira, aviso e ficha observados. Completude dos movimentos e entrega recorrente/e-mail permanecem parcialmente respondidas. |
| Modelos de petição foram mapeados? | Respondida para catálogo, busca, metadados, prévia e CTA de IA. Qualidade jurídica e personalização real não ensaiadas. |
| O que o Lume já implementa? | Respondida por inspeção estática, com condições operacionais separadas. Funcionamento publicado não verificado. |
| O que falta e qual a ordem de implementação? | Respondida como proposta no comparativo e plano, com faixas e dependências. Cotação externa e ROI medido permanecem em aberto. |
