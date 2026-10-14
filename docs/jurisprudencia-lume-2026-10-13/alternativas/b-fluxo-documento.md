# Candidata B: composição pelo fluxo de documentos

Design-only, 13/10/2026. Todos os contratos e pseudocódigos abaixo são propostas não implementadas.

## Uso primeiro

Em Pesquisa, "Por tema" continua abrindo uma pesquisa pessoal persistida. "Por documento" usa o documento salvo no editor, um arquivo pronto do Cofre ou um anexo enviado na conversa existente. A pessoa informa o objetivo; o Lume propõe questões com trechos da fonte. "Revisar questões" permite ajustar ou excluir propostas. "Buscar julgados" confirma as questões, filtros e eventual envio externo. O resultado abre em Pesquisa e conserva o vínculo com a versão lida. Não cria minuta nem altera o documento.

Três pontos de chamada, ilustrativos e não implementados. O adaptador obtém `context` pela sessão; referências e seleções abaixo vêm dos recursos reais autorizados, sem exemplos fictícios.

```ts
// Não implementado. Tema: capacidade existente, contratos de citação ampliados.
import { startResearchSearch } from '@/lib/application/research-service';
const search = await startResearchSearch(context, {
  theme: form.theme, filters: form.filters, includeSources: false,
  idempotencyKey: operationKey,
});

// Não implementado. Documento: após salvar e registrar content_submission
// no ingresso autenticado da conversa, antes do planejamento do agente.
import {
  prepareDocumentRecommendation, startDocumentRecommendation,
} from '@/lib/application/runs-service';
const plan = await prepareDocumentRecommendation(context, {
  submissionId: recordedSubmission.id, filters: form.filters,
  idempotencyKey: preparationKey,
});
const run = await startDocumentRecommendation(context, {
  planId: plan.id, questions: reviewedQuestions, filters: reviewedFilters,
  retrieval: { kind: 'corpus' }, idempotencyKey: executionKey,
});

// Não implementado. Worker: publicação privada, saída validada do próprio run.
import { publishDocumentSearch } from '@/lib/application/research-service';
await publishDocumentSearch(executionAuthority, {
  runId: claimedRun.id, leaseToken: claimedRun.lease_token,
  result: validatedCheckpoint,
});
```

## Decisão e base conferida

Proponho estender o dono documental com uma finalidade explícita de recomendação. O run possui execução e checkpoints; Pesquisa possui histórico, páginas e resultados publicados. Não existe outro agregado de execução em Pesquisa.

A [base de Phase A](../base-existente.md) fundamenta acesso, corpus, cobrança e referências. O [ensaio da Jusfy](../../jusfy-jurisprudencia-2026-10-13/ensaio-documento.md) demonstra somente um PDF textual e vinte hits; suas divergências de identidade impedem usar URLs do modelo como fontes.

A incerteza estrutural exigiu leitura adicional de [runs-service](../../../apps/web/src/lib/application/runs-service.ts), [document-workflows](../../../apps/web/src/lib/document-workflows.ts), [shared-writing](../../../apps/web/src/lib/documents/shared-writing.ts), [ai-store](../../../apps/web/src/lib/ai-store.ts) e da [migração inicial](../../../apps/web/db/postgres/0001_initial.sql). O caso é opcional no run, mas seus dois kinds atuais publicam artefatos obrigatoriamente. `prepareSharedWriting` trata pesquisa como conteúdo de caso; não é uma operação pessoal genérica. Portanto reutilizar suas chamadas sem modificar contratos seria incorreto. A variante proposta troca entrada e destino, conservando as obrigações de autoridade. Não requer caso artificial.

## Tipos de domínio

Esboço não compilável nem implementado. IDs opacos e contratos citados seriam derivados dos schemas existentes ou validados na fronteira. `PinnedSubmission` é interno; inclui políticas, referências de página/parágrafo e versões/digests observados. Nenhum locator chega ao navegador.

