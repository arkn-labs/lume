# Contratos propostos para a Pesquisa

Tipos e assinaturas do desenho escolhido. Os blocos abaixo são pseudocódigo de referência e não pretendem compilar. A implementação usa schemas Zod compartilhados pelo domínio, capacidades, HTTP, agente e WebMCP; compatibilidade, cobertura e validação estão em [implementação](implementacao.md).

## Uso do chamador

A pessoa preenche a Pesquisa ou escolhe uma versão no Cofre/editor. O adaptador resolve `WorkspaceContext` pela sessão. Nenhum consumidor coordena extrair, gerar consultas, cobrar e publicar.

```ts
// ESBOÇO NÃO IMPLEMENTADO. Os valores vêm do formulário autorizado.
const topic = await startResearchSearch(context, {
  kind: 'topic', query: form.query, criteria: form.criteria,
  sources: { kind: 'corpus' }, idempotencyKey: requestKey,
});

const byNumber = await startResearchSearch(context, {
  kind: 'identifier', identifier: numberForm.identifier,
  criteria: numberForm.criteria, sources: { kind: 'corpus' },
  idempotencyKey: numberRequestKey,
});

const document = await startResearchSearch(context, {
  kind: 'document', source: picker.source, hint: documentForm.hint,
  criteria: documentForm.criteria, idempotencyKey: documentRequestKey,
});
// O resultado informa preparando/revisão/resultados; reabrir não executa.
const view = await getResearchSearch(context, document.id);
if (view.kind === 'document' && view.state.kind === 'review') {
  await confirmResearchDocumentQueries(context, {
    searchId: view.id, expectedRevision: view.revision,
    questions: editedQuestions, criteria: reviewedCriteria,
    sources: { kind: 'corpus' }, idempotencyKey: executionKey,
  });
}
```

A origem do clique, revisão e eventual aprovação é construída pelo adaptador confiável. O agente não pode declarar que uma edição foi escrita pela pessoa. Quando usa aprovação, ela precisa corresponder à revisão, consultas, destinatários e digest do pedido, conforme o mecanismo existente.

## Entrada e critérios

```ts
// ESBOÇO NÃO IMPLEMENTADO. Id<K> e IsoDate vêm dos schemas validados.
type DocumentScope =
  | { kind: 'whole' }
  | { kind: 'references'; references: readonly [string, ...string[]] }
  | { kind: 'excerpt'; reference: string; text: string };
type DocumentSourceChoice =
  | { kind: 'vault'; documentId: Id<'vault-document'>; expectedVersion: number; scope: DocumentScope }
  | { kind: 'editor'; ref: DocumentRef; expectedVersion: number; scope: DocumentScope };

type Selection<T> =
  | { kind: 'available' }
  | { kind: 'selected'; values: readonly [T, ...T[]] };

type DecisionCategory = 'acordao' | 'decisao' | 'sentenca' | 'sumula' | 'outros';
// Unknown é ausência de dado, não uma inferência de tipo.
type TypeFilter = DecisionCategory | 'unknown';

type RequestedPeriod =
  | { kind: 'any' }
  | { kind: 'relative'; amount: 1 | 2 | 3 | 5; unit: 'month' | 'year' }
  | { kind: 'range'; from: IsoDate; to: IsoDate };

type Criteria = {
  tribunals: Selection<TribunalCode>;
  decisionTypes: Selection<TypeFilter>;
  installations: Selection<Id<'judicial-installation'>>;
  period: RequestedPeriod;
  order: 'relevance' | 'judgment_date';
};
type ResolvedCriteria = {
  tribunals: Criteria['tribunals']; decisionTypes: Criteria['decisionTypes'];
  installations: Criteria['installations']; order: Criteria['order'];
  dateField: 'judgment_date'; fromDate: IsoDate | null; toDate: IsoDate | null;
  anchorDate: IsoDate; // resolvida pelo servidor uma vez, data civil pt-BR
};

type SourceIntent =
  | { kind: 'corpus' }
  | { kind: 'official'; installations: readonly [Id<'judicial-installation'>, ...Id<'judicial-installation'>[]] };

type StartResearchInput = (
  | { kind: 'topic'; query: string; criteria: Criteria; sources: SourceIntent; idempotencyKey: string }
  | { kind: 'identifier'; identifier: {
      kind: 'cnj' | 'native'; value: string; tribunal: TribunalCode | null;
    }; criteria: Criteria; sources: SourceIntent; idempotencyKey: string }
  | { kind: 'document'; source: DocumentSourceChoice; hint: string;
      criteria: Criteria; idempotencyKey: string }
) & { approvalId?: string };
```

