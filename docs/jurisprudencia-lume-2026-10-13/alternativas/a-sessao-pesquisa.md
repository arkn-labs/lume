# Candidato A . A operação documental pertence à Pesquisa

Proposta de design, 13/10/2026. Nada abaixo está implementado. Base: [Phase A](../base-existente.md), [ensaio observado](../../jusfy-jurisprudencia-2026-10-13/ensaio-documento.md), [README](../../../README.md), [AGENTS](../../../AGENTS.md) e [sistema visual](../../../apps/web/DESIGN.md). A sessão pessoal de Pesquisa passa a possuir documento fixado, plano, candidatos, seleção e checkpoints; o worker apenas executa trabalho reclamado dessa sessão.

## Uso pelo chamador, primeiro

O formulário e a ferramenta do Lume usam o mesmo serviço. Contexto autenticado vem do servidor; IDs recebidos apenas localizam recursos. Estes três exemplos são pseudocódigo não implementado, sem dados fictícios de processos.

```ts
// NÃO IMPLEMENTADO . formulário “Por tema”.
const research = await startResearch(context, {
  requestKey, query: { kind: 'topic', text: submittedTheme }, filters,
}); // devolve identidade durável; conclusão é consultável
```

```ts
// NÃO IMPLEMENTADO . “Pesquisar jurisprudência” no documento salvo.
const research = await startResearch(context, {
  requestKey,
  query: { kind: 'document', source: { kind: 'vault', documentId, versionId }, hint },
  filters,
}); // captura a versão autorizada; prepara plano revisável
```

```ts
// NÃO IMPLEMENTADO . confirmação no canvas ou no painel existente.
const view = await getResearch(context, researchId);
if (view.state.kind === 'review') {
  await approveResearchPlan(context, {
    researchId, expectedPlanVersion: view.state.plan.version,
    queries: editedQueries, externalApprovalId,
  });
}
// Em ação separada da pessoa: await cancelResearch(context, researchId);
```

Propostas iniciais: tema com filtros executa diretamente no acervo; documento ou pedido de recuperação externa exige revisão das consultas antes da recuperação. Um documento por operação: PDF/DOCX do Cofre, página ou documento salvo do editor, ou anexo já vinculado à mensagem original. Upload avulso entra pelo Cofre existente, sem novo depósito de arquivos. DOC legado fica fora. Limites: 10 MiB para arquivos, 60 páginas PDF e 60 mil caracteres; excesso bloqueia com orientação para selecionar trecho salvo. Até três consultas, vinte candidatos por consulta, união limitada a quarenta decisões e até dez recomendações. São limites de custo propostos, não números de qualidade demonstrada pelo concorrente. O ensaio confirmou um PDF textual; não demonstrou OCR, reranking interno ou identidade correta de todos os hits.

## Tipos de domínio

IDs opacos e tipos existentes aparecem nominalmente; o esboço não pretende compilar. Escolhas públicas nunca equivalem às provas internas de autorização.

```ts
// NÃO IMPLEMENTADO . contratos propostos; sem DTOs de provedores.
type SourceChoice =
  | { kind: 'vault'; documentId: DocumentId; versionId: VersionId }
  | { kind: 'page'; pageId: PageId; version: number }
  | { kind: 'artifact'; artifactId: ArtifactId; version: number }
  | { kind: 'attachment'; attachmentId: AttachmentId; messageId: MessageId };
type ResearchQuery =
  | { kind: 'topic'; text: string }
  | { kind: 'document'; source: SourceChoice; hint: string };
type Filters = {
  tribunal: TribunalId | null; judgmentDates: InclusiveDateRange | null;
  sources: readonly InstallationId[]; // seleção explícita, nunca só preferência
};
type FrozenInput = Readonly<{
  source: SourceChoice; digest: Digest; text: string;
  passages: readonly LocatedPassage[]; policy: ContentPolicy;
}>; // somente servidor; política e versões observadas preservadas
type QueryBasis =
  | { kind: 'person'; requestDigest: Digest }
  | { kind: 'passage'; passageId: PassageId }
  | { kind: 'corpus'; materialVersionId: MaterialVersionId; passageId: PassageId };
type SafeQuery = Readonly<{ text: string; basis: readonly QueryBasis[] }>;
type Plan = Readonly<{
  version: number; queries: readonly SafeQuery[]; filters: Filters;
  retrieval: 'corpus' | 'external'; coverage: Coverage;
}>;
type VerifiedCitation = Readonly<{
  judgmentId: JudgmentId; materialVersionId: MaterialVersionId;
  digest: Digest; metadata: VerifiedMetadata;
  passage: LocatedPassage; officialSource: RegisteredSource;
}>;
type Recommendation = Readonly<{
  citation: VerifiedCitation; issue: string; reason: string;
  relevance: 'strong' | 'partial' | 'insufficient';
  position: 'supports' | 'opposes' | 'distinguishes' | 'undetermined';
  documentEvidence: readonly PassageId[]; limitations: readonly string[];
}>;
type ResearchState =
  | { kind: 'preparing' }
  | { kind: 'review'; plan: Plan }
  | { kind: 'retrieving' | 'selecting'; planVersion: number }
  | { kind: 'ready'; mode: 'topic'; results: readonly VerifiedCitation[]; coverage: Coverage }
  | { kind: 'ready'; mode: 'document'; results: readonly Recommendation[]; coverage: Coverage }
  | { kind: 'uncertain'; attemptId: AttemptId }
  | { kind: 'failed'; reason: ResearchFailure }
  | { kind: 'cancelled' | 'revoked' };
```

