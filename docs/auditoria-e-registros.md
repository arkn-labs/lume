# Auditoria e registros do escritório

O que o Lume registra sobre o uso de cada escritório, por quê, por quanto tempo e quem pode ver. A implementação é a de [plano-auditoria-escritorio.md](plano-auditoria-escritorio.md): catálogo em `apps/web/src/lib/office-audit/catalog.ts`, gravação em `record.ts`, leitura em `query.ts`, tabela `office_audit_event` (migração `0107_office_audit_event.sql`) e fontes das buscas na migração `0108_knowledge_source_documents.sql`.

Este documento descreve o comportamento do código. Ele não é parecer jurídico: os prazos além do mínimo legal e o texto publicado na política de privacidade aguardam revisão de advogado (ver [documentos-legais.md](documentos-legais.md)).

## O que é registrado

Uma linha por evento, só de acréscimo: um gatilho recusa `UPDATE`, `DELETE` e `TRUNCATE` fora da retenção. Cada linha guarda o escritório dono dos dados, quem agiu (titular, associado em caso compartilhado, cliente do portal, o Lume ou a plataforma), a ação do catálogo, o recurso pelo nome que ele tinha na hora, o resultado, a data do relógio do banco em UTC e, quando há requisição, IP, região (só país e estado, por exemplo `BR-SP`), navegador e um identificador de dispositivo derivado de um cookie aleatório.

| Categoria | Exemplos | Retenção |
| --- | --- | --- |
| Acessos | criou a conta, entrou, errou a senha, saiu, saiu de todos os dispositivos, encerrou uma sessão, trocou ou redefiniu a senha, pediu troca de e-mail, confirmou o e-mail | 6 meses com IP, região e navegador; depois sem eles até 12 meses |
| Documentos | abriu (uma vez por sessão e documento), baixou, gerou link, exportou documento do Lume, exportou os dados do escritório, exportou a Atividade em CSV | 12 meses |
| Compartilhamentos | convite, revogação, publicação e retirada no Portal do cliente, mudança de quem vê uma pasta, compartilhamento no Google Drive e na Agenda | 5 anos |
| Exclusões | documento, pasta, caso, documento do Lume, conversa, honorário cancelado, memória apagada, pedido e cancelamento de exclusão do escritório | 5 anos |
| Lume | cada escrita que o Lume executou, com a pessoa que conversava como responsável, e quem aprovou ou recusou uma ação dele | 5 anos |
| Integrações | conectou e desconectou Google, Asaas e WhatsApp | 5 anos |
| Configurações | regras e conhecimento do Lume, política do Google e preferências de notificação | 5 anos |

Associados, convites e participantes de caso continuam em `collaboration_audit`, e a conexão de contas de anúncios em `ads_connection_audit`: a tela de Atividade lê essas tabelas ao lado da trilha nova, então gravar nas duas duplicaria cada linha. As buscas do Lume no Cofre continuam em `knowledge_retrieval_audit`, que guarda o hash da busca e, desde a frente 4, quais documentos do Cofre foram usados como fonte (só identificador e nome).

Eventos sensíveis (falha de entrada, novo dispositivo, download, link, exportação, exclusão, compartilhamento externo e troca de senha ou e-mail) levam o ponto da marca na tela e entram nas contagens do resumo.

## O que nunca é registrado

Texto de documento, mensagem, conversa, consulta digitada (só o hash), senha, token, código de verificação, chave ou conteúdo de e-mail. Entram identificadores, nomes de recursos, quantidades e o resultado. Os `details` de cada ação passam pelo esquema do catálogo: o que não está listado é descartado antes de gravar, e uma falha de gravação de leitura é reportada ao Sentry sem derrubar a ação. Exportação da conta, exclusão de caso e compartilhamento com o portal gravam na mesma transação da ação.

## Quem vê