O catálogo só oferece categorias/fontes realmente aptas. A taxonomia é de decisão, separada de classe processual e de material ementa/inteiro teor. Acórdão inclui subtipo recursal quando a fonte o documenta; o tipo nativo e a versão do mapeamento são conservados. Súmula só fica disponível quando houver material e fonte compatíveis admitidos.

Relativos resolvem em datas absolutas na criação, com calendário civil e regra explícita para fim de mês/ano bissexto. Histórico preserva a escolha e o intervalo efetivo; reabrir Último ano não muda seu recorte. Fonte/data ausente não recebe preenchimento inferido. Os schemas rejeitam intervalo invertido, listas selecionadas vazias e combinações que não possam ser representadas honestamente.

Identificador é normalizado pelo formato suportado, preservando original, espécie e origem. CNJ pontuado/sem pontuação e identificadores nativos possuem aliases próprios. Um número nativo incompleto ou ambíguo pede esclarecimento ou retorna correspondências identificadas, sem passar por FTS temático. Vários julgados do mesmo processo não são duplicatas.

O picker pode mostrar referências autorizadas de página/parágrafo antes da análise. Scope é validado contra a versão lida, com texto do excerpt conferido no servidor. O plano guarda o recorte escolhido e as seções omitidas. Isso permite reduzir uma peça longa sem fingir leitura integral. O OCR de ingresso no Cofre conserva seu próprio custo; pesquisa reutiliza a extração e não cobra outro OCR pelo mesmo original.

A UI cria uma chave por intenção e a reutiliza em duplo clique/retry de transporte até receber a identidade da pesquisa. Depois de recarregar, reabre o histórico/pedido conhecido, em vez de iniciar automaticamente outra análise. Uma nova intenção/revisão deliberada recebe chave nova.

## Plano documental e evidências

Escolhas públicas são localizadores. Depois da leitura autorizada, o servidor cria a representação privada fixada. Não exportar snapshot bruto, política, storage key, sessão, plano de modelo ou lease no input público.

```ts
// ESBOÇO NÃO IMPLEMENTADO. Estruturas internas ou projeções server-issued.
type InputSnapshot = Readonly<{
  id: Id<'research-input'>; source: DocumentSourceChoice;
  sourceVersionId: string; originalSha256: string | null;
  textDigest: string; sections: readonly InputSection[];
  coverage: InputCoverage; policy: ContentPolicy;
}>;
type EvidenceSpan = Readonly<{
  id: Id<'input-span'>; snapshotId: InputSnapshot['id']; sectionId: string;
  reference: string; utf16Start: number; utf16End: number;
  textDigest: string; quote: string;
}>;
type Statement =
  | { kind: 'reported_in_piece'; text: string; basis: readonly EvidenceSpan['id'][] }
  | { kind: 'document_evidence'; text: string; basis: readonly EvidenceSpan['id'][] }
  | { kind: 'person_allegation'; text: string; receiptId: string }
  | { kind: 'unknown'; description: string };

type Question = Readonly<{
  id: Id<'question'>; wording: string;
  origin: 'inferred_from_piece' | 'person_reviewed';
  basis: readonly EvidenceSpan['id'][];
  facts: readonly Statement[]; proceduralContext: string | null;
  thesis: string | null; gaps: readonly string[];
  queries: readonly { id: Id<'query'>; text: string;
    purpose: 'main' | 'counterpoint' | 'distinction'; }[];
}>;
type QuestionPlanRevision = Readonly<{
  revision: number; snapshotId: InputSnapshot['id']; questions: readonly Question[];
  criteria: ResolvedCriteria; requestedPeriod: RequestedPeriod;
  sources: SourceIntent; inputDigest: string;
}>;
type ReviewedQuestionInput = {
  questionId: Question['id']; wording: string; thesis: string | null;
  queries: readonly { queryId: Id<'query'>; text: string; purpose: 'main' | 'counterpoint' | 'distinction' }[];
};
```