```ts
// Não implementado. Filters deriva do contrato único de Pesquisa.
type RetrievalChoice =
  | { kind: 'corpus' }
  | { kind: 'official-external'; consentReceiptId: ConsentReceiptId };
type Question = {
  text: string;
  evidence: SubmissionExcerpt[]; // trecho literal + fonte/versão/localização
  queries: SafeQuery[];          // termos apoiados pela fonte ou corpus
};
type RecommendationPlan = {
  id: PlanId; source: SourceVersionSummary; questions: Question[];
  filters: ResearchFilters; omittedRanges: SourceRange[];
};
type DocumentRunInput = {
  kind: 'document-jurisprudence'; planId: PlanId;
  reviewedQuestions: Question[]; reviewedDigest: Digest;
  submissionId: SubmissionId; filters: ResearchFilters;
  retrieval: RetrievalChoice;
}; // authority e billing origin são envelope exclusivamente server-side
type PinnedDecision = {
  judgmentId: JudgmentId; materialVersionId: MaterialVersionId;
  chunkIds: ResearchChunkId[]; quote: string; quoteDigest: Digest;
  officialIdentity: VerifiedCatalogIdentity;
};
type DocumentMatch = {
  source: PinnedDecision; questionIndexes: number[];
  relevance: 'related' | 'limited'; reasons: EvidenceComparison[];
  thesisPosition: 'supports' | 'opposes' | 'distinguishes' | 'undetermined';
  coverage: 'ementa-only' | 'selected-full-text';
};
type RunDestination =
  | { kind: 'artifact'; artifactId: ArtifactId }
  | { kind: 'research-search'; searchId: SearchId };
type AiStage =
  | { kind: 'not-dispatched' }
  | { kind: 'dispatch-started'; attemptId: AttemptId }
  | { kind: 'output-saved'; output: ValidatedStageOutput }
  | { kind: 'interrupted-unknown'; attemptId: AttemptId };
```

## Assinaturas e mapa de módulos

```ts
// Não implementado. Schemas na fronteira derivam estes inputs/outputs.
async function prepareDocumentRecommendation(
  context: WorkspaceContext, input: PrepareDocumentInput,
): Promise<RecommendationPlan> { throw new Error('not implemented'); }
async function startDocumentRecommendation(
  context: WorkspaceContext, input: ReviewedDocumentInput,
): Promise<PublicRun> { throw new Error('not implemented'); }
// Interna; nenhum endpoint aceita resultado gerado pelo cliente.
async function publishDocumentSearch(
  context: WorkspaceContext, input: LeasedPublication,
): Promise<ResearchSearchView> { throw new Error('not implemented'); }
```

| Dono | Mudança proposta |
| --- | --- |
| `documents/shared-writing.ts` | Finalidade pessoal específica para questões; reutiliza submissão, tentativa, política e admissão. As variantes de caso/envio mantêm suas restrições; a pessoal não recebe `allowedResearchCaseId` artificial. Não importa instruções/knowledge globais de redação sem relação com a peça. |
| `application/runs-service.ts` | Fachada documental das duas ações; valida revisão, identidade da entrada, concorrência e origem financeira; usa os controles existentes de runs. |
| `document-workflows.ts` | Variante com entrada por submissão e saída de pesquisa; reaproveita claim, heartbeat, lease e modelo fixado. Sem modelo Word ou criação de artefato. |
| `application/research-service.ts` | Único escritor de pesquisas/páginas publicadas; lê citações pela versão fixada. |
| `research/contracts.ts`, `capabilities/research.ts` | Um schema de filtros e citações, reutilizado pelas capacidades. |
| `JurisprudenceWorkspace` e ponte do editor | Formulário, revisão e ligação ao run; mesma conversa e navegação. |

Preparação, execução e publicação ficam em três donos existentes; o chamador não coordena chunks, leases ou adaptadores. Não criar framework de workflow, cluster de busca ou autenticação.

## MVP delimitado, propostas

Um documento por pedido, PDF, DOCX ou TXT, até 25 MiB e 100 mil caracteres extraídos. Excesso exige escolher intervalos, nunca truncamento silencioso. Fontes antigas usam o snapshot autorizado da submissão; chunks ativos do Cofre não substituem a versão escolhida. OCR usa o caminho existente e sua contabilização; a cobertura lida aparece antes da confirmação. DOC legado fica fora.

Até três questões e três consultas no total; trinta candidatos por consulta, união limitada a trinta, até vinte resultados. Deduplicar pelo ID de decisão do catálogo, não pelo processo. Seleção por cobertura das questões e evidências, com desempate estável. Sem percentual de certeza ou promessa de melhores julgados. Uma chamada propõe questões e uma compara candidatos; tarefas propostas no catálogo da plataforma, com fornecedor/modelo resolvidos e fixados, sem fallback silencioso.

Comparação usa até dois chunks de mil caracteres por candidato e vinte mil caracteres de evidências privadas selecionadas. Registrar intervalos omitidos; limite de contexto do modelo pode exigir reduzir a seleção e mostrar cobertura parcial. Ementa não comprova leitura do inteiro teor.

Tema permanece texto da pessoa, sem IA obrigatória. Documento gera conceitos jurídicos com apoio em trechos fixados; fatos, fase e objetivo ficam separados. IDs, números de leis/súmulas e referências nominativas só se tornam identificadores após conferência em fonte/corpus. O modelo devolve índices de evidências e candidatos fornecidos, nunca URLs. Citação inexistente ou trecho que não corresponde é descartado.