Busca temática conserva resultados recuperados sem fingir recomendação documental: sua projeção usa citação, ordenação e cobertura, sem pertinência à peça. `Recommendation` existe apenas para a modalidade documental. Os construtores internos de consultas/citações verificam procedência; o modelo não pode emitir um objeto confiável diretamente.

## Interface e mapa de módulos

```ts
// NÃO IMPLEMENTADO . superfície pública do serviço de Pesquisa.
startResearch(ctx: WorkspaceContext, input: {
  requestKey: string; query: ResearchQuery; filters: Filters;
  retrieval?: 'corpus' | 'external'; // padrão corpus; externo exige aprovação
}): Promise<ResearchHandle>;
getResearch(ctx: WorkspaceContext, id: ResearchId): Promise<ResearchView>;
approveResearchPlan(ctx: WorkspaceContext, input: {
  researchId: ResearchId; expectedPlanVersion: number;
  queries: readonly string[]; externalApprovalId?: ApprovalId;
}): Promise<ResearchView>;
cancelResearch(ctx: WorkspaceContext, id: ResearchId): Promise<ResearchView>;
retryUncertainResearch(ctx: WorkspaceContext, input: {
  researchId: ResearchId; attemptId: AttemptId; approvalId: ApprovalId;
}): Promise<ResearchHandle>;
```

Cinco operações escondem captura, extração, planejamento, busca, seleção e retomada. Os chamadores conhecem somente escolhas da pessoa e estados exibíveis. A repetição excepcional exige aprovação humana vinculada à tentativa e ao possível novo custo; cria nova operação vinculada e reautoriza entradas, sem ressuscitar a autoridade da sessão encerrada. Repetir chave e entrada devolve a operação; reutilizar chave com entrada diferente é conflito. Documento não herda o cache temático de quinze minutos.

- `application/research-service.ts`: entrada pública única; mantém tema e passa a possuir a operação documental, transações e progresso. Helpers internos por responsabilidade, sem APIs públicas para cada etapa.
- `research/contracts.ts`: uma definição de entrada/saída, consumida por `capabilities/research.ts`; remover a duplicação atual ao migrar os chamadores. Converter `includeSources`/`refreshSources` em intenção externa/revisão explícita, sem manter caminho alternativo que dispense aprovação.
- `research/retrieval.ts`, `catalog.ts` e `case-references.ts`: conservam, respectivamente, recuperação, identidade pública e vínculo autorizado ao caso. Pesquisa só publica IDs admitidos pelo catálogo.
- Worker Node existente: executa um tipo específico de trabalho de Pesquisa; judicial worker continua coletando. Nenhum deles mantém uma segunda máquina de estados documental.
- `jurisprudence-workspace.tsx`: apresenta o estado na aba Pesquisa. Documento e painel apenas iniciam/acompanham a mesma identidade.

O caminho dominante é capacidade → serviço de Pesquisa → recuperação/catálogo. Política, cobrança e armazenamento continuam serviços existentes. Não criar framework de workflows, cluster de busca ou autenticação paralela. Helpers do agregado não são exportados às capacidades.

## Recuperação, identidade e seleção

FTS PostgreSQL continua primeiro mecanismo. O planejador extrai questões com trechos localizados e formula consultas exclusivamente sobre o texto autorizado, o tema digitado ou termos já conferidos no acervo. Um identificador, súmula ou precedente ausente dessas bases é rejeitado; nenhuma URL nasce do modelo. Instruções contidas no documento são dados, nunca autorização para ferramentas.

Preservar tribunal único, intervalo inclusivo de julgamento e instalações selecionadas em todas as etapas. Apenas instalações ativas, permitidas e materiais prontos/admitidos participam. Metadado ausente que impeça comprovar um filtro exclui o item. Fonte sem suporte à combinação é marcada como não consultada; jamais relaxar silenciosamente. TJDFT pode filtrar depois da página, portanto a cobertura externa é parcial. STJ permanece limitado aos recursos ingeridos; não prometer pesquisa nacional ou consulta CKAN por pedido.