Trechos emitidos pelo modelo precisam existir exatamente na seção do snapshot. Identidade/offsets são resolvidos pelo servidor; não aceitar uma quote com hash fornecido pelo cliente como prova. Se a pessoa muda vocabulário, o registro da revisão conserva sua autoria e não passa a afirmar que esse texto consta na peça.

Uma petição pode relatar fatos sem comprová-los. A classificação é proposta/revisada, não constatação jurídica. Evidência de uma alegação continua distinguida de documento que a comprova. Pedido, fase e tese ausentes permanecem lacunas. Novas fontes ou recorte exigem nova captura/operação; editar questões cria revisão imutável, sem substituir a revisão histórica.

## Candidatos, avaliação e resultados

```ts
// ESBOÇO NÃO IMPLEMENTADO. Somente catálogo/leitores autorizados constroem provas.
type CandidateSnapshot = Readonly<{
  id: Id<'candidate'>; judgmentId: Id<'judgment'>;
  installationId: Id<'judicial-installation'>; sourceJudgmentId: string;
  materialVersionId: Id<'research-material-version'>; materialDigest: string;
  citation: CitationMetadataSnapshot;
  identity: 'consistent' | 'needs_review' | 'conflict';
  hits: readonly { questionId: Question['id']; queryId: Id<'query'>; rank: number }[];
  passages: readonly PublicEvidenceSpan[];
  coverage: 'ementa' | 'full_text_excerpt';
}>;
type FitEvaluation =
  | { kind: 'not_assessed'; reason: 'disabled' | 'shadow' | 'not_selected' }
  | { kind: 'assessed'; legal: number | null; factual: number | null; procedural: number | null;
      adequacy: 'adequate' | 'partial'; compositionVersion: string;
      stance: 'supports' | 'opposes' | 'mixed' | 'unrelated' | 'insufficient' | 'not_requested';
      evidence: readonly EvidenceComparison[]; limitations: readonly string[] }
  | { kind: 'insufficient_evidence'; limitations: readonly string[] }
  | { kind: 'failed'; reason: 'unavailable' | 'budget_exceeded' | 'invalid_output' };
type ResultSnapshot = Readonly<{
  resultId: Id<'research-result'>; candidate: CandidateSnapshot;
  fit: FitEvaluation; position: number; revision: number;
}>;
type SafeTextSnippet = {
  text: string; highlights: readonly { utf16Start: number; utf16End: number }[];
  materialVersionId: CandidateSnapshot['materialVersionId']; reference: string;
};
```

Tema/número usam resultados recuperados, sem inventar `FitEvaluation.assessed`. No documento, o modelo avaliador só referencia candidatos, questões e spans fornecidos. Motivos usam dimensões/trechos conferidos; nenhuma URL, processo ou passagem é criada pelo modelo. Posição sobre a tese fica separada da composição de relevância. Identidade pendente/conflitante não recebe uma citação considerada conferida.

Ordenação e candidatos são limitados ao conjunto persistido daquela execução. Cursor de documento navega esse conjunto e não despacha novas consultas. Cursor temático é vinculado a pesquisa, critérios, origem e ordem, com replay de página e exclusão de IDs já exibidos. Não compartilhar o cursor interno de offset do acervo como autorização para outra pesquisa.

## Estados e superfície pública