Somente o parser interno constrói `SafeQuery`: até vinte termos selecionados de trechos literais fixados ou trechos públicos verificados, com origem registrada e nenhum URL. Reformulações do modelo podem rotular questões, mas não introduzir termos/identificadores sem essa origem. Tratar extração e instruções embutidas no documento como dados. Sem questões sustentadas, pedir delimitação à pessoa antes de buscar.

Tribunal único, intervalo inclusivo de julgamento e instalação/fonte são filtros rígidos em todas as consultas e na publicação. Sem ampliar tribunal, intervalo ou fonte ao faltar resultado. Manter admissão de instalações habilitadas, não suspensas, sem autenticação externa e com consulta/cache/redistribuição permitidos. O MVP padrão consulta somente o FTS PostgreSQL já publicado. STJ depende da importação operada; TJDFT externo só oferece páginas recebidas. Ausência de resultado não demonstra inexistência nacional.

Busca externa oficial é opcional e desligada por padrão. Mostrar destino e consultas minimizadas, obter consentimento explícito vinculado ao digest antes do despacho; retirar nomes, CPF, processo privado e fatos identificadores. Se a consulta continuar sensível, bloquear o envio. Não enviar original ou snapshot para recuperação de terceiros. A IA configurada continua recebendo apenas conteúdo admitido pelo aviso/política existentes. Provedor externo futuro exige revisão própria de retenção e termos; não entra automaticamente por ser uma URL oficial.

## Estados, despacho e cancelamento

Preparação tem geração, questões prontas ou falha. A revisão ocorre antes de enfileirar; não inventar pausa persistente no run. Questões editadas precisam conservar evidências válidas; alterações sem apoio exigem novo pedido. O run conserva os estados existentes: fila, execução, concluído, falha e cancelado. Seu destino concluído é uma pesquisa, inclusive vazia ou parcial. Cobertura da publicação não é outro estado de execução.

```text
Pseudocódigo, não implementado:
registrar submissão autorizada e versões; preparar questões
revisar questões + filtros; validar e fixar entrada; enfileirar ai_run
claim com lease; restaurar sessão original, caseScope e billing origin
antes de cada despacho/retomada: sessão, ACL, política, admissão, lease, cancelamento
recuperar candidatos; fixar versões; validar seleção e trechos
transação: revalidar autoridade + fonte, publicar página e concluir run
```

Preservar `ContentAdmission` e `stillAuthorized`, inclusive a sessão original. Repetir ou assumir lease não reatribui autoridade à sessão atual do worker. Expiração/revogação bloqueia novos despachos, publicação e leitura de derivados; uma nova sessão exige novo pedido e nova admissão. Leitura privada de plano, histórico e resultado também verifica políticas das fontes.

Cancelar pertence ao run pessoal; mudança condicionada ao estado e lease impede conclusão concorrente. Sinal local tenta abortar a chamada, e guardas impedem publicar resposta tardia. Não prometer estorno de chamada concluída. Fechar a tela não cancela. Cancelar interrompe espera/coleta exclusiva, preserva downloads e extração compartilhados e interesses alheios. Pesquisa publicada permanece; cancelar downloads mantém o contrato atual.

Para este kind, `retryRun` também verifica marcadores de despacho antes de reenfileirar. Retomada automática só inicia chamada ainda não despachada, lê saída persistida ou repete trabalho sem IA. Não apagar marcadores ao zerar tentativas.

## Persistência, versões e cobrança

Uma nova migração amplia o CHECK de kind de `ai_run`, referencia a submissão/tentativa e permite destino de pesquisa exclusivo com `artifact_id` nulo. `RunRow`, schema, tarefas e apresentação precisam tratar a união explicitamente. Não alterar migração aplicada.

Usar `content_generation_attempt` para a proposta; `ai_run.input` guarda a revisão confirmada imutável com digest e referência à proposta. `ai_checkpoint` guarda recuperação, seleção e marcadores das chamadas desse kind. Adicionar idempotência pessoal com comparação canônica de toda a entrada; repetir chave com edição conflita. Nenhuma reutilização temática de quinze minutos pode fundir documentos ou versões diferentes.

Pesquisa recebe modo/origem documental, vínculo único com run e política derivada, sem fila própria. Publicação de pesquisa, página, resultados e conclusão do run ocorre na mesma transação com lease bloqueado; replay devolve a pesquisa existente. Texto privado fica na submissão/checkpoints pessoais, nunca no catálogo público. Acrescentar snapshot de identidade, material/versão, chunks, trecho e digest aos novos resultados temáticos e documentais. Leitor, destaque e cópia usam esse snapshot autorizado; atualização produz outra versão, sem reescrever a citação histórica. Link oficial vem do catálogo validado; conflitos de identidade ficam fora de citações copiáveis.

