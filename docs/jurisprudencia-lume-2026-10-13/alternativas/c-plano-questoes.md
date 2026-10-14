# Alternativa C: plano de questões revisado

Design somente, 13/10/2026. Nenhum contrato abaixo foi implementado. Este candidato usa a [base conferida](../base-existente.md), o [ensaio da Jusfy](../../jusfy-jurisprudencia-2026-10-13/ensaio-documento.md), [README](../../../README.md), [AGENTS](../../../AGENTS.md) e [DESIGN](../../../apps/web/DESIGN.md). A cobertura ativa de produção permanece desconhecida.

## Uso pelo chamador

Em Pesquisa, "Por tema" mantém a busca comum. "Por documento" abre um plano pessoal ligado a uma versão autorizada. "Preparar questões" propõe perguntas, consultas e trechos de origem. A pessoa edita, exclui e confirma em "Salvar revisão"; depois aciona "Buscar estas questões". O resultado reúne julgados por pergunta, motivos e limites. Cada pergunta oferece "Abrir pesquisa" para sua busca comum vinculada.

Propostas iniciais do MVP: um documento pronto do Cofre ou do editor, PDF/DOCX/TXT, até 10 MiB, 100 páginas e 100 mil caracteres; até três questões, uma página de vinte resultados por questão, conjunto final de até trinta candidatos e dez recomendações. Limites são escolhas de produto, sem evidência de qualidade medida. Entrada excedente exige seleção explícita de trechos, nunca truncamento silencioso. Arquivo novo passa pela extração existente do Cofre, sem novo uploader. Anexos de conversa ficam para uma etapa posterior.

Uso ilustrativo, não implementado. Variáveis representam entradas reais e referências devolvidas pelo servidor, sem exemplos fictícios:

```typescript
// Busca temática existente; caminho inicial sem consulta externa.
import { startResearchSearch } from '@/lib/application/research-service';
const search = await startResearchSearch(workspace, {
  ...topicForm, includeSources: false, idempotencyKey: topicOperation.key,
});

// API proposta. workspace vem da sessão; submitted é content_submission existente.
import {
  prepareQuestionPlan, reviewQuestionPlan, executeQuestionPlan,
  getQuestionPlan, cancelQuestionPlan,
} from '@/lib/application/research-question-plans';
const preparing = await prepareQuestionPlan(workspace, {
  submissionId: submitted.id, hint: documentForm.hint,
  filters: documentForm.filters, idempotencyKey: prepareOperation.key,
});
// Após getQuestionPlan apresentar as questões, a pessoa confirma o formulário.
const reviewed = await reviewQuestionPlan(workspace, {
  planId: preparing.id, expectedRevision: questionForm.revision,
  questions: questionForm.questions, filters: questionForm.filters,
  idempotencyKey: reviewOperation.key,
});
const running = await executeQuestionPlan(workspace, {
  planId: reviewed.id, reviewedRevision: reviewed.revision,
  idempotencyKey: searchOperation.key,
});

// Reabrir não executa; cancelar exige ação explícita da pessoa.
const view = await getQuestionPlan(workspace, { planId: running.id });
if (view.kind === 'execution') {
  await cancelQuestionPlan(workspace, {
    planId: view.id, target: { kind: 'run', runId: view.run.id },
    idempotencyKey: cancelOperation.key,
  });
} else if (view.kind === 'preparing') {
  await cancelQuestionPlan(workspace, {
    planId: view.id, target: { kind: 'preparation', attemptId: view.attemptId },
    idempotencyKey: cancelOperation.key,
  });
}
```

## Tipos de domínio

Esboço não implementado; tipos existentes devem ser derivados dos contratos autoritativos. Identificadores opacos não concedem acesso. A autoridade original de execução permanece interna ao servidor.

