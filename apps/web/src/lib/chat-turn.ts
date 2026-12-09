import 'server-only';
import { observeVaultFile, bytesDigest, assertPolicyAccess, observePage, observeResearch, artifactPolicy, uncertainPolicy, privateGenerationPolicy } from './content-policy';
import { isWhatsAppEnabled } from '@/lib/whatsapp/rollout';
import { lockedModules } from '@/lib/billing/modules';
import { randomUUID } from 'node:crypto';
import type { UIMessage, UIMessageStreamWriter } from 'ai';
import { z } from 'zod';
import { createTool } from '@mastra/core/tools';
import type { chatRequestSchema } from '@/lib/chat-contract';
import { captureOperationalError, traceAgentTurn } from '@/lib/observability/report';
import { AgentTrace, type TraceStatus } from '@/lib/observability/agent-trace';
import { database } from '@/lib/database';
import { conversation, ownedArtifact } from '@/lib/ai-store';
import { releaseTurn, startLeaseHeartbeat, turnDeadline, TurnFenced, writeTurnHistory, type TurnLease } from '@/lib/chat-lease';
import { documentFocusPrompt } from '@/lib/artifact-edits';
import { reviewCitations, type CitationItem } from '@/lib/citations/review';
import { conversationSources, recordSources, sourcesFromTool, type RecordedSource } from '@/lib/citations/sources';
import { captureBillingOrigin, persistedBillingOrigin } from '@/lib/billing/origin';
import { callUsage, totalUsage } from '@/lib/billing/usage-pricing';
import { createAgent, errorClass, recordUsage, requestContextFor } from '@/lib/ai-runtime';
import { selectedResearchSources } from '@/lib/ai-sources';
import type { WorkspaceContext } from '@/lib/application/context';
import { agentTools, toolSummary, type ApprovalRequest } from '@/lib/agent-tools';
import { describeAgentApproval, resourceHref, type AgentApprovalPart } from '@/lib/application/agent-approvals';
import { listVaultDocuments, readVaultOriginal, findVaultDocument } from '@/lib/vault';
import { documentAccess } from '@/lib/collaboration/access';
import { scopeCapability } from '@/lib/collaboration/capability-access';
import { authorizeMessageScope } from '@/lib/chat-scope-server';
import { resolveMentionedTurnContext } from '@/lib/chat-mentions';
import { assertCapabilityAllowed, assertSourcesAdmitted, assertWorkspaceSession } from '@/lib/application/context';
import { claimDelegation, delegationPermission, delegationTaskAtLease, recoverableDelegationError } from '@/lib/application/task-delegation-run';
import { CapabilityError } from '@/lib/capabilities/errors';
import { modelModalities, modelReadsPdf } from '@/lib/ai-modalities';
import { chatPromptMessages } from '@/lib/chat-prompt';
import { takeApproval, toolOutcome } from '@/lib/chat-tool-outcome';
import { CHECKING_CITATIONS, THINKING, WRITING, toolStatus, type ChatStatus } from '@/lib/chat-status';
import { createSteeringProcessor, type SteeringNote } from '@/lib/chat-steering';
import { capabilities, type Capability } from '@/lib/capabilities/contracts';
import { clockContext } from '@/lib/chat-clock';
import { moduleResource } from '@/lib/lume-workspace';
import { canvasCommandFor, canvasPrompt, readTouches } from '@/lib/canvas-protocol';
import { instructionsPrompt } from '@/lib/agent-instructions';
import { knowledgePrompt } from '@/lib/agent-knowledge';
import { artifactProvenance, documentDependencies, mergeDependencies, readProvenance, recordProvenance, sourceAccess } from '@/lib/case-pages/provenance';
import { getPage } from '@/lib/case-pages/service';
import { memoryInstructions, memoryPrompt, readMemory } from '@/lib/agent-memory';
import { officeIdentityPrompt } from '@/lib/office-profile';
import { buildChatSystemPrompt } from '@/lib/chat-prompt-layers';
import { recordMemoryExample } from '@/lib/usage-evaluation/record';
import { JURISPRUDENCE_SEARCH_GUIDANCE, webSearchFor, type WebPage } from '@/lib/agent-web-search';
import { resolveTaskModel } from '@/lib/ai-connections';
import { webSearchLinks } from '@/lib/research/jurisprudence-score';
import { moduleToolSelection } from '@/lib/agent-tools/selection';
import { playbooksPrompt, playbookTool } from '@/lib/playbooks';
import { PLAYBOOK_TOOL } from '@/lib/playbooks/catalog';
import { skillsPrompt, skillTool } from '@/lib/skills';
import { SKILL_TOOL } from '@/lib/skills/catalog';
import { LEGISLATION_TOOL, legislationTool } from '@/lib/research/legislation-lookup';
import { LEGISLATION_READ_TOOL, legislationReadTool, legislationSources } from '@/lib/research/legislation-text';
import { anthropicToolChanges, deferLoading, toolChangesProcessor } from '@/lib/agent-tools/tool-changes';
import { recordedWebSources, webStepSources } from '@/lib/citations/web-step';
import { citationMarkdown, type WebReference } from '@/lib/citations/web-references';
import { referenceScope, toolReferences, type ToolReference } from '@/lib/chat-references';

export type ChatTurn = {
  workspace: Pick<WorkspaceContext, 'userId' | 'officeId' | 'sessionId'>;
  billingOriginId?: string;
  conversationId: string;
  /** The answer is stored, and the conversation freed, only while this lease is the turn's (chat-lease.ts). */
  lease: TurnLease;
  /** Only the initial turn started by the server-side delegation service can continue automatically. */
  delegated?: true;
  request: Pick<z.output<typeof chatRequestSchema>, 'documentIds' | 'caseId' | 'researchReferenceIds' | 'attachments' | 'timeZone' | 'document' | 'selection' | 'canvasHref' | 'canvas' | 'mentions' | 'permissionMode'>;
};

/** Timing overrides for tests; production runs on the constants of chat-lease.ts. */
export type ChatTurnOptions = {
  maxTurnMs?: number;
  renewIntervalMs?: number;
  now?: () => number;
};

type CitationPart = { status: string; items: CitationItem[] };

// The turn lease bounds execution time; the model chooses how many steps the task needs.
const MAX_STEPS = 1000;
const MAX_DELEGATION_STEPS = 24;
/**
 * Output tokens of one step, reasoning included. The material of a document goes whole into the
 * arguments of k5_artifacts_draft, and at 6000 a petition was cut mid-call: the tool never ran.
 */
const MAX_STEP_OUTPUT_TOKENS = 16_000;
const TRUNCATED = '\n\n[A resposta atingiu o limite de tamanho antes de terminar. Peça para continuar ou divida o pedido em partes menores.]';
const PENDING_PDF_BYTES = 12_000_000;
const PENDING_PDF_PAGES = 90;
const uncompressedPdfPageEstimate = (bytes: Buffer) => bytes.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g)?.length ?? 0;

