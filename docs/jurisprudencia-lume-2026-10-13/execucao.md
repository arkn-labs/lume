# Execução e persistência propostas

Design de execução escolhido. A Pesquisa possui a operação documental e o worker a executa. As etapas 1–3 foram integradas com conclusão paga opt-in; o [registro de implementação](implementacao.md) acompanha código e verificações. As invariantes de conclusão, idempotência e retries abaixo permanecem critérios de aceite.

## Máquina de estados

```text
ESBOÇO NÃO IMPLEMENTADO
preparing -> planning -> review
review -- Buscar com estas questões --> retrieving -> assessing -> ready | partial
qualquer etapa ativa -- cancelamento --> cancelled
autoridade perdida --> interrompida/restrita, sem novo despacho ou publicação
despacho sem conclusão comprovada --> interrupted(dispatch_uncertain)
```

Tema e número continuam com status projetado das páginas/jobs existentes. Documento deriva o status do seu único agregado documental. Não manter um segundo status gravável em `research_search.status` e outra máquina de estados gravável no run. O header da pesquisa é identidade/histórico; a projeção escolhe o dono conforme kind.

No início, validar sessão, papel/capacidade, documento/versão, recorte e política. Se a extração do Cofre ainda não estiver pronta, guardar o vínculo ao original e aguardar o trabalho existente. Se a versão muda antes da captura do texto, interromper para nova seleção; não ler chunks da versão nova sob o digest antigo.

Depois da captura, texto/seções, original/versão, cobertura e política são imutáveis. Uma versão posterior não substitui o snapshot. A operação pode informar que há versão nova; Pesquisar versão atual cria nova operação. ACL e obrigações herdadas continuam sendo verificadas.

Planejamento cria proposta, não aprovação. Confirmar questões, critérios e origem gera revisão imutável e execução, comparando a revisão exibida. A mesma ação confirma e busca. Alteração posterior cria outra revisão/execução explícita; não apaga resultado anterior. Consultas individuais e receitas de recuperação são internas e inspecionáveis no mesmo histórico.

## Tabelas e alterações mínimas

Propostas de migrações novas, sem editar migração aplicada nem criar SQL nesta entrega.

| Estado | Persistência proposta e dono |
| --- | --- |
| Header comum | Ampliar `research_search` com kind, schema version e pedido canônico; mantém escritório/pessoa/índices pessoais. Status de documento é projeção, não escritor extra |
| Operação documental | `research_document_run`, relação 1:1 com search: source pin, snapshot/política, autoridade original, revisão ativa, estado, geração de cancelamento e scheduling |
| Questões e execução | `research_document_revision`, imutável: questões, fatos/alegações/lacunas, trechos, critérios absolutos, revisão da pessoa e fingerprint; snapshots limitados de consultas/candidatos/resultados pertencem à revisão |
| Tentativa/lease | `research_document_attempt`: etapa/lote, input digest, model/config plan, original authority, lease/fence, dispatch receipt, stable usage/evaluation ID e resultado/disposição final |
| Resultado | Ampliar `research_search_result` com snapshot versionado de citação/trechos e vínculo da revisão documental. `version_seen_id` sozinho não prova que a apresentação usa a mesma versão |
| Tipo de decisão | Metadado normalizado/nativo, versão do mapeamento e proveniência no julgado e snapshot de citação. Sem backfill por adivinhação do título |
| Identificador | `research_judgment_identifier`: esquema, original, normalizado, campo/fonte e evidência; índice de lookup não único por processo, porque podem existir decisões distintas |

Usar unicidade de operação por escritório/pessoa/chave, tentativa por revisão/etapa/lote/ordinal e publicação por pesquisa/revisão. O snapshot de candidatos limitado pode ser JSON validado/versionado; não criar índices ou tabelas de cache genéricos para um conjunto de sessenta itens.

A representação de `ContentSource`/`ContentPolicy` e os observadores existentes são reutilizados. `recordPersonRequest` exige conversa/mensagem; o formulário não inventa uma para gravar sua pesquisa. Captura server-side do Cofre/editor usa a mesma representação com um recibo próprio da ação autorizada de Pesquisa. Anexo posterior reutiliza sua submissão/vínculo real.

Campos privados não entram em `research_judgment`, `research_material`, `research_fts` ou storage `research/`. Original do Cofre continua sob seu lifecycle. Proposta inicial: snapshots concluídos permanecem enquanto existir o histórico pessoal que sustentam; exclusão de pessoa/escritório segue os cascades e a limpeza existentes. Snapshots/tentativas órfãos sem pesquisa ou referência são varridos após sete dias. Não manter cópia adicional do original. Se houver exclusão própria de pesquisa, ela deve remover seus derivados privados e preservar documento, download compartilhado, referências de caso independentes e metadados financeiros necessários. Revogação de origem impede exposição imediatamente, independentemente da retenção física.