```typescript
import type { WorkspaceContext } from '@/lib/application/context';
import type {
  SearchFilters, ResearchMaterialVersion, ResearchJudgment,
} from '@/lib/research/contracts'; // exports existentes conferidos

type Id<K extends string> = string & { readonly __id: K };
type PlanId = Id<'question-plan'>;
type RevisionId = Id<'question-plan-revision'>;
type RunId = Id<'question-plan-run'>;
type QuestionId = Id<'question'>;

// Construídos após conferir content_submission, políticas e versões originais.
type SourcePin = {
  submissionId: Id<'content-submission'>;
  snapshotDigest: string;
  // A submissão conserva as referências/políticas originais, no servidor.
};
type EvidenceSpan = {
  source: SourcePin;
  section: string; start: number; length: number; textDigest: string;
};
type StrictFilters = SearchFilters & {
  installations: readonly Id<'source-installation'>[];
};
type Question = {
  id: QuestionId; wording: string; query: string;
  basis: readonly [EvidenceSpan, ...EvidenceSpan[]];
  verifiedExpansions: readonly VersionedPublicSpan[];
};
type ReviewedRevision = {
  id: RevisionId; source: SourcePin; filters: StrictFilters;
  questions: readonly [Question, ...Question[]];
  review: { userId: Id<'user'>; at: string; inputDigest: string };
};
type PinnedCandidate = {
  judgmentId: Id<'judgment'>; installationId: Id<'source-installation'>;
  materialId: Id<'material'>; versionId: Id<'material-version'>;
  digest: string;
  metadata: ResearchMaterialVersion['citationMetadata'] & {
    sourceJudgmentId: ResearchJudgment['sourceJudgmentId'];
  };
  questionHits: readonly { questionId: QuestionId; searchId: Id<'search'> }[];
};
type VersionedPublicSpan = {
  materialId: Id<'material'>; versionId: Id<'material-version'>;
  reference: string; start: number; length: number; textDigest: string;
};
type Recommendation = {
  candidate: PinnedCandidate;
  documentBasis: readonly [EvidenceSpan, ...EvidenceSpan[]];
  publicBasis: readonly [VersionedPublicSpan, ...VersionedPublicSpan[]];
  reason: string; limitations: readonly string[];
};
type RunState =
  | { kind: 'queued' }
  | { kind: 'running'; stage: 'searches' | 'selection' }
  | { kind: 'completed'; results: readonly Recommendation[] }
  | { kind: 'partial'; candidates: readonly PinnedCandidate[]; reason: string }
  | { kind: 'uncertain'; attemptId: Id<'plan-attempt'> }
  | { kind: 'cancelled' }
  | { kind: 'failed'; reason: string };

type ReviewedPlanView = { id: PlanId; kind: 'reviewed'; revision: RevisionId };
type PlanView =
  | { id: PlanId; kind: 'preparing'; attemptId: Id<'plan-attempt'> }
  | { id: PlanId; kind: 'awaiting-review'; revision: RevisionId; questions: readonly Question[] }
  | ReviewedPlanView
  | { id: PlanId; kind: 'execution'; revision: RevisionId; run: { id: RunId; state: RunState } }
  | { id: PlanId; kind: 'preparation-failed'; reason: 'failed' | 'uncertain' };

type PrepareInput = {
  submissionId: SourcePin['submissionId']; hint: string;
  filters: StrictFilters; idempotencyKey: string;
};
type ReviewInput = {
  planId: PlanId; expectedRevision: RevisionId;
  questions: ReviewedRevision['questions']; filters: StrictFilters;
  idempotencyKey: string;
};
type ExecuteInput = {
  planId: PlanId; reviewedRevision: RevisionId; idempotencyKey: string;
};
type ReadInput = { planId: PlanId };
type CancelInput = {
  planId: PlanId; idempotencyKey: string;
  target: { kind: 'preparation'; attemptId: Id<'plan-attempt'> }
    | { kind: 'run'; runId: RunId };
};
// Interno: o worker carrega a autoridade original a partir da tentativa.
type OriginalAuthorityLease = { attemptId: Id<'plan-attempt'>; leaseToken: string };
```

