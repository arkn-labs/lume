# Lume: o que temos e o que falta para advogados e grupos de associados

Auditoria de produto em 12/10/2026. Repositório K5, `HEAD d84628f2fdd59b20f4c05fa3bf1e64d9651eb2fd`, branch `feat/landing-auth-pages` e working tree observada. Público: advogado individual e grupos de 2 a 15 advogados que colaboram por caso.

## Diagnóstico

O Lume já tem uma base ampla: documentos por caso, OCR/busca, assistente com ferramentas e confirmações, cronologias/minutas, editor e versões, referências jurídicas, tarefas pessoais e compartilhadas, CRM, agenda, honorários, propostas, sete cálculos e portal do cliente. Há implementações de Google, WhatsApp, mensagens, cobrança Asaas, assinatura SaaS/créditos e infraestrutura de operação.

O trabalho mais útil agora é concluir jornadas e comprovar integrações. Os gaps centrais são confiança nas citações, contenção de custo antes da execução, homologação de pagamento, publicações conciliadas, contagem determinística de prazos, relatórios financeiros e colaboração demonstrada com 2-15 advogados.

**Decisão do usuário nesta auditoria:** manter escritórios pessoais com associados por caso. Não propor migração para escritório com vários membros, papéis globais, carteira centralizada ou saldo coletivo obrigatório. A ausência dessas estruturas é uma escolha de produto. Clientes, agenda pessoal, memória, biblioteca e integrações continuam pessoais; o conteúdo compartilhado depende de participação e autorização no caso.

## Como as referências entram no produto

| Referência | O que aproveitar no Lume | O que o Lume já oferece | Próxima lacuna útil |
| --- | --- | --- | --- |
| Projuris | Continuidade da operação e próximos passos do caso | CRM, casos, documentos, tarefas, agenda, honorários e portal | Publicação revisada → tarefa/prazo → documento → entrega e controle |
| Jusfy | Ferramentas de execução com entradas e resultados claros | IA, sete cálculos, propostas, pesquisa, cobrança e integrações | Homologação, memória de cálculo, orçamento de créditos e consultas com demanda confirmada |
| Jusbrasil | Pesquisa rastreável, fontes e compreensão de movimentações | Web/acervo, referências congeladas por caso, avaliações e IA | Identidade/trecho conferidos, cobertura mensurada e acompanhamento confiável |

A análise dos concorrentes anterior distinguiu comportamento observado de declarações públicas. Não houve teste autenticado deles; não existe prova aqui de equivalência de qualidade ou cobertura.