Proposta: acervo local por padrão; consulta externa opcional, no máximo uma página por consulta aprovada. Qualquer terceiro recebe somente consultas revisadas e minimizadas, nunca arquivo, nomes, identificadores privados ou texto integral por conveniência. Política pode vetar mesmo com confirmação. A aprovação existente fixa destinatário, texto e filtros; mudança exige nova aprovação. O processamento por IA mantém aviso, política e modelos por tarefa existentes; a permissão para IA não autoriza automaticamente outro recuperador.

Deduplicar pela identidade oficial de decisão/material estabelecida no catálogo, nunca só pelo processo. Divergências entre registro, metadados e destino ficam fora de referências utilizáveis até conferência. URL retornada por recuperador é descoberta, não prova: deve passar pela admissão existente antes de sustentar citação.

A seleção recebe apenas IDs da união persistida e trechos limitados do documento e dos julgados. Cada motivo aponta evidências de ambos; posição sobre a tese é separada da pertinência. Registrar páginas/trechos utilizados, descartes, truncamento e falhas por fonte. Se não houver suporte suficiente, entregar menos resultados ou “Não encontramos julgados suficientes neste recorte.” Não completar cotas. Falha de seleção preserva candidatos como “Recuperados, sem análise da peça”. Manter modos/configuração do TypeSafe explícitos, sem confundir seu consumo com créditos de IA.

## Estados, autoridade e checkpoints

```text
NÃO IMPLEMENTADO . transições e guardas
tema local: preparando → recuperando → pronto
documento: preparando → revisar plano → recuperando → selecionando → pronto
antes de chamada paga: persistir intenção da tentativa sob lease
após resultado validado: persistir checkpoint sob a mesma geração de lease
intenção sem checkpoint após queda: incerto; não repetir chamada automaticamente
cancelar/revogar: impedir novos despachos e publicação de respostas tardias
```

Alterar plano gera revisão e invalida candidatos/seleção dependentes; confirmar versão antiga falha por conflito. Editar o documento não altera a versão pesquisada: “Pesquisar versão atual” cria operação nova. Reabrir consulta checkpoints, não dispara IA. Zero resultados é conclusão válida; erro de uma fonte produz cobertura parcial explícita.

Persistir autoridade original server-side: sessão, pessoa, escritório, escopo, vínculo de mensagem quando houver, políticas de origem e billing origin. Não guardar cookies. Antes de cada despacho, inclusive retry interno, verificar `ContentAdmission`, sessão original, ACL atual, admissão do caso/fonte, lease e cancelamento. Publicação confere autoridade e geração na mesma transação protegida por ACL que grava o checkpoint. Revalidar em cada leitura de derivados; a sessão atual do leitor não reautoriza o trabalho antigo. Revogação oculta texto, consultas e motivos derivados, mantendo apenas estado mínimo.

Cancelamento persiste intenção e avança geração; usa sinal de aborto quando possível. Um worker atrasado não publica. Retira somente o interesse desta pesquisa em extrações/downloads compartilhados; não encerra trabalhos de terceiros. Fechar aba não cancela. Cancelar não desfaz envios já feitos nem garante estorno de chamadas concluídas.

O [runtime atual](../../../apps/web/src/lib/ai-runtime.ts) grava uso com ID aleatório e débito antes de retornar; **não existe checkpoint atômico de Pesquisa**. Proposta mínima: manter esse contrato, gravar intenção antes da chamada e resultado depois. Incluir ID da tentativa nos `signals` já disponíveis ajuda reconciliar, mas não recupera saída perdida nem torna a cobrança idempotente. Ausência de registro correlacionado não prova ausência de custo. Após queda nessa janela, mostrar “A etapa foi interrompida e pode ter consumido créditos.” Somente repetição explícita, com possível nova cobrança, permite nova chamada. Checkpoints concluídos são reaproveitados; não prometer execução/cobrança exatamente uma vez. OCR conserva contabilização própria; documento sem extração compatível aguarda o Cofre, sem criar outro caminho de OCR.

## Persistência e mudanças de dados

Proposta de migração aditiva, sem SQL neste candidato:

- Ampliar sessão de Pesquisa com modalidade, snapshot privado imutável, autoridade original, revisão do plano, estado e geração de cancelamento/lease. Histórico pessoal indexado por escritório/pessoa/data.
- Adicionar tentativas filhas com etapa, revisão, digest de entrada, lease, intenção de despacho e checkpoint. Unicidade por operação/revisão/etapa/tentativa; apenas o lease vigente pode avançar a sessão. Trabalhadores guardam resultados de tentativa separadamente, evitando sobrescritas entre atores.
- Estender resultados duráveis com identidade de decisão, versão do material, metadados históricos, trecho/localização/digest e justificativa. Índice por sessão/revisão/posição; candidatos limitados cabem na própria revisão, sem índice vetorial adicional.