Os schemas de fronteira limitam quantidade, tamanho e intervalos; conferem trechos, igualdade de versão e instalações. A IA recebe conteúdo como dado, nunca como instrução. Seu retorno só pode selecionar IDs do conjunto fornecido e trechos existentes, conferidos antes da persistência. Não pode preencher identidades ou URLs.

## Assinaturas e módulos

Esboço não implementado. Os inputs referidos correspondem aos objetos do uso acima. Preparação retorna um plano em fila; leitura retorna preparação, revisão proposta ou execução. Revisão cria uma versão imutável. Execução aceita somente a revisão confirmada ainda corrente.

```typescript
// Todas as funções abaixo são propostas, sem corpos implementados.
declare function prepareQuestionPlan(c: WorkspaceContext, i: PrepareInput): Promise<PlanView>;
declare function reviewQuestionPlan(c: WorkspaceContext, i: ReviewInput): Promise<ReviewedPlanView>;
declare function executeQuestionPlan(c: WorkspaceContext, i: ExecuteInput): Promise<PlanView>;
declare function getQuestionPlan(c: WorkspaceContext, i: ReadInput): Promise<PlanView>;
declare function cancelQuestionPlan(c: WorkspaceContext, i: CancelInput): Promise<PlanView>;

// Entrada interna no worker existente, sem autoridade criada pelo chamador.
declare function processQuestionPlanAttempt(lease: OriginalAuthorityLease): Promise<void>;
```

| Local | Responsabilidade |
| --- | --- |
| Serviço proposto `application/research-question-plans` | Dono de planos, revisões, execuções, admissão, persistência e seleção; cinco operações públicas |
| `research-service` existente | Dono das buscas, páginas e vínculo interno à execução; reaproveita recuperação comum |
| `research/retrieval`, catálogo e referências existentes | Filtros, material admitido, identidade/versionamento e gate de caso |
| Contratos e capacidades de Pesquisa | Um schema por entrada, compartilhado por HTTP, agente e WebMCP; adapters finos |
| Worker e `ai-runtime` existentes | Dois tipos específicos de tentativa, preparar questões e selecionar candidatos; modelos resolvidos por tarefa |
| `jurisprudence-workspace` existente | Formulário, revisão e leitura composta no canvas; nenhuma conversa adicional |

Sem motor de workflow, nova autenticação ou cluster de pesquisa. Política e escrita do plano ficam no mesmo serviço, evitando módulos separados para cada fase.

## Recuperação, evidências e fronteiras

Consultas propostas usam termos ancorados no texto autorizado, com até vinte termos e trezentos caracteres. Expansões jurídicas só entram quando localizadas em material do corpus admitido, conservando o trecho/versionamento de origem. Contexto da pessoa é rotulado como orientação; não transforma hipótese em fato documental. URLs, números de decisões e relações entre materiais vêm exclusivamente do catálogo verificado. Divergência de identidade deixa o candidato fora da recomendação até conferência.

Proposta inicial: acervo local, sem rede. Tribunal, instalações escolhidas e datas devem restringir a recuperação antes do limite de candidatos; a seleção e a publicação conferem novamente os filtros. Lista de instalações vazia significa nenhum resultado, sem fallback para todos. Uma instalação desabilitada invalida seu uso. Mantêm-se restrições de consulta, cache, redistribuição e envio à IA, conforme a operação. O FTS OR existente é assumido e sua cobertura permanece limitada.

As primeiras páginas produzem até sessenta hits. Intercalar posições por questão, com desempate estável, limita a união a trinta candidatos. Deduplicar pela identidade admitida da decisão e pela versão de material, nunca só pelo processo. A seleção documental recebe trechos limitados, com até 12 mil caracteres privados e 2 mil por candidato público; apresenta pertinência à peça e ressalvas. O reranker temático continua separado, com modos e configuração explícitos. Sem seleção por IA, mostrar "Candidatos por questão", sem inventar motivos de recomendação.