## Recuperação, páginas e fontes

Recuperar queries de cada revisão com filtros antes do limite. Usar o recuperador de candidatos diretamente, sem chamar `startResearchSearch` para criar filhos de tema ou rodar reranking pago em cada consulta. Persistir para cada query o texto efetivo, origem/destino, filtros, momento, IDs/ranks, total disponível/reportado e cobertura. Contagem do pool é de decisões consolidadas, não número de julgados existentes nacionalmente.

Consolidar em rodadas por questão e finalidade. Deduplicação usa identidade do catálogo e relações explícitas de aliases; versões e decisões do mesmo processo continuam distinguíveis. Fixar até sessenta candidatos; até trinta entram na comparação. Falha/limite da avaliação preserva candidatos com estado de avaliação próprio e nenhuma justificativa inventada.

Comparação TypeSafe usa perguntas versionadas de pertinência jurídica, factual, processual, posição e adequação. Reutilizar os critérios/composição existentes como funções puras, com input de documento distinto do perfil persistido. Dimensão sem insumo suficiente permanece não avaliada; não calcular composto completo com um score inventado para fase/fato desconhecido. Sem tese, posição é not_requested. Cada lote mede bytes reais e respeita os limites do client atual. Reduzir lote/contexto ou registrar avaliação parcial, sem afirmar cobertura integral. Modo/configuração fazem parte do fingerprint; cache nunca dispensa nova admissão das fontes.

A versão do documento e os materiais que fundamentam cada comparação ficam associados ao resultado. Template de motivos interpreta respostas/limitações e liga os trechos utilizados. Não fabricar narrativa que diga mais do que o avaliador/trechos sustentam. Configuração off/shadow não aplica ordem/nota; enabled aplica avaliação validada. Não usar concordância com a tese como fator da composição.

Material/ementa sem identidade coerente não vira referência conferida. Não baixar todos os inteiros teores do pool: obtenção segue os materiais exibidos/selecionados e os interesses existentes. Reavaliação com inteiro teor novo é execução explícita e fixa outra versão; não altera uma avaliação anterior silenciosamente.

Páginas documentais navegam o conjunto salvo, de vinte em vinte. Mais cobertura exige nova execução, não um Carregar mais que regenere consultas/modelo sem indicar custo. Páginas temáticas conservam replay e exclusão de IDs, com cursor vinculado a digest de critérios, ordem, origem e pesquisa.

Fonte externa tem sua própria capacidade e cobertura. Resultados de página externamente postfiltrada não estabelecem total ou ordem global. Se não há suporte ao critério, marcá-la como não consultada ou mostrar seção parcial verificável; não misturar isso numa contagem filtrada nacional. Registro/versionamento público só recebe payload oficial permitido, sem o tema privado ou a peça.

## Leases, autoridade e cancelamento

O worker Node existente reclama tentativas com `FOR UPDATE SKIP LOCKED`, lease e fencing token. A geração pertence ao agregado e cada tentativa tem identidade própria. Heartbeat cobre chamadas longas, respeitando timeout de etapa; lease expirado nunca pode ser renovado/concluído por seu antigo dono. Limites/timing finais precisam dos ensaios, sem copiar o lease de avaliação de caso como se fosse suficiente.

Guardar autoridade original server-side, sessão, usuário/escritório, escopo de caso resolvido, política, billing origin e plano de modelo, sem cookies/tokens. Antes de saída, conferir `ContentAdmission`, sessão original ativa, ACL, habilitação do Lume, fonte, cancelamento e lease. Publicação revalida em transação de ACL e verifica geração/tentativa.

Leitura de histórico usa a sessão atual da pessoa e guards atuais das fontes. Não exige que uma sessão histórica continue viva para mostrar resultado já concluído, mas também não reautoriza tentativa antiga para novo despacho. Uma retomada explícita com sessão nova confere todas as fontes e registra outra autoridade de execução. Revogação de origem oculta conteúdo dependente, incluindo título, questões e motivos; pode devolver somente estado mínimo redigido.

Cancelar grava intenção/avança geração primeiro. Sinal local tenta abortar a chamada e a autoridade de dispatch/commit bloqueia saídas posteriores. Fechar tela interrompe polling, não o trabalho autorizado. Cancelar retira só interesse próprio; não mata extração do Cofre, claim judicial compartilhado ou trabalho de outra pessoa.

## Conclusão de IA paga: requisito de lançamento