Fontes públicas consultadas na análise anterior: [ecossistema Projuris](https://www.projuris.com.br/), [processos Jusfy](https://help.jusfy.com.br/manual-de-uso-jusprocessos), [consultas JusFinder](https://help.jusfy.com.br/manual-de-uso-jusfinder-da-jusfy), [pesquisa Jusbrasil](https://suporte.jusbrasil.com.br/hc/pt-br/articles/360041544752-Como-fazer-busca-de-Jurisprud%C3%AAncia-no-Jusbrasil). O relatório REA completo permanece no workspace desta conversa. Consultas cadastrais/patrimoniais foram documentadas na Jusfy; histórico judicial de pessoa/empresa no Jusbrasil é um escopo distinto.

## O que mudou desde o plano de 03/10

- O plano competitivo dizia que não havia calculadoras jurídicas. Hoje existem sete tipos e propostas versionadas com referências OAB PE/RS; LUM-12 está Done. A documentação registra testes afetados e e2e aprovados na entrega, além de limites de execução integral e conectividade BCB. Isso é evidência histórica, não um reteste desta auditoria.
- A cobrança Asaas foi implementada depois do plano antigo. Emissão/reconciliação/webhook existem; homologação sandbox real ainda precisa de prova. AbacatePay continua sendo outra integração, para a assinatura do Lume e créditos.
- A colaboração ganhou tarefas e páginas por caso. O modelo 1:1 de escritório permanece intencional, e foi reafirmado nesta conversa.
- A orientação de assinatura manual gov.br está no portal. Ainda falta pedido/checklist e acompanhamento da versão devolvida e conferida.
- Pesquisa, acervo e referências já existem. “Construir pesquisa do zero” não descreve o trabalho restante.
- Há trabalho local de Labs/visual e pesquisa de modelos jurídicos. O catálogo local e não versionado em `docs/pesquisa-ia-juridica-2026-10-12/` é planejamento; não foi contado como feature implementada.

## Matriz do que temos

**Implementado** significa UI/entrada e domínio/persistência identificados no código, não homologação em produção nesta data. **Parcial** indica jornada, escopo ou experiência incompletos. **Configuração/homologação** indica código dependente de serviço/flag/credencial ou prova externa. **Ausente no escopo pesquisado** é uma busca limitada nos módulos relacionados; não é declaração de inexistência em qualquer lugar.

Caminhos abaixo são relativos à raiz do K5. A matriz estruturada está em [matriz-funcionalidades.json](matriz-funcionalidades.json). As referências identificam arquivos locais na baseline e na working tree observadas; não implicam que os documentos não versionados estejam disponíveis no GitHub.

| Recurso | Estado | O que temos | Trabalho restante / limite | Evidência |
| --- | --- | --- | --- | --- |
| F01 · Conta e escritório pessoal | Implementado | Conta, sessão, isolamento e provisionamento de um escritório por advogado. | Modelo escolhido; escritório compartilhado não é gap. | `apps/web/src/lib/session.ts:10; apps/web/src/lib/offices.ts:5; apps/web/db/postgres/0059_associate_access.sql:3` |
| F02 · Associados e convites | Implementado | Associação mútua, convite por e-mail identificado e link manual, expiração e revogação. | Entrega automática de convite não implementada. | `apps/web/src/lib/collaboration/service.ts:41; docs/colaboracao.md:5` |
| F03 · Casos e permissões de pastas | Implementado | Dono e participantes; pastas públicas, privadas e restritas; revogação de acesso. | Preservar privacidade e propriedade individual. | `apps/web/db/postgres/0059_associate_access.sql:38; docs/colaboracao.md:11` |
| F04 · Páginas e tarefas compartilhadas do caso | Implementado | Páginas, responsáveis, versões, confirmações e avisos ligados ao caso. | Validar jornadas e carteira com 2-15 associados. | `apps/web/src/lib/case-tasks/service.ts:119; apps/web/db/postgres/0090_case_collaboration.sql` |
| F05 · Clientes e CRM | Parcial | Contatos, endereço, áreas jurídicas, etapas e vínculos com casos. | Faltam origem do contato, próxima ação e motivo de encerramento. LUM-33. | `apps/web/src/lib/application/agenda-service.ts:36; apps/web/src/lib/capabilities/agenda.ts` |
| F06 · Tarefas e agenda | Implementado | Tarefas, calendário, reuniões e datas manuais; agenda pessoal e tarefas compartilhadas do caso são distintas. | Não equivale a cálculo de prazo processual. | `apps/web/src/lib/application/agenda-service.ts:107; apps/web/src/lib/case-tasks/contracts.ts:20` |
| F07 · Início e próximos passos | Parcial | Lista documentos/casos acessíveis e tarefas vencidas até hoje. | Consolidar próximos vencimentos de casos acessíveis sem acesso à carteira privada de terceiros. | `apps/web/src/lib/home-overview.ts:15; apps/web/src/lib/home-overview.ts:23` |
| F08 · Prazos processuais | Ausente no escopo pesquisado | Há datas manuais; não foi encontrado motor de contagem processual. | LUM-27; motor determinístico e calendário por tribunal, com confirmação. | `docs/manual-lume.md:91; apps/web/src/lib/capabilities/agenda.ts:139` |
| F09 · Publicações DJEN | Parcial / homologação | Conector, filas, scheduler, vínculos e alertas. | Captura por OAB/UF e produção conciliada não comprovadas. LUM-25. | `apps/web/src/lib/judicial/connectors/djen.ts:187; docs/infra-judicial-implementacao.md:21` |
| F10 · Revisão de publicações | Parcial | Componentes/alertas existentes; o ciclo revisada/gerou tarefa não está concluído. | Completar fluxo com LUM-25/LUM-27 sem confundir alerta com revisão. | `apps/web/src/components/judicial-inbox.tsx:49; apps/web/src/components/vault-case-view.tsx:243` |
| F11 · Andamentos judiciais | Ausente no escopo pesquisado | Há base e tabelas, sem produtor/adaptador homologado de andamentos. | LUM-26 e LUM-30; escolher tribunal piloto. | `docs/infra-judicial-implementacao.md:81` |
| F12 · Cofre e OCR | Implementado / configuração | Upload, pastas, versões, PDF/DOCX/EML/XLSX/CSV/TXT/imagens e OCR assíncrono. | Requer workers; limites de expansão/cota LUM-18 e OCR de chat LUM-43. | `apps/web/src/lib/application/uploads-service.ts:45; apps/web/src/lib/document-extraction.ts:36` |
| F13 · Busca por conteúdo | Parcial | Busca híbrida por conteúdo via agente/API; busca global da UI usa nomes e títulos. | Falta experiência explícita de busca de trechos na UI. | `apps/web/src/lib/knowledge/retrieval.ts:22; apps/web/src/lib/office-search.ts:18` |
| F14 · Assistente e ferramentas | Implementado | Chat, anexos, voz, ferramentas, confirmações e limites de execução. | Há bugs/validações em LUM-43/LUM-49/LUM-51; não reabrir Done sem reprodução. | `apps/web/src/lib/ai-tasks.ts:61; apps/web/src/lib/application/approvals-service.ts:176` |
| F15 · Memória e modelos | Implementado / configuração | Memória pessoal e modelos por tarefa administrados na plataforma; Honcho opcional. | Memória compartilhada global não é requisito; contrato Honcho em LUM-7. | `apps/web/src/lib/agent-profile.ts:50; apps/web/src/lib/ai-tasks.ts:20; apps/web/README.md` |
| F16 · Cronologia e minutas | Implementado | Cronologia com trechos/fontes e minutas com informação faltante explícita e revisão humana. | Limites de cobertura devem ficar visíveis; biblioteca curada em LUM-23. | `apps/web/src/lib/document-workflows.ts:117; apps/web/src/lib/document-workflows.ts:135` |
| F17 · Editor, versões e exportação | Implementado | Editor, versões e PDF/DOCX de documentos pessoais e páginas de caso; estilo do modelo selecionado. | Há controles de versão/acesso; falta exigir conferência registrada das citações de autoridade antes da saída. | `apps/web/src/components/document/document-workspace.tsx:293; apps/web/src/app/api/artifacts/[id]/export/route.ts:11; apps/web/src/app/api/cases/[caseId]/pages/[pageId]/export/route.ts:8` |
| F18 · Citações e sustentação | Parcial / configuração | Origem/status de citações, checklist por versão e revisão por TypeSafe. | Fonte vinculada não prova conteúdo conferido. Aba de revisão oculta em páginas compartilhadas. LUM-17/LUM-49. | `apps/web/src/lib/citations/review.ts:14; apps/web/src/lib/typesafe/contracts.ts:9; apps/web/src/lib/document-human-review.ts:12; apps/web/src/components/document/document-workspace.tsx:365` |
| F19 · Pesquisa de jurisprudência | Parcial / configuração | Web/provedor/Exa, fontes STJ/TJDFT habilitadas por operador, acervo e histórico pessoal. | Cobertura, identidade e trecho precisam ser medidos. LUM-31. | `apps/web/src/lib/research/jurisprudence-score.ts:56; apps/web/src/lib/application/research-service.ts:291` |
| F20 · Referências nos casos | Implementado | Julgados fixados no caso com versões, finalidade e acesso conforme fontes/participação. | Histórico pessoal continua pessoal, por decisão do modelo. | `apps/web/src/lib/research/case-references.ts:76; CONTEXT.md` |
| F21 · Pesquisa de marcas | Implementado / homologação | WIPO por nome/logotipo com execução externa; INPI legado removido. | Revalidar fluxo publicado e condições operacionais da fonte; não prometer disponibilidade de marca. | `docs/implementacao-pesquisa-marcas.md:39; apps/web/README.md:5` |
| F22 · Cálculos jurídicos | Implementado em beta | Sete tipos, aritmética decimal, índices, histórico, versões e PDF/CSV/JSON. | LUM-12 já Done. Ampliar corpus/limites; não reconstruir módulo nem afirmar cálculo completo de toda especialidade. | `apps/web/src/lib/calc/contracts.ts:64; apps/web/src/lib/calc/service.ts:15; apps/web/src/lib/calc/engine.ts` |
| F23 · Honorários e recebimentos | Implementado | Parcelas, recebimentos parciais, saldo, correções, cancelamento e idempotência. | Financeiro pessoal com consulta autorizada de valores vinculados a caso. | `apps/web/src/lib/honorarios/service.ts:80; apps/web/src/lib/honorarios/service.ts:170` |
| F24 · Propostas de honorários | Implementado | Composição, versões, referências OAB PE/RS, contratação/êxito e criação explícita de parcelas. | Não equivale a assinatura ou gestão completa de contratos. | `apps/web/src/lib/honorarios/quotes.ts; apps/web/src/lib/honorarios/catalog.ts:45; docs/honorarios.md:15` |
| F25 · Cobrança de clientes Asaas | Implementado / homologação | Conexão por escritório, emissão, cancelamento, reconciliação e webhooks. | Fluxo real sandbox/público não foi comprovado nesta auditoria; separar de AbacatePay. | `apps/web/src/lib/asaas/charges.ts; docs/plano-integracao-asaas.md:123` |
| F26 · Relatórios financeiros | Ausente no escopo pesquisado | Lista e totais existem; relatório por recebimento/período e CSV gerencial não encontrados. | LUM-29; distinguir próprios/compartilhados e vencimento/recebimento. | `apps/web/src/lib/honorarios/service.ts:97; docs/honorarios.md:37` |
| F27 · Despesas e horas | Ausente no escopo pesquisado | Proposta admite componentes, mas não é registro operacional de despesas/timesheet. | LUM-32. | `apps/web/src/lib/honorarios/pricing.ts; docs/honorarios.md:21` |
| F28 · Portal do cliente | Implementado | Convite/login próprio, arquivos publicados, uploads, comprovantes e cobranças escolhidas. | Sem acesso a documentos internos automaticamente. | `apps/web/src/lib/client-portal/service.ts:66; apps/web/src/lib/client-portal/service.ts:111` |
| F29 · Pedidos e assinatura manual rastreada | Parcial | Orientação gov.br, envio/devolução de PDF e conferência pelo advogado. | Faltam checklist/pedidos e estados por versão. LUM-28; assinatura integrada não existe. | `apps/web/src/components/client-portal/portal.tsx:49; apps/web/docs/portal-cliente.md:15` |
| F30 · Google | Implementado / homologação | Calendar pessoal, Gmail, Drive e Docs com OAuth/worker e ações controladas. | LUM-22; configuração, verificação e homologação atual não revalidadas. | `docs/integracao-google.md:1; apps/web/src/lib/google` |
| F31 · WhatsApp | Implementado / piloto | Zernio, caixa e ferramentas atrás de Flagship por escritório. | Homologar piloto real sem pressupor escritório com múltiplos membros. | `apps/web/src/lib/whatsapp/rollout.ts:5; apps/web/docs/integracao-whatsapp.md:72` |
| F32 · Mensagens e e-mail externo | Implementado / configuração | Compartilhar versões e conversar; e-mail de saída com serviço configurado. | Resposta recebida por e-mail não é importada. | `docs/mensagens.md:9; docs/mensagens.md:39` |
| F33 · Notificações | Implementado / configuração | Caixa in-app, lembretes e Web Push respeitando autorização e revogação. | Requer worker/chaves VAPID. LUM-52. | `apps/web/src/lib/notifications/worker.ts:66; apps/web/src/lib/notifications/contracts.ts` |
| F34 · Plano SaaS e créditos | Implementado / homologação | AbacatePay, créditos, registros de uso, pacotes e administração. | LUM-14/LUM-15/LUM-16; reserva prévia e cobrança real pendentes de comprovação. | `apps/web/src/lib/billing/credits.ts:103; apps/web/src/lib/billing/office-billing.ts; docs/validacao-abacatepay.md:3` |
| F35 · Autogestão da assinatura | Parcial | Tela de plano/checkout; recorrência/cancelamento dependem da administração. | Definir UX comercial e regra de uso/inadimplência sem confundir saldo pré-pago com validade do plano. | `apps/web/src/components/billing-panel.tsx:76; apps/web/src/lib/billing/platform-billing.ts:50` |
| F36 · Segurança e legal | Parcial / validação | Sessões, isolamento, rate limit, verificação/Turnstile condicionais, termos, exportação e exclusão. | LUM-5/7/9/18/19/57. MFA e política atualizada dos serviços precisam de trabalho. | `apps/web/src/lib/auth-core.ts:36; apps/web/src/lib/office-export.ts; apps/web/src/lib/office-deletion.ts` |
| F37 · Infraestrutura e operação | Implementado / validação | Cloudflare, PostgreSQL, armazenamento, filas, CI, monitoramento e runbooks. | Existência não prova estabilidade atual, restauração ou homologação de todas as integrações. | `docs/observability-readiness-2026-09-29.md; docs/processadores-cloudflare.md; .github/workflows` |
| F38 · Onboarding e suporte | Implementado | Tour, vídeos, tutorial e feedback com estado visível. | LUM-10 deve medir ativação e retenção com associados. | `docs/onboarding.md:3; apps/web/src/lib/onboarding.ts` |
| F39 · WebMCP e capabilities | Implementado | Operações do navegador autenticado e ferramentas do agente com sessão/origem/permissão. | Não é API pública externa com chaves nem conector MCP remoto. | `apps/web/src/lib/webmcp/adapter.ts:28; apps/web/src/app/api/capabilities/[name]/route.ts:15` |
| F40 · Anúncios | Parcial / piloto | Conexão/validação OpenAI Ads atrás de flag. | Não há gestão completa de campanhas; expansão depende de piloto/demanda. | `apps/web/src/lib/ads/rollout.ts:4; apps/web/docs/integracao-anuncios.md:15` |
| F41 · Revisão estruturada de contratos | Ausente no escopo pesquisado | O chat pode analisar documentos, mas não foi localizado fluxo dedicado de cláusulas/riscos/obrigações. | Evolução opcional; catálogo local não versionado é planejamento, não implementação. | `apps/web/src/lib/document-workflows.ts` |
| F42 · Consultas cadastrais/patrimoniais e peticionamento | Ausente no escopo pesquisado | Sem integração homologada para consultas CPF/CNPJ patrimoniais, score ou protocolo automático. | Discovery de demanda/fontes para consultas; não confundir anexos PJe com protocolo. | `docs/infra-judicial-implementacao.md; docs/documentos-legais.md` |

## As jornadas que precisam fechar

### Documento até cliente

O caminho base existe: abrir caso, subir/processar documento, gerar análise/cronologia/minuta, revisar, salvar versão e publicar/entregar. A confiança depende de conferir o que a citação realmente sustenta. O REA dos concorrentes mostrou descrições públicas de IA; o código do Lume revela os controles concretos e seus estados. Uma fonte vinculada, um score de pertinência ou uma autorização de leitura não equivale a conferir identidade e conteúdo jurídico.

LUM-49/LUM-17 cobrem a conferência. LUM-64 (N04) exige conferência automática aceita ou conferência humana documentada das citações de autoridade antes de exportar/publicar a versão, em documentos pessoais e páginas compartilhadas. Confirmar um aviso sem conferir a fonte não basta. Os estados off, indisponível, parcial e não conferido precisam aparecer honestamente; o checklist existente deve ser reaproveitado e estendido à página compartilhada.

### Publicação até ação

Conector, instalação, filas, vínculos e alertas são uma base. Ainda faltam captura/homologação por OAB, revisão operacional da publicação, memória determinística do prazo e produtor de andamentos. Reusar LUM-25/26/27/30. Não contar prazo com LLM; usar calendário e regra versionados, escopo piloto e confirmação do advogado, conforme o plano existente.

A revisão precisa registrar recebida, revisada, gerou tarefa e descartada, além de procedência, datas, falhas e última coleta. Um alerta não comprova que a publicação foi revisada.

### Colaboração entre associados

A base de participação, pastas e tarefas está implementada. O incremento é testar o trabalho com grupos de 2-15 em carteiras compartilhadas, convites, responsáveis, alterações concorrentes e revogação. O Início deve mostrar próximos passos dos casos autorizados, incluindo futuros, sem virar uma visão irrestrita da carteira dos colegas.

Não compartilhar CRM pessoal, memória, integração Google ou credenciais automaticamente. Encerrar uma associação não dá a outra pessoa poder para assumir pastas privadas ou valores particulares. Documentar o que fica acessível e a continuidade dos registros já autorizados.

### Honorário até recebimento

Parcelamento, baixas, estornos, proposta e cálculo existem. Cobrança manual e Asaas são caminhos distintos; emissão Asaas precisa de homologação real ou deve permanecer restrita até haver prova. Os relatórios precisam distinguir data de vencimento de data de recebimento e valores próprios de valores consultáveis por participação no caso. LUM-29/32 cobrem relatórios, despesas e horas.

Assinatura SaaS, crédito de IA e honorário do cliente têm fluxos e regras diferentes. Não usar sucesso do checkout AbacatePay como prova do Asaas, nem criação de cobrança como prova de recebimento.

## Ordem recomendada

1. **Beta seguro e mensurável.** Concluir restauração, DPA, controles de conta e critérios dos tickets ativos. Medir documento útil e colaboração por caso. Esta auditoria não revalidou um GO de produção.
2. **Abertura paga.** Reserva/reconciliação de créditos, prova AbacatePay, Asaas homologado ou restrito, conferência de citações, limites de upload/cota, política aplicável e decisão de preço por advogado.
3. **Ciclo recorrente.** DJEN conciliado, revisão de publicação, prazo determinístico piloto, portal com pendências, relatórios, próximos passos, busca por trechos e convite mais claro.
4. **Expansão por demanda.** Primeiro andamento, acervo seletivo, CRM, despesas/horas, importação revisável e discovery de consultas/revisão contratual. Assinatura integrada, protocolo e campanhas não devem ser considerados entrega existente.

Os quatro marcos atuais do Linear são reutilizados. Datas e responsáveis existentes são preservados; os incrementos futuros entram em Backlog. Prioridade não substitui compromisso de prazo. Os 14 itens novos não são 14 frentes simultâneas.

## Tickets existentes reaproveitados

O baseline tinha 56 issues: 21 Done, 5 In Progress, 26 Backlog e 4 Todo. Nenhuma será encerrada só porque encontramos código. Bugs ativos e suas atribuições serão preservados. A regra “Como trabalhamos” do Linear pede um marco por issue de produto, uma área, critério de saída verificável e prova no runtime publicado para itens externos.

| Issue | Tema | Marco | Reconciliação |
| --- | --- | --- | --- |
| [LUM-5](https://linear.app/lume-labs/issue/LUM-5) | Restauração real e RPO/RTO | 1 | Já em Todo; validar ambiente publicado, sem assumir ensaio realizado. |
| [LUM-7](https://linear.app/lume-labs/issue/LUM-7) | DPA da Honcho | 1 | Já em andamento; acompanhar contrato e fluxos efetivamente usados. |
| [LUM-9](https://linear.app/lume-labs/issue/LUM-9) | Verificação de e-mail/Turnstile | 1 | Código existe; concluir prova publicada. |
| [LUM-10](https://linear.app/lume-labs/issue/LUM-10) | Beta e ativação | 1 | Incluir advogados individuais e grupos de associados no modelo escolhido. |
| [LUM-14](https://linear.app/lume-labs/issue/LUM-14) | Reserva de créditos | 2 | Urgent existente; completar reserva e reconciliação em execuções concorrentes. |
| [LUM-15](https://linear.app/lume-labs/issue/LUM-15) | AbacatePay real | 2 | Prova de assinatura/créditos; separada de homologação Asaas. |
| [LUM-16](https://linear.app/lume-labs/issue/LUM-16) | Preço e pacotes por advogado | 2 | Atualizar contexto; usar ativação e custo do beta, não paridade nominal. |
| [LUM-17](https://linear.app/lume-labs/issue/LUM-17) | Identidade e trechos de citações | 2 | Distinguir pertinência, autenticidade e conteúdo conferido; ligada a LUM-49. |
| [LUM-18](https://linear.app/lume-labs/issue/LUM-18) | Expansão de arquivos e cotas | 2 | Limite de bytes de upload não basta para expansão DOCX/XLSX. |
| [LUM-20](https://linear.app/lume-labs/issue/LUM-20) | Desempenho | 2 | Medições no título são históricas; reavaliar antes de declarar correção. |
| [LUM-19](https://linear.app/lume-labs/issue/LUM-19) | MFA ou passkey individual | 2 | Dono de escritório pessoal e administração da plataforma; papéis herdados corrigidos. |
| [LUM-22](https://linear.app/lume-labs/issue/LUM-22) | Google OAuth | 2 | Concluir homologação/configuração ou restringir o recurso. |
| [LUM-23](https://linear.app/lume-labs/issue/LUM-23) | Modelos curados | 2 | Estilo/template próprio já existe; faltam catálogo curado e revisão. |
| [LUM-49](https://linear.app/lume-labs/issue/LUM-49) | Conferência de citações | 1 | Trabalho em andamento; preservar status/assignee. |
| [LUM-57](https://linear.app/lume-labs/issue/LUM-57) | Sessão/CSP/cache | 2 | Controles já rastreados; manter prioridade existente. |
| [LUM-25](https://linear.app/lume-labs/issue/LUM-25) | DJEN | 3 | Acrescentar caixa de revisão e ligação da publicação à ação. |
| [LUM-26](https://linear.app/lume-labs/issue/LUM-26) | Tribunal piloto | 3 | Escolher pela carteira autorizada e demanda, não facilidade técnica. |
| [LUM-27](https://linear.app/lume-labs/issue/LUM-27) | Prazos determinísticos | 3 | Reusar tarefa/agenda; preservar bloqueios por DJEN/tribunal piloto. |
| [LUM-28](https://linear.app/lume-labs/issue/LUM-28) | Portal e assinatura manual | 3 | Orientação gov.br já existe; restam pedido, checklist e estado por versão. |
| [LUM-29](https://linear.app/lume-labs/issue/LUM-29) | Relatórios financeiros | 3 | Não confundir totais de vencimento com fluxo recebido por período. |
| [LUM-30](https://linear.app/lume-labs/issue/LUM-30) | Primeiro andamento | 4 | Há esquema/fila; falta produtor real homologado. |
| [LUM-31](https://linear.app/lume-labs/issue/LUM-31) | Jurisprudência | 4 | Há pesquisa/acervo/refêrencias; expandir cobertura e prova das fontes. |
| [LUM-32](https://linear.app/lume-labs/issue/LUM-32) | Despesas e horas | 4 | Composição da proposta não é timesheet/registro operacional. |
| [LUM-33](https://linear.app/lume-labs/issue/LUM-33) | CRM leve | 4 | Completar origem, próxima ação e motivo; preservar CRM pessoal. |

LUM-43/49/51/60 continuam como trabalhos ativos. LUM-52/55/57/58, os Done e os itens de qualidade existentes também são preservados; não há reconstrução do backlog inteiro nem tickets substitutos.

## Itens novos publicados no Linear

Os critérios completos, fontes, dependências e distinção entre entrega e discovery estão em [backlog.json](backlog.json). Os IDs e URLs publicados estão em [linear-sync.json](linear-sync.json). Foram criados 14 itens em Backlog, ajustadas 16 issues existentes e reconciliadas as descrições dos quatro marcos, preservando status, responsáveis e datas.

| Issue / chave local | Resultado priorizado | Prioridade | Marco | Dependência principal |
| --- | --- | --- | --- | --- |
| [LUM-61](https://linear.app/lume-labs/issue/LUM-61/validar-colaboracao-entre-2-e-15-advogados-associados-por-caso) · N01 | Validar colaboração entre 2 e 15 advogados associados por caso | High | 2 | — |
| [LUM-62](https://linear.app/lume-labs/issue/LUM-62/mostrar-proximos-passos-dos-casos-proprios-e-compartilhados-no-inicio) · N02 | Mostrar próximos passos dos casos próprios e compartilhados no Início | Medium | 3 | — |
| [LUM-63](https://linear.app/lume-labs/issue/LUM-63/permitir-busca-por-trechos-do-cofre-na-interface) · N03 | Permitir busca por trechos do Cofre na interface | Medium | 3 | — |
| [LUM-64](https://linear.app/lume-labs/issue/LUM-64/exigir-conferencia-registrada-das-citacoes-antes-de-exportar) · N04 | Exigir conferência registrada das citações antes de exportar | High | 2 | — |
| [LUM-65](https://linear.app/lume-labs/issue/LUM-65/ampliar-a-validacao-independente-dos-sete-calculos-e-seus-limites) · N05 | Ampliar a validação independente dos sete cálculos e seus limites | Medium | 3 | — |
| [LUM-66](https://linear.app/lume-labs/issue/LUM-66/homologar-o-asaas-ou-restringir-sua-emissao-ate-a-validacao) · N06 | Homologar o Asaas ou restringir sua emissão até a validação | High | 2 | — |
| [LUM-67](https://linear.app/lume-labs/issue/LUM-67/atualizar-politicas-para-integracoes-posteriores-a-versao-11) · N07 | Atualizar políticas para integrações posteriores à versão 1.1 | High | 2 | — |
| [LUM-68](https://linear.app/lume-labs/issue/LUM-68/homologar-o-piloto-de-whatsapp-com-envio-e-webhook-reais) · N08 | Homologar o piloto de WhatsApp com envio e webhook reais | Medium | 3 | [LUM-67](https://linear.app/lume-labs/issue/LUM-67) |
| [LUM-69](https://linear.app/lume-labs/issue/LUM-69/entregar-convites-de-associacao-por-e-mail-com-rastreamento) · N09 | Entregar convites de associação por e-mail com rastreamento | Medium | 3 | — |
| [LUM-70](https://linear.app/lume-labs/issue/LUM-70/preparar-importacao-revisavel-de-clientes-e-casos-por-csv) · N10 | Preparar importação revisável de clientes e casos por CSV | Medium | 4 | — |
| [LUM-71](https://linear.app/lume-labs/issue/LUM-71/explicar-o-orcamento-de-creditos-antes-de-tarefas-longas) · N11 | Explicar o orçamento de créditos antes de tarefas longas | Medium | 2 | LUM-14 |
| [LUM-72](https://linear.app/lume-labs/issue/LUM-72/alinhar-manuais-ao-modelo-de-escritorios-pessoais-e-associados) · N12 | Alinhar manuais ao modelo de escritórios pessoais e associados | Medium | 2 | — |
| [LUM-73](https://linear.app/lume-labs/issue/LUM-73/validar-demanda-e-fontes-para-consultas-cadastrais-e-patrimoniais) · N13 | Validar demanda e fontes para consultas cadastrais e patrimoniais | Low | 4 | — |
| [LUM-74](https://linear.app/lume-labs/issue/LUM-74/avaliar-revisao-assistida-de-contratos-por-clausulas-e-fontes) · N14 | Avaliar revisão assistida de contratos por cláusulas e fontes | Low | 4 | — |

[LUM-64](https://linear.app/lume-labs/issue/LUM-64) (N04) é sub-issue de LUM-17: citações de autoridade precisam de conferência automática aceita ou conferência humana documentada, não apenas confirmação de aviso. Páginas compartilhadas também entram nesse fluxo. [LUM-66](https://linear.app/lume-labs/issue/LUM-66) (N06) admite homologar o Asaas ou restringir sua emissão até haver prova. [LUM-67](https://linear.app/lume-labs/issue/LUM-67) (N07) cobre o delta de integrações posterior à política v1.1; LUM-7 mantém as pendências da v1.1.

[LUM-73](https://linear.app/lume-labs/issue/LUM-73) (N13) e [LUM-74](https://linear.app/lume-labs/issue/LUM-74) (N14) são **discovery**, com decisão de avanço antes de contratação ou implementação. Consultas e revisão contratual são lacunas de comparação, mas sua necessidade no segmento piloto ainda precisa ser comprovada.

## Evidências, verificação e limites

- Inspeção estática em três frentes, com conclusões cruzadas pelo coordenador e leitura dos pontos de maior impacto.
- Identificados 42 grupos de funcionalidades. É uma taxonomia de produto, não uma métrica de qualidade ou percentual de conclusão.
- Lidos README/CONTEXT, migrações, serviços, capabilities, componentes e testes relevantes. Alguns leitores inspecionaram somente títulos/trechos de testes; isso não prova cobertura.
- A homepage pública `https://lume.software/` foi aberta em 12/10. Ela descreve documentos/casos, minutas, fontes, tarefas, honorários e colaboração com colegas. O corpo qualifica prazos cadastrados, enquanto hero/metadados usam termos mais amplos; N12 revisa essa consistência. Não foram abertas funções autenticadas.
- QA local de 05/10 e QA publicado de 06/10 no Linear foram usados como registros históricos. Seus bugs, sucessos e bloqueios não foram tratados como estado atual sem evidência nova.
- Não executamos testes, build, banco, servidores, pagamentos ou integrações reais. As regras do repositório exigem autorização antes de iniciar ambientes locais de teste; esta entrega é documental.
- Não lemos valores de segredos. Flags, instalações, saldos, dados de clientes, fontes judiciais e configuração efetiva de produção não foram consultados.
- A working tree recebeu edições de outra frente durante a auditoria, inclusive autenticação e landing. Não tratamos essas mudanças como entrega publicada. Nossas gravações se limitam a `.audit/` no workspace e `docs/auditoria-produto-2026-10-12/` no K5; não alteramos a aplicação nem publicamos/deployamos código.
- Revisão independente por Claude Opus 5.5 identificou correções incorporadas: marco do LUM-49, critérios de citações/exportação compartilhada, papéis do MFA, escopo contratual sem duplicação e limites das fontes locais. O apontamento de ausência de exportação compartilhada foi rejeitado após localizar e ler sua rota; a ausência da aba de revisão foi confirmada.

Arquivos da entrega: [README.md](README.md), [matriz-funcionalidades.json](matriz-funcionalidades.json), [backlog.json](backlog.json), [linear-sync.json](linear-sync.json). O registro de decisões e os relatórios individuais ficam no workspace desta conversa em `.audit/`; os resultados aceitos foram incorporados aqui. Os apontamentos de “equipe centralizada” dos leitores foram descartados após a escolha explícita do usuário.