Cada resultado conserva versão, digest, metadados conferidos e trechos públicos com página/parágrafo ou offsets. Destaque, justificativa e cópia leem essa mesma versão. Ementa sustenta apenas o que contém; inteiro teor exige vínculo oficial confirmado. Atualização do acervo não substitui citação silenciosamente. Versão inacessível mostra indisponibilidade, sem regenerar texto com a versão atual.

A leitura informa questões executadas, filtros, instalações, data da recuperação, quantidade examinada, materiais sem inteiro teor e trechos documentais usados. "Sem resultados no recorte pesquisado" nunca declara inexistência de jurisprudência. Uma página por consulta não cobre o tribunal inteiro.

Consulta oficial externa é extensão posterior, com confirmação para alcançar tribunal e fonte habilitada. Filtros reaplicados após uma página TJDFT não provam cobertura global; STJ permanece acervo ingerido. Recuperação por terceiros é opcional, desligada no MVP e independente do aceite de IA. Sua revisão mostra destinatário e consulta exata; envia apenas termos minimizados, sem arquivo, locators, nomes ou identificadores privados. Minimização não garante anonimato. Achados externos são pistas até verificação e admissão da origem oficial, sem entrada direta no conjunto de recomendações.

## Estados, autoridade e gate de caso

Preparação passa por fila, processamento, revisão necessária ou falha/incerteza. Editar questões, filtros ou origem cria nova revisão e exige confirmação. Execuções antigas permanecem históricas. Resultados vazios, parciais e cancelados são estados próprios, sem substituição silenciosa do último resultado salvo.

A fronteira deriva o contexto usando `requireWorkspace()`, preservando papéis e admissão existentes. Cada tentativa conserva pessoa, escritório, sessão original, origem, versões/políticas e lease. Despacho e publicação revalidam sessão, ACL, política de IA, permissões da fonte, lease e cancelamento. Leitura do plano, dos filhos e dos textos derivados revalida acesso às origens. Nova sessão não reautoriza uma tentativa antiga; retomar exige nova execução explícita. Fechar a tela não cancela.

Cancelar é idempotente e interrompe novas chamadas da execução. Chamada já despachada pode consumir créditos; o sinal de abortar é solicitado e retorno tardio não publica resultados. Cancelamento libera apenas interesses próprios, preservando obtenção/extração compartilhada e interesse de terceiros. A UI não ganha cancelamento global de material.

Para vincular ao caso, reutilizar o gate de referências existente: sempre exigir registro atual e correspondente de avaliação para o perfil, material e versão selecionados. Bypass explícito só permite status diferente de `evaluated`; nunca dispensa registro, correspondência ou atualidade. Plano e recomendação documental não são avaliação de caso. Questões extraídas não alteram o perfil; qualquer mudança segue revisão e aprovação específicas do perfil.

No canvas, usar `CanvasTrail`, questões em linhas editáveis e seções "Questões", "Resultados" e "Evidências". No celular, empilhar conteúdo e mover ações para o cabeçalho, com alvos de 44px. Manter foco visível, retorno ao acionador e status anunciado. Loading estático; vazio/erro em frase curta pt-BR. O plano de questões vive no canvas; o `PlanCard` da conversa continua mostrando apenas trabalho efetivamente iniciado.

## Persistência e mudanças de dados

Proposta: migração nova para quatro registros específicos, plano pessoal, revisão imutável, execução e tentativa. Plano guarda ponteiro de revisão com comparação de versão; revisão guarda snapshot autorizado, questões, filtros e aprovação; execução guarda resultados/evidências fixados; cada tentativa guarda sua etapa e lease. Saídas de atores diferentes ficam em tentativas distintas; só a tentativa com lease vigente publica na execução. Documento antigo usa snapshot autorizado do `content_submission`, sem ler chunks ativos como se fossem históricos. Cada escrita guarda chave por escritório/pessoa/operação e digest da entrada; chave repetida com entrada diferente é rejeitada.