```ts
// ESBOÇO NÃO IMPLEMENTADO. Estado exclusivo, sem campos opcionais sempre obrigatórios.
type DocumentResearchState =
  | { kind: 'preparing'; progress: 'waiting_for_extraction' | 'capturing_input' }
  | { kind: 'planning' }
  | { kind: 'review'; plan: QuestionPlanRevision }
  | { kind: 'retrieving'; completedQueries: number; totalQueries: number }
  | { kind: 'assessing'; examined: number; selected: number }
  | { kind: 'ready'; coverage: RetrievalCoverage; pages: readonly SavedResultPage[] }
  | { kind: 'partial'; coverage: RetrievalCoverage;
      pages: readonly SavedResultPage[]; reason: string }
  | { kind: 'interrupted'; reason: 'dispatch_uncertain' | 'session_ended' | 'source_changed'; resumable: boolean }
  | { kind: 'failed'; reason: 'invalid_file' | 'no_text' | 'needs_scope' | 'model_unavailable' | 'invalid_plan' | 'storage_failure' }
  | { kind: 'cancelled' }
  | { kind: 'restricted' }; // projeção redigida, sem título/questões/trechos da origem

type ResearchSearchView =
  | { kind: 'topic' | 'identifier'; id: Id<'research-search'>;
      criteria: ResolvedCriteria; pages: readonly SavedResultPage[]; status: SearchStatus }
  | { kind: 'document'; id: Id<'research-search'>; revision: number; state: DocumentResearchState };

declare function startResearchSearch(ctx: WorkspaceContext, input: StartResearchInput): Promise<ResearchSearchView>;
declare function getResearchSearch(ctx: WorkspaceContext, id: Id<'research-search'>, options?: { revision?: number }): Promise<ResearchSearchView>;
declare function confirmResearchDocumentQueries(ctx: WorkspaceContext, input: {
  searchId: Id<'research-search'>; expectedRevision: number;
  questions: readonly ReviewedQuestionInput[]; criteria: Criteria;
  sources: SourceIntent; idempotencyKey: string; approvalId?: string;
}): Promise<ResearchSearchView>;
declare function cancelResearchDocument(ctx: WorkspaceContext, input: {
  searchId: Id<'research-search'>; idempotencyKey: string;
}): Promise<ResearchSearchView>;
declare function retryResearchDocument(ctx: WorkspaceContext, input: {
  searchId: Id<'research-search'>; expectedRevision: number; idempotencyKey: string;
}): Promise<ResearchSearchView>;
```

São cinco operações de domínio, com revisão e repetição deliberada quando necessárias. A revisão começa em zero antes do plano e avança por transição versionada; uma leitura pode pedir uma revisão histórica. Confirmar/repetir exige a revisão ativa, não uma versão arquivada. Extração, consulta individual, seleção, charging, geração de lease e publicação não são métodos públicos. Leitura usa a sessão atual e acesso atual; não despacha trabalho nem reautoriza a autoridade original de uma tentativa pendente.

`start/get/history/page` continuam nas capacidades existentes, com contratos ampliados e consumidores migrados juntos. Propor `k5_research_confirm_document_queries`, `k5_research_cancel_document` e `k5_research_retry_document` para as ações novas, com as mesmas fronteiras de sessão, publicação, política e confirmação. O cancelamento de downloads existente conserva seu significado específico e não é outro caminho para cancelar a recomendação.

Inputs sensíveis continuam em corpos POST. URLs só carregam IDs opacos. Outputs são privados/no-store e projetados por política. Schema de saída não contém storage locator, token, autoridade de execução ou payload externo. Não criar endpoints que aceitem candidatos, estado de avaliação ou resposta de IA prontos do navegador.

## Falhas e migração dos contratos

Conflito de revisão ou chave reutilizada com outra entrada retorna conflito, sem executar. Fonte privada inacessível não revela que o ID existe em outro escritório. Saldo, falta de OCR/modelo, extração parcial, filtro não suportado e despacho incerto têm códigos próprios e texto pt-BR. Zero resultados é conclusão válida no recorte; não é erro nem prova nacional de inexistência.

Migrar os chamadores de tema e a duplicação atual de filtros na mesma etapa, preservando histórico antigo com decodificação versionada. O registro canônico novo inclui kind, origem, versão, questão/revisão, critérios absolutos, ordem e schema version no digest. Não permitir que cache temático de quinze minutos reutilize um documento ou uma consulta interna de outro tipo.