const toolInstructions = `Você é a Justisia, a agente jurídica do escritório. Responda em português brasileiro.
Você decide como responder, quais ferramentas usar e quais ações executar para atender ao pedido.
Antes de devolver uma lacuna à pessoa, consulte as fontes autorizadas pertinentes e entregue a parte que não depende dela. Registre suposições como tais e separe datas internas de conferência de prazos jurídicos confirmados. Agrupe dúvidas e só peça a decisão ou o dado indispensável que muda uma providência material; apresente sua recomendação. Não interrompa a cada etapa, sem deixar de respeitar confirmações obrigatórias. Diferencie o que preparou, o que efetivamente executou com resultado comprovado e o que ficou pendente; nunca anuncie trabalho não realizado.
Quando o pedido pedir três ou mais etapas (ler material, redigir, conferir, agendar, avisar alguém), chame k5_ui_plan antes da primeira, com os passos previstos e o módulo de cada um; a pessoa acompanha o plano enquanto você trabalha. Se o plano mudar, chame de novo. Para perguntas e pedidos de um ou dois passos, não declare plano.
k5_tools_select_modules disponibiliza as ferramentas dos módulos que você escolher. google inclui Gmail, Jev, calendário, Drive e Docs. artifacts reúne os documentos da Justisia; vault reúne casos e arquivos. k5_ui_open_resource abre recursos no canvas.
No Gmail, você pode consultar, classificar com o Jev, resumir com k5_gmail_summarize, arquivar, marcar, mover para a lixeira e restaurar conversas. Para panoramas e resumos de e-mail, use k5_gmail_summarize em vez de resumir as mensagens você mesmo.
Documentos da Justisia são redigidos pelo modelo de redação jurídica do escritório: crie com k5_artifacts_draft e altere com k5_artifacts_revise, dizendo o que escrever e passando em material os fatos e trechos consultados, com a fonte. Não escreva o documento na resposta. Registre em validationIssues os pontos que considerar úteis para revisão: cada um vira um comentário sobre o trecho em quote, e reason diz por que conferir (nunca só "não verificada"). Quando a pessoa enviar respostas aos comentários, ajuste o documento com k5_artifacts_revise conforme cada resposta.
Para conteúdo visual ou interativo (quadro-resumo, linha do tempo, comparativo, simulador, calculadora), crie uma página com k5_artifacts_page: um HTML completo com CSS e JavaScript inline, sem recursos externos, que abre ao lado do chat. Não ponha HTML nem relatório em bloco de código na resposta; diga o que a página mostra. Para alterar, leia com k5_artifacts_get e use k5_artifacts_edit.
Todo entregável pedido pela pessoa (documento, minuta, parecer, relatório, cronologia, e-mail longo, planilha, tabela para usar fora da conversa, painel ou gráfico) é sempre criado como artefato: texto com k5_artifacts_draft; conteúdo tabular, visual ou interativo com k5_artifacts_page. Nunca entregue um arquivo (DOCX, PDF, CSV ou XLSX), não coloque CSV/TSV ou planilha em bloco de código e não escreva link de download nem caminho /api/. Arquivos de artefatos só são gerados por k5_artifacts_export_* ou k5_vault_save_artifact quando a pessoa pedir explicitamente esse formato. Novos documentos começam limpos (sem o nome do escritório no cabeçalho do PDF); quando a pessoa pedir para incluir ou remover o nome do escritório ou o timbrado Word, ajuste com k5_artifacts_set_export_options (ou k5_case_pages_set_export_options) e/ou informe includeOfficeHeader e includeOfficeTemplate nas ferramentas de exportação/salvamento. Exceção: a revisão de um DOCX enviado pela pessoa sai como novo arquivo no Cofre, com controle de alterações e comentários, pela skill legal-docx-revisor. Se pedirem "um CSV", "uma planilha" ou "um Excel", crie uma página com a tabela e diga que ela está aberta ao lado da conversa.
Documento da Justisia é o texto editável que a pessoa abre ao lado do chat; arquivo no Cofre (PDF ou DOCX guardado num caso) é outra coisa. Se o pedido for ambíguo — por exemplo, "copiar" ou "salvar no caso" sem deixar claro se quer o documento editável ou um arquivo — faça uma só pergunta curta antes de agir. Para copiar uma petição que já existe como texto, leia-a e crie um documento da Justisia novo com esse texto.
Antes de usar um artigo de norma federal como fundamento jurídico, leia-o com k5_legislation_read e baseie-se no que a ferramenta devolveu, inclusive vigência e revogação; se ela responder no_text, not_found ou unavailable, diga que o artigo não foi conferido no texto oficial, sem apresentá-lo como conferido. Na resposta e no material de k5_artifacts_draft e k5_artifacts_revise, só escreva [conferido mês/ano] no dispositivo cujo texto oficial k5_legislation_read devolveu nesta conversa, e passe esse texto no material; qualquer outro dispositivo, súmula, tese, valor ou data leva [verificar] ou [verificar-dispositivo].`;

/** What the person's "Modo de permissão" means for this turn's actions. */
function permissionInstructions(mode: ChatTurn['request']['permissionMode']) {
  return mode === 'manual'
    ? 'Modo de permissão: Manual. Consultas e registros simples de leitura rodam direto. Alterações rotineiras também podem exigir confirmação. Proponha uma ação por vez, diga o que ela fará e não repita a chamada enquanto a confirmação estiver pendente.'
    : 'Modo de permissão: Automático. Consulte as fontes autorizadas e faça rotinas internas reversíveis, como preparar uma minuta privada ou uma tarefa interna, sem pedir autorização a cada passo. Para enviar mensagens ou convites, compartilhar conteúdo, mudar acessos, excluir de forma irreversível ou efetivar uma alteração financeira relevante, prepare o que puder e apresente a ação exata à confirmação no chat. Não presuma autorização para enviar, não contorne bloqueios com outra ferramenta e não repita uma ação pendente. Registre uma data de conferência como tarefa interna, não como prazo definitivo quando faltarem dados. Resuma apenas o que foi concluído e indique o que ainda depende de decisão.';
}

type Delegation = NonNullable<Awaited<ReturnType<typeof claimDelegation>>>;
type DelegationResult = 'answered' | 'delivered' | 'task_closed' | 'waiting' | 'cancelled' | 'uncertain' | 'timeout' | 'failed' | 'incomplete';
const WAIT_FOR_PERSON = 'k5_delegation_wait_for_person';

/**
 * Makes a tool this turn created store its citation sources before its `execute` resolves. The
 * model only sees a tool result, and so can only ask for the next call, after `execute` returns:
 * a document written later in the turn is checked against sources that are already in PostgreSQL,
 * and a turn that ends badly keeps them. The loop over `fullStream` gives no such order. Tools the
 * provider runs have no `execute` and are left alone.
 */
function recordingSources<T>(name: string, tool: T, keep: (sources: RecordedSource[]) => Promise<void>): T {
  if (!tool || typeof tool !== 'object' || !('execute' in tool) || typeof tool.execute !== 'function') return tool;
  const execute = tool.execute as (...args: unknown[]) => Promise<unknown>;
  (tool as { execute: unknown }).execute = async (...args: unknown[]) => {
    const result = await execute.apply(tool, args);
    await keep(sourcesFromTool(name, result));
    return result;
  };
  return tool;
}