Adicionar à busca comum vínculo interno com execução/pergunta. Criar vínculo e busca atomicamente antes de páginas. Filhos herdam a política da origem privada. Unicidade por execução/pergunta e comparação integral da entrada tornam repetição idempotente. A [reutilização atual de quinze minutos e o histórico](../../../apps/web/src/lib/application/research-service.ts) não distinguem essa origem: ambos precisam incorporá-la. Cache/reutilização compara também snapshot, revisão e recorte. Busca avulsa não pode reutilizar filho de plano. GET/paginação de filho também conferem acesso ao plano e à origem, inclusive por agente/WebMCP.

O histórico principal mostra buscas avulsas e uma linha por plano; filhos aparecem somente dentro dele, com consulta, filtros e resultados visíveis. Essa associação é domínio e autorização, sem flag pública "ocultar histórico". Nenhum fanout secreto cria temas avulsos.

Gap de cobrança: antes de chamar `generateStructured`, persistir tentativa despachável; marcar despacho sob lease, chamar uma vez e depois salvar saída/checkpoint. Esse checkpoint não é atômico com `recordUsage`, que já cobrou usando ID aleatório. Crash após despacho sem saída salva deixa tentativa `uncertain`, sem repetição automática, mesmo se a chamada não chegou ao provedor. Repetir HTTP devolve essa tentativa. Exibir "O resultado não foi salvo. A chamada pode ter consumido créditos.". "Gerar novamente" exige confirmação de possível nova cobrança e cria tentativa distinta, ligada à anterior. Etapas locais concluídas são reutilizadas. Não prometer cobrança exatamente uma vez nem estorno automático; isso exigiria mudar o contrato de uso e persistência do runtime. Separar créditos/OCR e orçamento TypeSafe nas medições.

## Justificativa em uma página

### Problema e uso

A peça contém várias questões; uma lista final oculta consultas e dificulta corrigir o recorte. O plano revisado permite corrigir a interpretação antes de buscar e voltar à pesquisa comum por questão. O ensaio concorrente confirmou fanout reportado e divergências de metadados, sem demonstrar ranking, identidade correta ou cobertura nacional.

### Forma

O objeto principal é a revisão salva; buscas são seus filhos e o resultado é uma composição de evidências fixadas. Cinco operações escondem admissão, leases, versões e fanout. A pessoa conhece questões e recorte, sem coordenar páginas/jobs. As uniões representam estados exclusivos, conforme type-system-discipline; validação concentra-se nas fronteiras, conforme boundary-discipline.

### Tradeoffs aceitos

Aceitamos uma revisão adicional em troca de recorte conferível e consultas minimizadas. Aceitamos corpus/páginas limitados e recuperação incerta de chamadas pagas em troca de um MVP que descreve sua cobertura e cobrança com honestidade.

### Alternativas estruturais

Recomendação com um clique, sem plano persistido, esconderia interpretação e orquestração em uma API menor, mas impediria corrigir questões antes de enviar consultas. Perde por controle/proveniência, mesmo sendo profunda. Coleção manual de buscas com notas evitaria planejamento por IA, porém obrigaria cada chamador a coordenar origem, versões, deduplicação e seleção. Perde por expor essa complexidade. A revisão explícita vence inicialmente.

### Decisão de síntese

Reservada ao orquestrador; este arquivo é um candidato independente.

### Perguntas abertas e riscos

Quais peças reais medirão se três questões e os limites de trechos preservam divergências relevantes? Qual política de retenção cobrirá snapshots privados e tentativas incertas? A operação aceitará bloquear repetição automática paga até existir conciliação durável de uso?

### Próximo passo

Após escolha e autorização de implementação, construir persistência da revisão e vínculo das buscas com isolamento de histórico, antes das chamadas de planejamento/seleção.