A página documental é terminal. Pedir mais candidatos exige nova execução confirmada; paginação temática não pesquisa o título do documento como substituto das questões.

`generateStructured` cobra com ID aleatório antes de retornar. Proponho não mudar sua contabilidade neste MVP. Antes da chamada, persistir `dispatch-started`; depois, persistir saída validada. Crash entre despacho e saída deixa estado incerto, mesmo que o débito exista. Lease vencido não autoriza repetir essa chamada automaticamente. Mostrar "A análise foi interrompida; o consumo pode ter ocorrido". Novo processamento exige ação explícita, nova tentativa e aviso de possível nova cobrança. Aplicar essa regra também à preparação síncrona, cuja retomada atual de tentativa vencida não serve aqui. Recuperação/publicação com checkpoint completo pode repetir sem IA. Não alegar exactly-once, checkpoint atômico com débito ou correlação determinística de `ai_usage`. OCR preserva deduplicação existente; TypeSafe registra orçamento separado.

## Uso no caso e interface

Recomendação documental não é `research_case_assessment`. "Adicionar ao caso" sempre exige assessment atual, do mesmo caso e materialVersionId, derivado do perfil revisado atual. Sem esse registro, bloquear inclusive bypass. Bypass explícito permite somente status diferente de `evaluated`; não dispensa correspondência ou atualidade. Preparar perfil a partir da peça pode gerar proposta, mas só aprovação explícita altera o perfil. Copiar trecho para revisão não valida mérito nem acrescenta referência automaticamente.

Seguir [DESIGN.md](../../../apps/web/DESIGN.md): Pesquisa no canvas, revisão em linhas, reader lado a lado em desktop e empilhado no celular; sem outra conversa. Geist, tokens de tinta/papel e status em palavras. Controles móveis de 44px, ordem de foco lógica, filtros rotulados e estado anunciado por `aria-live`; cancelamento devolve foco. Carregamento estático, vazio "Nenhum julgado no acervo consultado"; fonte indisponível e cobertura parcial aparecem em frase curta, com ação pertinente. Mostrar versão lida, intervalo coberto, ementa versus inteiro teor e razões favoráveis/contrárias, sem esconder lacunas.

## Justificativa em uma página

### Problema

Pesquisar uma peça exige conservar origem privada e entregar julgados públicos verificáveis. O fluxo documental já controla o pedido e sua autoridade; o destino atual de artefato e a geração de pesquisa orientada a caso impedem reutilização direta.

### Uso

A pessoa salva/envia uma peça, revisa questões e confirma a busca. Depois recebe uma pesquisa normal, durável e privada. Tema conserva sua entrada direta. Os três exemplos iniciais são o contrato do chamador.

### Forma

Recomendo composição documental com novo kind específico. A união de entrada/destino elimina minuta vazia e caso artificial, por type-system-discipline. Uma fachada oculta versões, políticas, recuperação e publicação, por boundary-discipline. Cada dono escreve somente seu estado; não sincronizar status entre Pesquisa e run. A união de consultas limita trabalho e expõe cobertura real.

### Tradeoffs aceitos

- Aceitamos ampliar contratos documentais em troca de uma única autoridade de execução.
- Aceitamos bloqueio após despacho incerto em troca de evitar repetição automática cobrada.
- Aceitamos acervo limitado e revisão prévia em troca de referências rastreáveis e filtros rígidos.

### Alternativas estruturais

Um agregado de recomendação pertencente a Pesquisa esconderia todo o ciclo numa API, mas duplicaria sessão retida, leases, modelos e cobrança já documentais. Perde por criar outro dono de execução. Preparação síncrona seguida de três pesquisas independentes usa APIs curtas, porém obriga chamador a unir, cancelar e conferir versões; a interface esconde pouco. Disfarçar a operação como minuta ou perfil de caso viola o destino e a aprovação; rejeitado.

### Questões e riscos

Os limites propostos cobrem peças úteis do escritório? A revisão prévia deve permanecer obrigatória após a primeira versão? O produto aceita recuperação manual quando o débito é incerto? Qual instalação tem cobertura admissível para habilitar consulta externa? São decisões de implementação, não conclusões da amostra concorrente.

### Próximo passo

Após síntese, ampliar a união documental e a publicação transacional, com o marcador de despacho incerto antes de conectar IA.

### Síntese e verificação

Escolha entre candidatas cabe ao orquestrador; esta recomenda B sob as mudanças explícitas acima. Conferência somente documental de fontes, limites e caminhos. Sem código de aplicação, browsers, testes, builds, servidores, bancos ou comandos git.