O runtime atual registra `ai_usage` e crédito antes de devolver o output ao domínio. Seu ID é aleatório e o checkpoint de Pesquisa vem depois. Isso permite uma janela de cobrança comprometida sem resultado do domínio. Intenção de despacho e mensagem de incerteza são necessárias, mas não resolvem essa janela local.

A mudança proposta é opt-in para etapas persistidas, mantendo preço, isenção, billing origin, OCR e os demais chamadores. Não criar reserva/estorno ou outro sistema financeiro.

1. Persistir UUID estável de uso por tentativa paga, digest da entrada, model/config plan e autoridade antes do despacho. Nova chamada deliberada recebe outra identidade; concluir/reconciliar a mesma tentativa conserva a identidade.
2. Extrair o corpo atual de accounting para writer interno que aceita transação e ID. `chargeUsage` já recebe esses dois elementos. `ai_usage.id` e referência `usage:<id>` sustentam deduplicação, mas a tentativa também verifica que output/digest/owner são os mesmos; conflito não é ignorado.
3. `generateStructured` recebe um contrato interno de completion. Depois do schema e da verificação de evidências, ele conclui output/checkpoint de Pesquisa, uso e débito na mesma transação. I/O de provedor fica fora da transação. UI/capacidade não chama charging e saving separadamente.
4. Bloquear agregado/tentativa, verificar binding imutável, autoridade e fence. Checkpoint aceito e receipt financeiro comprometem juntos. Replay retorna receipt existente; payload diferente conflita. Commit ambíguo consulta a identidade persistida antes de registrar outra falha ou emitir outro débito.
5. Separar erro de provedor de erro de armazenamento de conclusão. O catch amplo atual não pode gravar um segundo uso failed depois de uma conclusão potencialmente comprometida. Resultado validado ainda em memória pode repetir somente o commit local, sem outra chamada ao modelo.

Esboço interno para orientar implementação, não API pública nem código implementado:

```text
paidAttempt = persistAttempt(inputDigest, stableUsageId, modelPlan, authority)
output + measuredUsage = callOnceWithAdmission(paidAttempt)
transaction:
  lock owner aggregate + attempt; reconcile existing receipt
  recheck access, cancellation and fence
  validate and persist accepted output OR terminal discarded/failed disposition
  persist usage + applicable debit with stableUsageId
  commit one receipt
```

Falha/cancelamento/negação antes da conclusão aceita conserva a política atual de uso failed sem débito ao escritório; custo/tokens medidos podem ser registrados como metadados de tentativa. Uma resposta tardia rejeitada pelo fence não publica texto privado. Se a conclusão já comprometeu, cancelar depois não desfaz crédito consumido nem resultado salvo. O recibo distingue accepted, failed e discarded; estado financeiro nunca é inferido somente do status visual da pesquisa.

O mesmo cuidado aplica-se à conclusão dos lotes TypeSafe: reservar/evidenciar tentativa antes, persistir resposta validada e checkpoint de lote junto da atualização final de `typesafe_evaluation` quando usado por esta operação. Não lançar débito de créditos do escritório para esse orçamento central. Pré-reservas e tokens efetivos continuam separados de resultado aplicado.

**Retry de transporte:** o runtime atual configura retries em chamada protegida. Para estas tentativas, desabilitar retries automáticos do SDK/modelo e reparos estruturados que façam outra chamada. A admissão por tentativa deve impedir segundo despacho ambíguo, inclusive se uma biblioteca tentar novamente. Um worker chamar o helper uma vez não prova que houve uma única requisição externa.

Depois de despacho sem resposta/checkpoint comprovado, a tentativa fica incerta e não é redisparada automaticamente. Não há promessa de execução exatamente uma vez no provedor. Gerar novamente é ação deliberada com aviso de possível novo consumo; reautoriza fontes e cria tentativa nova ligada à anterior. Trabalho comprovadamente anterior ao despacho e etapas locais podem ser retomados sem nova autorização desnecessária.

## Observabilidade e liberação

Registrar IDs/revisão/etapa/fence, digests, modelos/versões, counts, cobertura, tempo e disposition. Não enviar peça, consultas privadas, prompts, ementas ou locators a Sentry/logs. Diagnóstico com conteúdo continua privado e sujeito a política/retention; somente o necessário para retomar a operação é conservado.

Liberação segue checkpoints de [validação](validacao.md): primeiro pesquisa direta/snapshots; depois entrada/revisão/cancelamento; conclusão paga e guard contra redispatch; por fim planejamento/avaliação. Habilitação depende de workers/modelos/OCR/fontes realmente aptos e corpus medido. Os limites iniciais são config versionada da operação, incluída no fingerprint, não números espalhados por UI, worker e schemas.