- **O escritório**, na aba Atividade (`GET /api/office/audit`): o escritório vem sempre da sessão (`requireWorkspace()`), nunca de um parâmetro do navegador. A tela mostra o IP mascarado (`189.40.x.x`), a região e o navegador, nunca o endereço completo.
- **A própria pessoa**, no CSV da Atividade (`GET /api/office/audit/export`, até 90 dias por vez) e em `dados/auditoria.jsonl` na exportação da conta: aí o IP sai completo, porque é a trilha dela. Exportar também é um evento.
- **Clientes do portal e associados** não veem a trilha. Um associado que baixa um documento de um caso compartilhado aparece na trilha do escritório dono do caso, como associado.
- **Administradores da plataforma** não leem a trilha de um escritório pela interface. Eles usam `platform_audit_log` para o que eles mesmos fazem.

### Acesso operacional em incidente

Não há tela para a equipe. Em um incidente que exija reconstruir acessos de um escritório:

1. Abra o registro do incidente em `docs/incidents/` (ou o runbook abaixo) com o motivo, o escritório e o período.
2. Antes de consultar, grave em `platform_audit_log` uma linha com `action = 'audit.operational_access'`, o seu `actor_user_id`, o `office_id` consultado e `details_json` com o identificador do incidente, o motivo e o período. Sem conteúdo, sem IP completo no detalhe.
3. Consulte só o período e as ações do motivo, pelo menor privilégio disponível. Não exporte a trilha inteira.
4. Ao terminar, grave `audit.operational_access_closed` com o que foi consultado e para quem o resultado foi entregue (ordem judicial, titular ou investigação interna).

A entrega da trilha a terceiros depende de ordem judicial (Marco Civil, art. 15). Pedido do titular sobre os próprios dados segue o fluxo de direitos em [documentos-legais.md](documentos-legais.md).

## Alertas

Avaliados na gravação, sem job à parte (`alerts.ts`): entrada de um dispositivo nunca visto, 5 falhas de entrada em 15 minutos e mais de 30 downloads, links ou exportações em 10 minutos geram notificação no aplicativo. A troca ou redefinição de senha manda e-mail para o endereço da conta. Cada alerta vira também um evento `security.alert_sent` da plataforma na trilha.

## Retenção e exclusão

A função `office_audit_retention()` roda a cada hora com a retenção das notificações (`cleanAuditRetention` em `retention.ts`), em lotes. Ela é uma das duas únicas vias que removem linhas da trilha, ativando `k5.audit_retention` só dentro da sua transação; a outra é o expurgo de escritório.

Na exclusão do escritório ([exclusao-de-escritorio.md](exclusao-de-escritorio.md)), só os eventos de acesso dos últimos 6 meses sobrevivem, desvinculados na prática pelo anonimato da conta, pelo prazo do Marco Civil (art. 15) e da LGPD (art. 16, I). O resto da trilha é apagado com o escritório, e a retenção remove o que sobrou aos 12 meses.

## Registro de atividades de tratamento (LGPD, art. 37)

Atividade: **trilha de auditoria do escritório**. Finalidade: segurança da conta, prova de quem acessou ou alterou o quê, atendimento a direitos e obrigação de guarda de registros de acesso. Dados: identificadores de pessoa e recurso, nome do recurso na hora do evento, IP e região aproximada, navegador, dispositivo, data e resultado; nunca conteúdo. Bases: obrigação legal (Marco Civil, art. 15) para os registros de acesso e legítimo interesse em segurança para os demais, sempre no mínimo necessário. Destinatários: o próprio escritório; terceiros só por ordem judicial ou pedido do titular. Prazo: tabela de retenção acima. Medidas: tabela só de acréscimo, escopo pelo escritório da sessão, IP mascarado na tela, `details` limitados ao catálogo e acesso operacional registrado.

## Pendente

Revisão de advogado dos prazos de 12 meses e de 5 anos e da minuta de política em [documentos-legais.md](documentos-legais.md) antes de publicar nova versão dos textos legais. A integridade encadeada (frente 8 do plano) fica para depois do beta.