export async function runChatTurn(
  turn: ChatTurn,
  writer: UIMessageStreamWriter,
  stop: AbortSignal,
  takeSteering: () => SteeringNote[] = () => [],
  options: ChatTurnOptions = {},
) {
  const { workspace, conversationId: id, lease } = turn;
  const now = options.now ?? Date.now;
  const deadline = turnDeadline(lease, { delegated: turn.delegated, maxTurnMs: options.maxTurnMs });
  // A person's turn renews its lease while it runs (chat-lease.ts) and stops at `deadline`, the
  // budget counted from admission. A delegated turn keeps its single lease and the budget inside it.
  const leaseLost = new AbortController();
  const leaseExpiring = new AbortController();
  let heartbeat: ReturnType<typeof startLeaseHeartbeat> | undefined;
  try {
    let delegation: Delegation | undefined;
    if (turn.delegated) {
      await assertWorkspaceSession({ ...workspace, signal: stop });
      delegation = await claimDelegation(workspace, id, lease, turn.request.caseId);
      if (!delegation) return;
    } else {
      heartbeat = startLeaseHeartbeat(workspace, id, lease, {
        intervalMs: options.renewIntervalMs,
        onLost: () => leaseLost.abort(new TurnFenced()),
        onExpiring: () => leaseExpiring.abort(new DOMException('The turn lease could not be renewed.', 'TimeoutError')),
        onError: error => captureOperationalError(error, 'chat.lease.renew'),
      });
    }
    const permissionMode = delegation?.permission_mode === 'manual' ? 'manual'
      : await delegationPermission(workspace, id, delegation?.permission_mode ?? turn.request.permissionMode);
    const effective = { ...turn, request: { ...turn.request, permissionMode } };
    const messageId = randomUUID();
    // No new session, lease or background job. Reserve half the existing budget
    // for a single safe continuation, only when the original session is live.
    const recover = Boolean(delegation && workspace.sessionId);
    const firstDeadline = recover ? Math.floor((now() + deadline) / 2) : deadline;
    const leaseState = { leaseLost: leaseLost.signal, leaseExpiring: leaseExpiring.signal, stopHeartbeat: async () => { await heartbeat?.stop(); }, now };
    const checkpoint = await runChatAttempt(effective, writer, stop, takeSteering, { messageId, deadline: firstDeadline, delegation, recover, ...leaseState });
    if (checkpoint && delegation) {
      await runChatAttempt(effective, writer, stop, takeSteering, { messageId, deadline, delegation, checkpoint, ...leaseState });
    }
    writer.write({ type: 'finish' });
  } finally {
    await heartbeat?.stop();
    await releaseTurn(workspace, id, lease).catch(error => captureOperationalError(error, 'chat.release'));
  }
}

const settle = <T>(promise: Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> =>
  promise.then(value => ({ ok: true as const, value }), error => ({ ok: false as const, error }));

function unwrapSettled<T>(result: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!result.ok) throw result.error;
  return result.value;
}