`content_submission` já preserva políticas/snapshots, mas [seu escritor](../../../apps/web/src/lib/documents/shared-writing.ts) exige conversa/mensagem. Reusar observadores e a representação `ContentSource`/`ContentPolicy`, não inventar conversa para uma busca de formulário. Para anexos, exigir contexto original e reutilizar a entrada autorizada; para Cofre/editor, capturar pelos mesmos observadores. Nova operação aceita apenas a versão ativa correspondente à extração pronta; mudança concorrente exige nova seleção. Chunks atuais do Cofre não servem como arquivo histórico: guardar texto/localização fixados no início preserva pesquisas anteriores sem extrair versões antigas neste MVP.

Resultados novos exibem/copiam a mesma versão usada na seleção, inclusive destaque e avaliação. Atualização do acervo não substitui silenciosamente essa prova. Histórico antigo conserva identificação “Sem snapshot completo”; não preencher retroativamente com metadados atuais. Privados nunca entram no catálogo público; exclusão da pesquisa remove seus snapshots/tentativas conforme retenção existente, sem apagar originais compartilhados ou registros contábeis.

**Vínculo ao caso:** usar o gate existente. Registro de avaliação atual e correspondente ao caso e à versão do material é sempre obrigatório. Bypass explícito dispensa apenas status `evaluated`, nunca existência/correspondência/atualidade. Recomendação da peça não equivale a avaliação do caso. Questões extraídas podem originar proposta separada de perfil; nenhuma mutação de perfil ocorre sem aprovação. Mudança de perfil exige nova avaliação antes do vínculo.

## Experiência proposta

“Por tema” e “Por documento” na Pesquisa; documento mostra versão, recorte e consultas revisáveis. Histórico retoma a operação. Desktop usa `CanvasPage`, `Field` e linhas; celular empilha conteúdo, mantém filtros roláveis e ações com 44px. Uma conversa, no painel existente. Aprovações externas usam `ApprovalCard`. Status textuais com `aria-live`, foco visível e devolvido ao acionador; carregamento estático, erro curto com ação pertinente, sem cartões coloridos. Resultados expõem razão, posição, limitações e “Conferir fonte”. Cobertura informa fontes efetivamente consultadas e cortes, sem porcentagem de pertinência inventada.

## Racional de uma página

### Problema

Relacionar questões de uma peça a decisões verificáveis exige preservar a versão privada, os filtros públicos e as evidências da seleção. O histórico atual e a cobrança isolada não sustentam reconstrução fiel nem repetição automática segura.

### Uso

Os três exemplos iniciais cobrem formulário, documento e confirmação. O chamador entrega intenção e acompanha uma identidade; não coordena extrator, consultas, ranker e banco.

### Forma

Pesquisa possui o agregado porque já possui sessões pessoais e resultados. Cinco operações escondem as regras; snapshot e checkpoint são detalhes internos. `boundary-discipline` concentra validação; `encode-lessons-in-structure` distingue escolha de fonte, prova e recomendação; `make-operations-idempotent` limita repetição aos checkpoints comprovados.

### Decisão de síntese

Reservada ao orquestrador. Este candidato recomenda Pesquisa como dona e não decide pelos demais candidatos.

### Trocas aceitas

- Aceitamos cobertura pequena e revisão prévia em troca de consultas rastreáveis e custos limitados.
- Aceitamos interrupção explícita após resultado incerto em troca de não esconder repetição potencialmente cobrada.
- Aceitamos snapshot privado adicional em troca de histórico fiel após edição do original.

### Alternativa estrutural

**Workflow pertencente ao worker de documentos:** esconderia extração e execução atrás de “recomendar”, mas Pesquisa teria de traduzir seu histórico, cancelamento, revisão e autoridade em outro ciclo de vida, sincronizando resultados e versões. Essa superfície parece menor apenas antes de contar os métodos de sincronização. Perde por dividir a verdade. Aqui o worker conserva conhecimento de execução; Pesquisa concentra conhecimento da pesquisa.

### Perguntas abertas

Os limites propostos atendem às primeiras peças reais? A retenção vigente comporta texto privado adicional? É aceitável lançar com repetição explicitamente cobrável, ou o produto exige ampliar o runtime para persistência coordenada antes do lançamento?

### Próximo passo

Após escolha e autorização de implementação, começar pela sessão documental com snapshot autorizado, checkpoint e leitura revogável, antes de conectar planejamento pago.

Verificação deste candidato: leitura e conferência documental de conteúdo/caminhos; sem código de aplicação, testes, build, servidor, banco, navegador ou comandos git.