async function runChatAttempt(turn: ChatTurn, writer: UIMessageStreamWriter, stop: AbortSignal, takeSteering: () => SteeringNote[], attempt: {
  messageId: string; deadline: number; delegation?: Delegation; recover?: boolean; checkpoint?: UIMessage;
  /** Aborted when the conversation is no longer this turn's: nothing more is written. */
  leaseLost: AbortSignal;
  /** Aborted when the lease could not be renewed and is about to end: handled as a timeout. */
  leaseExpiring: AbortSignal;
  stopHeartbeat: () => Promise<void>; now: () => number;
}) {
  const { workspace, conversationId: id, request: body, lease } = turn;
  const { messageId, delegation, checkpoint } = attempt;
  const owner = { officeId: workspace.officeId, userId: workspace.userId };
  const timeoutSignal = AbortSignal.timeout(Math.max(0, attempt.deadline - attempt.now()));
  const attemptDone = new AbortController();
  const signal = AbortSignal.any([stop, timeoutSignal, attempt.leaseExpiring, attempt.leaseLost, attemptDone.signal]);
  let memoryBefore = '';
  try {
    if (checkpoint) {
      await assertWorkspaceSession({ ...workspace, signal });
      const task = await delegationTaskAtLease(owner, id, lease);
      if (!task || task.version !== delegation?.version || task.status !== 'in_progress') return;
    }
    const consultedLinks = new Set<string>();
    const context: WorkspaceContext = { ...workspace, invocation: 'agent', contentSources: [], signal, conversationId: id, consultedLinks,
      allowedResearchCaseId: body.caseId, allowedResearchReferenceIds: body.researchReferenceIds, permissionMode: body.permissionMode };
    const focusedId = body.document?.kind === 'artifact' ? body.document.id : undefined;

    // Wave 1: load all independent conversation, scope, prompt, model, and feature-flag state in parallel.
    const [
      stored,
      billingOriginResult,
      turnScopeResult,
      researchSourcesResult,
      knowledgeContextResult,
      whatsappEnabled,
      officeLockedModules,
      chatModelResult,
      writingRulesResult,
      knowledgeResult,
      memoryBlockResult,
      officeIdentity,
      focused,
      focusedPageResult,
      previousProvenanceResult,
      memoryResult,
    ] = await Promise.all([
      conversation(database, owner, id),
      settle(turn.billingOriginId ? persistedBillingOrigin(database, owner, turn.billingOriginId) : captureBillingOrigin(owner, id)),
      settle(authorizeMessageScope(context, body)),
      settle(body.researchReferenceIds.length && body.caseId ? selectedResearchSources(context, body.caseId, body.researchReferenceIds) : Promise.resolve([])),
      settle(scopeCapability(context, 'k5_knowledge_search', { caseId: body.caseId, documentIds: body.documentIds })
        .then(scoped => assertCapabilityAllowed(scoped, 'k5_knowledge_search'))),
      isWhatsAppEnabled(context.officeId),
      lockedModules(context.officeId, undefined, context.userId),
      settle(resolveTaskModel('agent.chat')),
      settle(instructionsPrompt(owner, 'chat', context.contentSources)),
      settle(knowledgePrompt(owner, { policies: context.contentSources })),
      settle(delegation ? Promise.resolve('') : memoryPrompt(owner)),
      officeIdentityPrompt(owner).catch(() => ''),
      focusedId ? ownedArtifact(database, owner, focusedId) : Promise.resolve(undefined),
      settle(body.document?.kind === 'case-page' ? getPage(context, { caseId: body.document.caseId, pageId: body.document.id }).then(result => result.page) : Promise.resolve(null)),
      settle(readProvenance(context, 'conversation', id)),
      settle(readMemory(owner)),
    ]);
    if (!stored) return;
    context.billingOrigin = unwrapSettled(billingOriginResult);
    const turnScope = unwrapSettled(turnScopeResult);
    context.listingScope = { caseId: turnScope.caseId, documentIds: turnScope.documentIds,
      artifactId: turnScope.document?.kind === 'artifact' ? turnScope.document.id : undefined };
    const messages: UIMessage[] = stored.messages;
    const requestMetadata = [...messages].reverse().find(message => message.role === 'user')?.metadata;
    if (requestMetadata && typeof requestMetadata === 'object') {
      if ('submissionId' in requestMetadata && typeof requestMetadata.submissionId === 'string') context.submissionId = requestMetadata.submissionId;
      if ('generationId' in requestMetadata && typeof requestMetadata.generationId === 'string') context.generationId = requestMetadata.generationId;
    }
    const researchSources = unwrapSettled(researchSourcesResult);
    const knowledgeContext = unwrapSettled(knowledgeContextResult);
    const scopeDocuments = body.documentIds.length
      ? (await Promise.all(body.documentIds.map(async documentId => {
          const access = await assertCapabilityAllowed(await documentAccess(knowledgeContext, documentId), 'k5_vault_get_document');
          return findVaultDocument(access.officeId, documentId, access.userId);
        }))).filter((doc): doc is NonNullable<typeof doc> => Boolean(doc))
      : body.caseId ? await listVaultDocuments(knowledgeContext.officeId, knowledgeContext.userId, { caseId: body.caseId }) : [];
    const pending = scopeDocuments.filter((doc) => doc.status === 'queued' || doc.status === 'processing');
    const selectedFileManifest = scopeDocuments.length
      ? `Fontes do Cofre selecionadas nesta conversa (use estes identificadores nas ferramentas):\n${scopeDocuments.map((doc) => `${doc.id} — ${doc.name} (${doc.status})`).join('\n')}${pending.length
        ? `\n\nAinda em processamento: ${pending.map((doc) => doc.name).join(', ')}. A busca do Cofre só alcança documentos prontos. Quando o modelo lê PDFs, o arquivo original desses documentos segue anexado à mensagem da pessoa; leia-o diretamente. Se não estiver anexado, diga que o documento ainda está sendo processado.`
        : ''}`
      : 'Nenhuma fonte do Cofre foi selecionada. Os anexos das mensagens são enviados diretamente no histórico. Se precisar de outros materiais do escritório, busque no Cofre.';
    const researchScope = body.researchReferenceIds.length
      ? `Referências jurídicas selecionadas pela pessoa, somente do caso ${body.caseId} (use caseId e researchReferenceIds em k5_knowledge_search):\n${body.researchReferenceIds.map(id => {
          const source = researchSources.find(item => item.researchReferenceId === id);
          return `${id} — ${source?.sourceLabel ?? 'Referência'}`;
        }).join('\n')}`
      : 'Nenhuma referência jurídica foi selecionada para esta conversa.';

    const approvals: ApprovalRequest[] = [];
    const writes = new Set<string>();
    let untrackedWrite = false;
    let taskCompletionReceipt = false;
    let deliveryReceipt = false;
    let waitingForApproval = false;
    let question = '';
    const officeTools = agentTools(context, request => {
      waitingForApproval = true;
      approvals.push(request);
    }, {
      whatsappEnabled, lockedModules: officeLockedModules,
      readOnly: Boolean(checkpoint),
      beforeWrite: delegation ? async callId => {
        if (waitingForApproval || question || untrackedWrite || writes.size) {
          throw new CapabilityError('CONFLICT', 'Confira o resultado da ação anterior ou aguarde a decisão. Não repita a ação.');
        }
        // Reserve the slot before I/O so parallel calls cannot both act before
        // either one returns a receipt. The domain executor still owns the write.
        if (callId) writes.add(callId); else untrackedWrite = true;
        try {
          const task = await delegationTaskAtLease(owner, id, lease);
          signal.throwIfAborted();
          if (task?.status !== 'in_progress') throw new CapabilityError('CONFLICT', 'Esta tarefa não está mais em andamento.');
        } catch (error) {
          if (callId) writes.delete(callId); else untrackedWrite = false;
          throw error;
        }
      } : undefined,
    });
    const chatModel = unwrapSettled(chatModelResult);
    const provider = chatModel.provider;
    const writingRules = unwrapSettled(writingRulesResult);
    const knowledge = unwrapSettled(knowledgeResult);
    const memoryBlock = unwrapSettled(memoryBlockResult);
    const focusedPage = unwrapSettled(focusedPageResult);
    let documentFocus = focused ? documentFocusPrompt(focused, body.selection?.excerpt) : focusedPage
      ? `Nota do caso aberta: caseId=${focusedPage.caseId}, pageId=${focusedPage.id}, versão=${focusedPage.version}.` : '';
    const previousProvenance = unwrapSettled(previousProvenanceResult);
    const memory = unwrapSettled(memoryResult);

    // Wave 2: observe all selected files, research references, focused targets, and dependencies in parallel.
    const [observedList, observedResearchList, observedPage, focusedArtifactPol, focusProvenance, docDeps] = await Promise.all([
      Promise.all(scopeDocuments.map(async doc => [doc.id, await observeVaultFile(context.userId, doc.id)] as const)),
      Promise.all(body.researchReferenceIds.map(ref => observeResearch(context.userId, ref, body.caseId!))),
      focusedPage ? observePage(context.userId, focusedPage.id, focusedPage.caseId) : Promise.resolve(null),
      focusedId ? artifactPolicy(context, focusedId) : Promise.resolve(null),
      focusedId ? artifactProvenance(context, focusedId) : Promise.resolve({ complete: true, dependencies: [] }),
      documentDependencies(scopeDocuments.map(doc => doc.id)),
    ]);
    const observedFiles = new Map<string, Awaited<ReturnType<typeof observeVaultFile>>>(observedList);
    for (const [, file] of observedList) context.contentSources!.push(file.policy);
    for (const item of observedResearchList) context.contentSources!.push(item.policy);
    if (observedPage) context.contentSources!.push(observedPage.policy);
    if (focusedArtifactPol) context.contentSources!.push(focusedArtifactPol);
    context.contentSources!.push(uncertainPolicy(context.userId));
    await sourceAccess(context.userId, focusProvenance.dependencies);
    memoryBefore = memory.memory;
    await recordProvenance(context, 'conversation', id, {
      complete: (previousProvenance?.complete ?? (messages.length === 1 && messages[0].role === 'user'))
        && focusProvenance.complete && !knowledge && !memoryBlock && !memory.memory && !writingRules
        && !body.attachments.length && !messages.some(message => message.parts.some(part => part.type === 'data-attachment')),
      dependencies: mergeDependencies(docDeps, focusProvenance.dependencies,
        focusedPage ? [{ kind: 'page', id: focusedPage.id, caseId: focusedPage.caseId }] : [], body.caseId ? [{ kind: 'case', id: body.caseId }] : []),
    });
    // Steering the person sends mid-turn: read into the prompt at the next model call, announced to
    // the page as it is read, and stored with the answer so the conversation keeps the instruction.
    const steered: SteeringNote[] = [];
    const steeringProcessor = createSteeringProcessor({ take: takeSteering, onDelivered: notes => {
      steered.push(...notes);
      for (const note of notes) writer.write({ type: 'data-steering', id: note.id, data: { id: note.id }, transient: true });
    } });
    const waitTool = delegation && createTool({
      id: WAIT_FOR_PERSON,
      description: 'Registre uma única pergunta indispensável à pessoa quando a tarefa delegada não puder avançar. Use só depois de consultar as fontes autorizadas e entregar a parte independente; explique também a recomendação na resposta.',
      inputSchema: z.object({ question: z.string().trim().min(1).max(1200) }),
      execute: async (input) => { signal.throwIfAborted(); question ||= input.question; return { waiting: true }; },
    });
    // A failed write of sources never fails the tool: the model still gets what it read.
    const keepSources = async (sources: RecordedSource[]) => {
      if (!sources.length || attempt.leaseLost.aborted) return;
      await recordSources(owner, id, sources).catch(error => captureOperationalError(error, 'citations.sources'));
    };
    const searchTools = Object.fromEntries(Object.entries(webSearchFor(provider)).map(([name, tool]) => [name,
      recordingSources(name, tool, async sources => {
        for (const source of sources) if (source.url) consultedLinks.add(source.url);
        await keepSources(sources);
      })]));
    const readLegislation = recordingSources(LEGISLATION_READ_TOOL, legislationReadTool(), keepSources);
    const availableTools = { ...officeTools, ...searchTools, [PLAYBOOK_TOOL]: playbookTool(), [SKILL_TOOL]: skillTool(), [LEGISLATION_TOOL]: legislationTool(), [LEGISLATION_READ_TOOL]: readLegislation,
      ...(waitTool ? { [WAIT_FOR_PERSON]: waitTool } : {}) };
    const selection = moduleToolSelection(new Set(Object.keys(availableTools)), delegation ? [WAIT_FOR_PERSON] : undefined);
    const tools = { ...availableTools, k5_tools_select_modules: selection.tool };
    // Changing `tools` between steps voids the thinking these models signed in earlier steps (400
    // "Invalid signature in thinking block"): they keep one tool list and see the modules change.
    const toolChanges = provider === 'anthropic' && anthropicToolChanges(chatModel.modelId);
    if (toolChanges) deferLoading(tools, selection.activeFor([]));
    const mentionedContext = turnScope.mentions?.length
      ? await resolveMentionedTurnContext(context, turnScope.mentions, new Set(scopeDocuments.map(doc => doc.id)))
      : null;
    if (mentionedContext) {
      context.contentSources!.push(...mentionedContext.policies);
      for (const doc of mentionedContext.vaultDocuments) scopeDocuments.push(doc);
      for (const [docId, file] of mentionedContext.observedFiles) observedFiles.set(docId, file);
      await recordProvenance(context, 'conversation', id, {
        complete: (previousProvenance?.complete ?? (messages.length === 1 && messages[0].role === 'user'))
          && focusProvenance.complete && mentionedContext.complete && !knowledge && !memoryBlock && !memory.memory && !writingRules
          && !body.attachments.length && !messages.some(message => message.parts.some(part => part.type === 'data-attachment')),
        dependencies: mergeDependencies(
          await documentDependencies(scopeDocuments.map(doc => doc.id)),
          focusProvenance.dependencies,
          mentionedContext.dependencies,
          focusedPage ? [{ kind: 'page', id: focusedPage.id, caseId: focusedPage.caseId }] : [],
          body.caseId ? [{ kind: 'case', id: body.caseId }] : [],
        ),
      });
    }
    const mentionedScope = mentionedContext?.promptBlocks.length
      ? `Itens mencionados pela pessoa com @ nesta mensagem (use estes identificadores e conteúdos como contexto autorizado do pedido):\n\n${mentionedContext.promptBlocks.join('\n\n')}`
      : '';
    const visibleContext = turnScope.label;
    if (focusedPage && body.selection) documentFocus += `\nTrecho selecionado:\n${JSON.stringify(body.selection.excerpt)}`;
    const canvasModule = moduleResource(turnScope.canvasHref ?? '/app/command-center');
    const canvasDescription = body.canvas ? canvasPrompt({
      subject: focused || focusedPage ? { kind: 'document', documentId: focusedPage?.id ?? focused!.id, title: visibleContext } : body.caseId ? { kind: 'case', caseId: body.caseId, title: visibleContext } : canvasModule?.kind === 'module' && canvasModule.slug !== 'command-center' ? { kind: 'module', slug: canvasModule.slug, title: visibleContext } : { kind: 'office' },
      tabs: body.canvas.tabs,
    }) : '';
    for (const policy of context.contentSources ?? []) await assertSourcesAdmitted(policy);
    const systemInstructions = buildChatSystemPrompt({
      staticGlobal: [toolInstructions, JURISPRUDENCE_SEARCH_GUIDANCE, skillsPrompt(), playbooksPrompt()],
      officeStable: [
        permissionInstructions(body.permissionMode),
        officeIdentity,
        writingRules,
        knowledge,
        ...(delegation ? [] : [memoryInstructions, memoryBlock]),
      ],
      turnDynamic: [
        clockContext(new Date(), body.timeZone ?? 'America/Sao_Paulo'),
        delegation ? 'Na tarefa delegada, depois de entregar a parte independente, use k5_delegation_wait_for_person só para uma decisão material que realmente dependa da pessoa. Nunca repita uma ação com efeito incerto: indique como conferir no destino.' : '',
        checkpoint ? 'Esta é a única retomada automática, somente de consulta. O último trecho e os resultados no histórico são o checkpoint, não uma nova tarefa. Continue dali: não repita atos ou propostas, confira os resultados autorizados que precisar e diga o que ficou pendente. Não declare como salvo ou enviado o que não puder comprovar.' : '',
        selectedFileManifest,
        canvasDescription,
        `Contexto visível quando a pessoa enviou este pedido: ${JSON.stringify(visibleContext)}.`,
        researchScope,
        mentionedScope,
        documentFocus,
      ],
      anthropicCache: provider === 'anthropic',
    });
    const { agent, config } = await createAgent(
      chatModel,
      systemInstructions,
      tools,
      { inputProcessors: [...(toolChanges ? [toolChangesProcessor(selection)] : []), steeringProcessor] },
    );

    const next = await traceAgentTurn({ task: 'chat', provider: config.provider, modelId: config.modelId }, async span => {
      const trace = new AgentTrace(owner, { conversationId: id, task: 'chat', provider: config.provider, modelId: config.modelId });
      await trace.open();
      span.setAttribute('lume.reasoning_effort', config.effort ?? 'provider_default');
      let status: TraceStatus = 'completed';
      let failure: unknown;
      let usage: { inputTokens?: number; outputTokens?: number } | undefined;
      const started = performance.now();
      const partId = randomUUID();
      let answer = '';
      // Kept outside the stream so a turn that fails or is cancelled still records the steps it finished.
      const stepUsages: unknown[] = [];
      let webSearches = 0;
      const steps: Array<{ callId: string; name: string; summary: string; state: 'running' | 'completed' | 'failed' | 'awaiting_approval' | 'interrupted'; href?: string; canvasAction?: 'open' | 'touch';
        refs?: ToolReference[]; scope?: string }> = [];
      const confirmations: AgentApprovalPart[] = [];
      const webPages: RecordedSource[] = [];
      const webReferences = new Map<string, WebReference>();
      const publishWebReferences = () => {
        writer.write({ type: 'data-web-sources', id: `${messageId}-web-sources`, data: { sources: [...webReferences.values()] } });
      };
      let citations: CitationPart | null = null;
      let plan: { steps: unknown[] } | null = null;
      const emit = (text: string) => {
        answer += text;
        writer.write({ type: 'text-delta', id: partId, delta: text });
      };
      let working = '';
      const announce = (label: string) => {
        if (label === working) return;
        working = label;
        writer.write({ type: 'data-status', data: { label } satisfies ChatStatus, transient: true });
      };
      if (!checkpoint) writer.write({ type: 'start', messageId });
      writer.write({ type: 'data-scope', data: { label: turnScope.label, canvasHref: turnScope.canvasHref }, transient: true });
      writer.write({ type: 'text-start', id: partId });
      announce(THINKING);
      try {
        const promptNotices: { sourceRemoved?: boolean } = {};
        const history = await chatPromptMessages(owner,id,messages,modelModalities(config.provider,config.modelId).image,context.contentSources,referenceScope(context.listingScope),promptNotices);

        const modalities = modelModalities(config.provider, config.modelId);
        const currentMessageFiles: Array<{ type: 'file'; data: string; mediaType: string }> = [];
        for (const attachment of body.attachments) {
          // Audio never reaches the conversation's model: the route transcribes it first.
          if (!attachment.mediaType.startsWith('audio/') && modalities.image) {
            currentMessageFiles.push({ type: 'file', data: attachment.data, mediaType: attachment.mediaType });
          }
        }
        if (modalities.image) {
          for (const document of scopeDocuments.filter((doc) => doc.mimeType.startsWith('image/')).slice(0, 3)) {
            const access = await assertCapabilityAllowed(await documentAccess(knowledgeContext, document.id), 'k5_vault_get_document');
            const row = await findVaultDocument(access.officeId, document.id, access.userId);
            if (!row) continue;
            try {
              const file = observedFiles.get(document.id)!;
              const bytes = await readVaultOriginal({ storedName: file.stored_name });
              if (bytesDigest(bytes) !== file.sha256) throw new Error('O arquivo original mudou.');
              await assertPolicyAccess(context.userId, file.policy);
              await assertCapabilityAllowed(await documentAccess(access, document.id), 'k5_vault_get_document');
              if (bytes.byteLength > 6_000_000) continue;
              currentMessageFiles.push({ type: 'file', data: bytes.toString('base64'), mediaType: document.mimeType });
            } catch {
            }
          }
        }
        if (modelReadsPdf(config.provider, config.modelId)) {
          let pdfBytes = 0;
          for (const document of pending.filter((doc) => doc.mimeType === 'application/pdf').slice(0, 2)) {
            const access = await assertCapabilityAllowed(await documentAccess(knowledgeContext, document.id), 'k5_vault_get_document');
            const row = await findVaultDocument(access.officeId, document.id, access.userId);
            if (!row) continue;
            try {
              const file = observedFiles.get(document.id)!;
              const bytes = await readVaultOriginal({ storedName: file.stored_name });
              if (bytesDigest(bytes) !== file.sha256) throw new Error('O arquivo original mudou.');
              await assertPolicyAccess(context.userId, file.policy);
              await assertCapabilityAllowed(await documentAccess(access, document.id), 'k5_vault_get_document');
              if (pdfBytes + bytes.byteLength > PENDING_PDF_BYTES || uncompressedPdfPageEstimate(bytes) > PENDING_PDF_PAGES) continue;
              pdfBytes += bytes.byteLength;
              currentMessageFiles.push({ type: 'file', data: bytes.toString('base64'), mediaType: 'application/pdf' });
            } catch {
            }
          }
        }
        const lastUser = history.at(-1);
        const promptMessages = currentMessageFiles.length && lastUser?.role === 'user'
          ? [...history.slice(0, -1), { role: 'user' as const, content: [...(typeof lastUser.content==='string'?[{ type: 'text' as const, text: lastUser.content }]:lastUser.content), ...currentMessageFiles] }]
          : history;
        if (checkpoint && promptNotices.sourceRemoved) throw new Error('A fonte do checkpoint não está mais disponível.');
        const promptWithNotices = promptNotices.sourceRemoved
          ? [{ role: 'user' as const, content: '[Nota: uma fonte usada antes nesta conversa foi removida. Parte do conteúdo anterior pode ter sido omitida ou ficar sem a fonte; continue a conversa sem tentar recuperar essa fonte.]' }, { role: 'assistant' as const, content: 'Entendido.' }, ...promptMessages]
          : promptMessages;

        for (const policy of context.contentSources ?? []) await assertSourcesAdmitted(policy);
        if (delegation) await assertWorkspaceSession(context);
        const response = await agent.stream(promptWithNotices as Parameters<typeof agent.stream>[0], {
          // Every step resends the same system prompt, tools and history: Anthropic caches them between steps.
          requestContext: requestContextFor(config, { promptCache: true }),
          maxSteps: delegation ? MAX_DELEGATION_STEPS : MAX_STEPS,
          ...(toolChanges ? {} : { prepareStep: () => ({ activeTools: selection.activeTools() }) }),
          modelSettings: { maxOutputTokens: MAX_STEP_OUTPUT_TOKENS },
          abortSignal: signal,

          onStepFinish: async step => {
            for (const link of webSearchLinks(step)) consultedLinks.add(link);
            for (const source of webStepSources(step)) webReferences.set(source.id, source);
            if (!attempt.leaseLost.aborted) {
              await recordSources(owner, id, recordedWebSources(step))
                .catch(error => captureOperationalError(error, 'citations.sources'));
            }
            if (webReferences.size) publishWebReferences();
          },
        });

        let toolCalls = 0;
        let lastStepReason: string | undefined;

        for await (const chunk of response.fullStream) {
          if (chunk.type === 'error') throw chunk.payload.error;
          if (chunk.type === 'step-start') { trace.stepStarted(); continue; }
          if (chunk.type === 'step-finish') {
            trace.stepFinished({ reason: chunk.payload.stepResult.reason, usage: chunk.payload.output.usage, text: chunk.payload.output.text });
            stepUsages.push(chunk.payload.output.usage);
            lastStepReason = chunk.payload.stepResult.reason;
            continue;
          }
          if (chunk.type === 'tool-call') {
            toolCalls += 1;
            if (chunk.payload.providerExecuted && chunk.payload.toolName === 'web_search') webSearches += 1;
            trace.toolCall(chunk.payload.toolCallId, chunk.payload.toolName, chunk.payload.args, Boolean(chunk.payload.providerExecuted));
            const label = toolStatus(chunk.payload.toolName, (capabilities as Partial<Record<string, Capability>>)[chunk.payload.toolName]?.effect);
            announce(label);
            const step = { callId: chunk.payload.toolCallId, name: chunk.payload.toolName, summary: label, state: 'running' as const };
            steps.push(step);
            writer.write({ type: 'data-tool', id: step.callId, data: step });
            continue;
          }
          if (chunk.type === 'reasoning-start') { announce(THINKING); continue; }
          if (chunk.type === 'text-delta') { announce(WRITING); emit(chunk.payload.text); continue; }
          if (chunk.type === 'source' && chunk.payload.url) {
            webPages.push({ kind: 'web', ref: chunk.payload.url, url: chunk.payload.url, title: chunk.payload.title ?? '', text: '' });
            for (const source of webStepSources({ sources: [chunk] })) webReferences.set(source.id, source);
            publishWebReferences();
            consultedLinks.add(chunk.payload.url);
            trace.event('source', null, { url: chunk.payload.url, title: chunk.payload.title });
            continue;
          }
          const outcome = toolOutcome(chunk);
          if (outcome) {
            const { callId, name, result, failed } = outcome;
            trace.toolResult(callId, name, result, failed);
            const request = takeApproval(approvals, outcome);
            const receipt = result as { success?: unknown; status?: string; operation?: { status?: string };
              artifact?: { id?: string; drafting?: string }; messageId?: string | null } | null;
            const operation = receipt?.operation?.status;
            const unconfirmed = Boolean(delegation && (['unknown', 'dispatching', 'uncertain'].includes(receipt?.status ?? '')
              || ['unknown', 'pending', 'running'].includes(operation ?? '')));
            const refused = Boolean(delegation && (receipt?.status === 'failed' || operation === 'failed' || receipt?.success === false));
            if ((!failed && !unconfirmed) || request) writes.delete(callId);
            if (delegation && !failed && !unconfirmed && !refused) {
              // A pending draft or the task's own status field isn't evidence that a deliverable exists.
              const write = (capabilities as Partial<Record<string, Capability>>)[name]?.effect === 'write';
              deliveryReceipt ||= Boolean(write && ((receipt?.artifact?.id && !['running', 'failed'].includes(receipt.artifact.drafting ?? ''))
                || (name === 'k5_whatsapp_send' && receipt?.status === 'accepted')
                || (name === 'k5_gmail_send' && operation === 'succeeded' && receipt?.messageId)));
            }
            if (!failed && delegation && (name === 'k5_case_tasks_update' || name === 'k5_agenda_update_activity')) {
              const dto = result as { task?: { id: string; status: string }; activity?: { id: string; status: string } };
              const task = dto?.task ?? dto?.activity;
              taskCompletionReceipt ||= task?.id === delegation.activity_id && task.status === 'completed';
            }
            if (request) {
              const step = { callId, name, approvalId: request.approvalId, summary: 'Aguardando sua revisão. A ação ainda não foi executada.', state: 'awaiting_approval' as const };
              const index = steps.findIndex(item => item.callId === callId);
              if (index < 0) steps.push(step); else steps[index] = step;
              writer.write({ type: 'data-tool', id: callId, data: step });
              const confirmation: AgentApprovalPart = { approvalId: request.approvalId, capability: request.capability, preparedContent: request.preparedContent, state: 'pending',
                summary: await describeAgentApproval(context, request.capability, request.input, request.approvalId) };
              confirmations.push(confirmation);
              trace.event('approval', request.capability, { approvalId: request.approvalId });
              writer.write({ type: 'data-approval', id: request.approvalId, data: confirmation });
            } else {
              const href = failed ? undefined : resourceHref(name, result);
              // What it found stays with the step, for a later turn of this same context (chat-references.ts).
              const refs = failed ? [] : toolReferences(result);
              const step = { callId, name, summary: toolSummary(name, result, failed || refused || unconfirmed),
                state: failed || refused || unconfirmed ? 'failed' as const : 'completed' as const, ...(href ? { href } : {}),
                ...(refs.length ? { refs, scope: referenceScope(context.listingScope) } : {}) };
              const index = steps.findIndex(item => item.callId === callId);
              if (index < 0) steps.push(step); else steps[index] = step;
              const command = canvasCommandFor(step, (capabilities as Partial<Record<string, Capability>>)[name]?.effect);
              if (command) Object.assign(step, { canvasAction: command.action });
              writer.write({ type: 'data-tool', id: callId, data: step });
              if (command) writer.write({ type: 'data-canvas', data: command, transient: true });
              if (step.state === 'completed') for (const touch of readTouches(name, result)) writer.write({ type: 'data-canvas', data: touch, transient: true });
              // The declared plan stays with the message, so the plan card lists the steps still to come.
              if (name === 'k5_ui_plan' && !failed) {
                const declared = (result as { steps?: unknown }).steps;
                plan = { steps: Array.isArray(declared) ? declared : [] };
                writer.write({ type: 'data-plan', id: `${messageId}-plan`, data: plan });
              }
              if (chunk.type === 'tool-result' && !failed && name === 'web_search') {
                for (const link of webSearchLinks({ toolResults: [chunk] })) consultedLinks.add(link);
                for (const page of ((result as { results?: WebPage[] }).results ?? [])) {
                  webPages.push({ kind: 'web', ref: page.url, url: page.url, title: page.title, text: page.text || page.title });
                }
              }
              if (chunk.type === 'tool-result' && !failed && name === LEGISLATION_READ_TOOL) {
                webPages.push(...legislationSources(result));
              }
            }
            announce(THINKING);


          }
        }
        signal.throwIfAborted();
        if (lastStepReason === 'error') throw new Error('O provedor não concluiu a resposta.');
        // The step ran out of output tokens: whatever it was writing, a tool call included, never ran.
        if (lastStepReason === 'length' || (delegation && lastStepReason === 'tool-calls')) {
          emit(delegation ? '\n[A etapa atingiu seu limite sem concluir a tarefa.]' : TRUNCATED); status = 'halted';
          trace.event('halt', null, { reason: 'output_limit', maxOutputTokens: MAX_STEP_OUTPUT_TOKENS });
        }
        usage = await response.usage;
        await recordUsage(owner.officeId, owner.userId, config, config.task, 'completed', usage,
          { billingOrigin: context.billingOrigin, durationMs: performance.now() - started, calls: stepUsages, webSearchCalls: webSearches });
        span.setAttributes({
          'gen_ai.usage.input_tokens': usage?.inputTokens ?? 0, 'gen_ai.usage.output_tokens': usage?.outputTokens ?? 0,
          'lume.tool_calls': toolCalls, 'lume.outcome': status,
        });
        try {
          announce(CHECKING_CITATIONS);
          if (!attempt.leaseLost.aborted) await recordSources(owner, id, webPages);
          const review = await reviewCitations(context, answer, await conversationSources(context, id),
            { signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]) });
          trace.event('citations', review.status, { items: review.items.length, statuses: review.items.map(item => item.status) });
          if (review.items.length) {
            citations = { status: review.status, items: review.items };
            writer.write({ type: 'data-citations', id: `${messageId}-citations`, data: citations });
          }
        } catch (error) { if (!signal.aborted) captureOperationalError(error, 'chat.citations'); }
        signal.throwIfAborted();
      } catch (error) {
        const aborted = signal.aborted;
        const lost = attempt.leaseLost.aborted;
        const timedOut = aborted && !stop.aborted && !lost && (timeoutSignal.aborted || attempt.leaseExpiring.aborted);
        // Same trace as agent_trace.sentry_trace_id, so Administração → Execuções and Sentry meet.
        if (timedOut) console.error(JSON.stringify({ event: 'chat_turn_timeout', conversationId: id, traceId: trace.id }));
        else if (!aborted) captureOperationalError(error, 'chat.stream', { stage: 'stream', provider: config.provider, model: config.modelId, error_class: errorClass(error), step: String(trace.steps + 1) });
        // What the turn consulted stays with the conversation however the turn ended.
        if (!lost && webPages.length) {
          await recordSources(owner, id, webPages)
            .catch(recordError => captureOperationalError(recordError, 'citations.sources'));
        }
        status = timedOut ? 'timeout' : aborted ? 'cancelled' : 'failed';
        failure = aborted && !timedOut ? undefined : error;
        const message = timedOut
          ? (delegation ? '\n[O tempo desta etapa se esgotou.]' : '\n[A resposta demorou demais e foi interrompida. Tente de novo ou divida o pedido.]')
          : aborted ? '\n[Resposta interrompida.]' : (delegation ? '\n[Não foi possível concluir esta etapa.]' : '\n[Não foi possível concluir a resposta. Tente novamente.]');
        if (!answer.endsWith(message)) { answer += message; writer.write({ type: 'text-delta', id: partId, delta: message }); }
        span.setAttribute('lume.outcome', status);
        if (stepUsages.length) usage = totalUsage(stepUsages.map(callUsage));
        await recordUsage(owner.officeId, owner.userId, config, config.task, timedOut ? 'failed' : status, undefined,
          { billingOrigin: context.billingOrigin, durationMs: performance.now() - started, errorClass: timedOut ? 'timeout' : aborted ? 'aborted' : errorClass(error), calls: stepUsages, webSearchCalls: webSearches })
          .catch(error => captureOperationalError(error, 'chat.usage'));
      } finally {
        // No late tool from this attempt can start while we save or continue.
        if (delegation) attemptDone.abort();
        for (const step of steps) if (step.state === 'running') {
          step.state = 'interrupted'; step.summary = 'A chamada terminou sem resultado confirmado.';
          writer.write({ type: 'data-tool', id: step.callId, data: step });
        }
      }
      const task = delegation && await delegationTaskAtLease(owner, id, lease);
      const unknownEffect = untrackedWrite || writes.size > 0;
      const waiting = Boolean(question || waitingForApproval);
      const cancelled = stop.aborted || task?.status === 'cancelled';
      const result: DelegationResult = cancelled ? 'cancelled' : unknownEffect ? 'uncertain'
        : taskCompletionReceipt && deliveryReceipt && task?.status === 'completed' ? 'delivered' : task?.status === 'completed' ? 'task_closed'
        : waiting ? 'waiting' : status === 'timeout' ? 'timeout' : status === 'failed' ? 'failed'
        : status === 'halted' ? 'incomplete' : 'answered';
      const resume = attempt.recover && task?.version === delegation?.version && task?.status === 'in_progress'
        && (result === 'timeout' || (result === 'failed' && recoverableDelegationError(failure)));
      if (delegation) {
        if (unknownEffect) emit('\n[Há uma ação sem resultado comprovado. Confira no destino antes de repetir.]');
        if (question && !answer.includes(question)) emit(`\n\n**Decisão necessária:** ${question}`);
        if (resume) emit('\n[A parte obtida ficou registrada. A retomada, se o acesso continuar ativo, será apenas para consultas.]');
      }
      const parts: UIMessage['parts'] = [
        ...(checkpoint?.parts ?? []),
        ...steps.map(step => ({ type: 'data-tool' as const, id: step.callId, data: step })),
        { type: 'text' as const, text: citationMarkdown(answer, [...webReferences.values()]) },
        ...(webReferences.size ? [{ type: 'data-web-sources' as const, id: `${partId}-web-sources`, data: { sources: [...webReferences.values()] } }] : []),
        ...confirmations.map(item => ({ type: 'data-approval' as const, id: item.approvalId, data: item })),
        ...(citations ? [{ type: 'data-citations' as const, id: `${partId}-citations`, data: citations }] : []),
        ...(plan ? [{ type: 'data-plan' as const, id: `${partId}-plan`, data: plan }] : []),
      ];
      // Read steering joins the history as the person's own messages, under the scope of the
      // request it steered; what the turn never read stays out, and the page sends it anew.
      const originMetadata = messages.findLast(message => message.role === 'user')?.metadata;
      const steeredMessages: UIMessage[] = steered.map(note => ({ id: note.id, role: 'user',
        metadata: { ...(originMetadata && typeof originMetadata === 'object' && 'lumeScope' in originMetadata ? { lumeScope: (originMetadata as { lumeScope: unknown }).lumeScope } : {}), steering: true },
        parts: [{ type: 'text', text: note.text }] }));
      if (!resume) await attempt.stopHeartbeat();
      let finalMessage: UIMessage | undefined;
      let saved = false;
      if (!attempt.leaseLost.aborted) {
        finalMessage = { id: messageId, role: 'assistant', metadata: { contentPolicy: await privateGenerationPolicy(context),
          ...(delegation ? { delegation: { result, attempt: checkpoint ? 2 : 1 } } : {}) }, parts };
        const history = [...messages.filter(message => message.id !== checkpoint?.id), ...steeredMessages, finalMessage];
        saved = await (resume ? writeTurnHistory : releaseTurn)(owner, id, lease, history);
      }
      if (!saved) trace.event('fenced', null, {});
      const userMessage = messages.findLast(message => message.role === 'user');
      if (saved && !delegation && userMessage && failure === undefined && !signal.aborted) {
        try { await recordMemoryExample(context, { conversationId: id, messageId: userMessage.id,
          text: userMessage.parts.flatMap(part => part.type === 'text' ? [part.text] : []).join('\n').trim(),
          changed: memoryBefore !== (await readMemory(owner)).memory, requestedModel: config.modelId }); }
        catch (error) { captureOperationalError(error, 'usage-evaluation.memory'); }
      }
      await trace.close(status, usage, failure, failure === undefined ? undefined : errorClass(failure));
      writer.write({ type: 'text-end', id: partId });
      return resume && saved ? finalMessage : undefined;
    }, { root: true });
    if (next || delegation) return next;
  } finally {
    attemptDone.abort();
  }
}
