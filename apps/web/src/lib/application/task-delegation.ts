import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { database } from '@/lib/database';
import { assertCapabilityAllowed, assertLumeAdmission, type WorkspaceContext } from './context';
import { getActivity } from './agenda-service';
import { getCaseTask, taskAccess, taskRow, taskPolicy } from '@/lib/case-tasks/service';
import { combinePolicy } from '@/lib/content-policy';
import { documentTransaction } from '@/lib/documents/service';
import { CapabilityError } from '@/lib/capabilities/errors';
import { scopeCapability } from '@/lib/collaboration/capability-access';
import { planTaskModel } from '@/lib/ai-connections';
import { startChatRun } from '@/lib/chat-run';
import { admitTurn, releaseTurn, TurnRefused, type TurnLease } from '@/lib/chat-lease';
import { agendaEventStatement } from '@/lib/notifications/events';
import { requireAgentApproval } from './approvals-service';
import type { CapabilityInput } from '@/lib/capabilities/contracts';
import type { PermissionMode } from '@/lib/permission-mode';

export const taskDelegationInput = z.object({ activityId: z.string().min(1).max(64), timeZone: z.string().max(80).optional() }).strict();

export async function delegateAgentTask(context: WorkspaceContext, input: CapabilityInput<'k5_agenda_delegate_task'>) {
  const identity = await database.prepare('SELECT visibility,case_id FROM agenda_activity WHERE id=?')
    .get<{ visibility: string; case_id: string | null }>(input.activityId);
  const personal = { ...context, officeId: context.caseScope?.homeOfficeId ?? context.officeId, caseScope: undefined };
  const activity = identity?.visibility === 'case' && identity.case_id
    ? (await getCaseTask(personal, { caseId: identity.case_id, activityId: input.activityId })).task
    : (await getActivity(personal, { activityId: input.activityId })).activity;
  if (activity.version !== input.version) throw new CapabilityError('CONFLICT', 'A tarefa mudou. Consulte a versão atual antes de delegar.');
  const { approvalId, ...proposal } = input;
  await requireAgentApproval(context, 'k5_agenda_delegate_task', approvalId, proposal, input.activityId, 'Confirme o início da tarefa. Isto não confirma nenhuma ação da conversa delegada.');
  return delegateTask(context, { activityId: input.activityId, timeZone: input.timeZone }, { expectedVersion: input.version });
}

export async function delegateTask(context: WorkspaceContext, raw: unknown, options: {
  ready?: () => Promise<boolean>; start?: typeof startChatRun; expectedVersion?: number;
} = {}) {
  const input = taskDelegationInput.parse(raw);
  const identity = await database.prepare('SELECT visibility,case_id,office_id FROM agenda_activity WHERE id=?')
    .get<{ visibility: string; case_id: string | null; office_id: string }>(input.activityId);
  const shared = identity?.visibility === 'case';
  const authorized = { ...context, officeId: context.caseScope?.homeOfficeId ?? context.officeId, caseScope: undefined };
  // A click in Agenda authorizes starting, not acting with full access.
  const permissionMode: PermissionMode = context.invocation === 'agent' && context.permissionMode === 'complete' ? 'complete' : 'manual';
  if (shared) await taskAccess(authorized, identity.case_id!);
  else await assertCapabilityAllowed(authorized, 'k5_agenda_update_activity');
  const activity = shared ? { ...(await getCaseTask(authorized,{caseId:identity.case_id!,activityId:input.activityId})).task, kind:'task', clientId:null }
    : (await getActivity(authorized,input)).activity;
  if (activity.kind !== 'task') throw new CapabilityError('INVALID', 'Somente tarefas podem ser delegadas à Justisia.');
  const taskOfficeId = shared ? identity!.office_id : authorized.officeId;
  const lookup = await scopeCapability({ ...authorized, invocation:'agent' }, 'k5_knowledge_search', { caseId: activity.caseId ?? undefined, documentIds: [] });
  await assertCapabilityAllowed(lookup, 'k5_knowledge_search');
  const ready = options.ready ?? (async () => (await planTaskModel('agent.chat')).status === 'ready');
  const available = await ready();
  const requireReady = () => { if (!available) throw new CapabilityError('NOT_READY', 'A Justisia está indisponível. Confira a configuração de IA com o administrador.'); };
  const result = await documentTransaction(authorized, async (tx): Promise<{ id: string; lease: TurnLease | null }> => {
    const sharedRow = shared ? await taskRow(authorized,activity.caseId!,activity.id,tx) : undefined;
    if (activity.caseId) {
      await assertLumeAdmission(activity.caseId,tx);
    }
    const current = await tx.prepare('SELECT status,version,created_by FROM agenda_activity WHERE id=? AND office_id=? FOR UPDATE')
      .get<{ status: string; version: number; created_by: string }>(activity.id, taskOfficeId);
    if (!current) throw new CapabilityError('NOT_FOUND', 'Tarefa não encontrada.');
    if (options.expectedVersion !== undefined && current.version !== options.expectedVersion)
      throw new CapabilityError('CONFLICT', 'A tarefa mudou. Consulte a versão atual antes de delegar.');
    const existing = await tx.prepare(`SELECT c.id,d.initial_turn,(jsonb_array_length(c.messages::jsonb)=1) AS untouched
      FROM agenda_delegation d JOIN ai_conversation c ON c.id=d.conversation_id
      WHERE d.activity_id=? AND d.office_id=? AND d.user_id=? AND c.office_id=? AND c.user_id=?`)
      .get<{ id: string; initial_turn: string; untouched: boolean }>(activity.id, authorized.officeId, authorized.userId, authorized.officeId, authorized.userId);
    if (existing) {
      // Only a start that never claimed its receipt can be attempted again here.
      if (current.status === 'completed' || current.status === 'cancelled' || existing.initial_turn !== 'ready' || !existing.untouched) return { id: existing.id, lease: null };
      requireReady();
      try {
        const lease = await admitTurn(tx, authorized, existing.id);
        if (permissionMode === 'manual') await tx.prepare("UPDATE agenda_delegation SET permission_mode='manual' WHERE conversation_id=? AND office_id=? AND user_id=? AND initial_turn='ready'")
          .run(existing.id, authorized.officeId, authorized.userId);
        return { id: existing.id, lease };
      } catch (error) {
        if (error instanceof TurnRefused && error.reason === 'busy') return { id: existing.id, lease: null };
        throw error;
      }
    }
    if (current.status === 'completed' || current.status === 'cancelled') throw new CapabilityError('INVALID', 'Reabra a tarefa antes de delegá-la.');
    if (current.version !== activity.version) throw new CapabilityError('CONFLICT', 'A tarefa mudou. Atualize a página e tente novamente.');
    requireReady();
    const id = randomUUID();
    const text = `Execute esta tarefa${shared ? ' compartilhada do caso' : ' do escritório'}: ${activity.title}\n\nConsulte ${shared ? 'a tarefa compartilhada com k5_case_tasks_get' : 'a atividade com k5_agenda_get_activity'} ${activity.id} para conferir os dados atuais. Consulte as fontes autorizadas do caso e do cliente antes de escalar uma lacuna; entregue o que não depender dela e sinalize as premissas. Não trate a data da Agenda como prazo jurídico confirmado. Peça só a decisão ou o dado indispensável para mudar uma providência material, com recomendação. Mantenha a tarefa em andamento enquanto houver trabalho pendente; só proponha concluí-la depois de entregar o resultado. Confirmar a delegação não confirma outros atos. Cite resultados efetivamente obtidos e não declare escrita, envio ou conclusão sem o retorno que os comprove.\n\nDados da tarefa:\n${JSON.stringify({ title: activity.title, notes: activity.notes, dueOn: activity.dueOn, caseId: activity.caseId, clientId: activity.clientId })}`;
    const messageId=randomUUID(),submissionId=randomUUID();
    const scope={version:2,label:'Caso compartilhado',caseId:activity.caseId!,documentIds:[],researchReferenceIds:[]};
    const policy=sharedRow ? combinePolicy('',text,[taskPolicy(sharedRow)],'person',submissionId) : undefined;
    const messages = [{ id: messageId, role: 'user', parts: [{ type: 'text', text }],
      ...(policy ? {metadata:{contentPolicy:policy,submissionId,generationId:randomUUID(),lumeScope:scope}} : {}) }];
    await tx.prepare('INSERT INTO ai_conversation(id,office_id,user_id,title,messages) VALUES(?,?,?,?,?)')
      .run(id, authorized.officeId, authorized.userId, activity.title.slice(0, 80), JSON.stringify(messages));
    if(policy && sharedRow) {
      await tx.prepare(`INSERT INTO content_submission(id,office_id,user_id,conversation_id,message_id,request_text,scope,inputs,content_policy,input_format)
        VALUES(?,?,?,?,?,?,?::jsonb,?::jsonb,?::jsonb,2)`).run(submissionId,authorized.officeId,authorized.userId,id,messageId,text,
          JSON.stringify(scope),JSON.stringify([{title:sharedRow.title,content:sharedRow.notes,policy:taskPolicy(sharedRow)}]),JSON.stringify(policy));
      await tx.prepare(`INSERT INTO ai_source_provenance(office_id,user_id,resource_kind,resource_id,complete,dependencies)
        VALUES(?,?,'conversation',?,?,?::jsonb)`).run(authorized.officeId,authorized.userId,id,policy.eligible,JSON.stringify(policy.guards));
    }
    await tx.prepare("INSERT INTO agenda_delegation(activity_id,office_id,user_id,conversation_id,permission_mode,initial_turn) VALUES(?,?,?,?,?,'ready')")
      .run(activity.id, authorized.officeId, authorized.userId, id, permissionMode);
    if (current.status === 'pending') {
      const token = randomUUID();
      await tx.prepare("UPDATE agenda_activity SET status='in_progress',version=version+1,updated_at=CURRENT_TIMESTAMP,mutation_token=? WHERE id=? AND office_id=?")
        .run(token, activity.id, taskOfficeId);
      const event = agendaEventStatement(database, { officeId: taskOfficeId, activityId: activity.id, activityVersion: current.version + 1,
        mutationToken: token, actorUserId: authorized.userId, eventType: 'agenda.activity.changed',
        intendedRecipientIds: [current.created_by, ...(activity.assigneeId ? [activity.assigneeId] : [])],
        data: { activityTitle: activity.title, status: 'in_progress' }, createdAt: new Date().toISOString() });
      await tx.prepare(event.sql).run(...event.params);
    }
    return { id, lease: await admitTurn(tx, authorized, id) };
  });
  if (result.lease) {
    try {
      await (options.start ?? startChatRun)({ workspace: { userId: authorized.userId, officeId: authorized.officeId, sessionId: authorized.sessionId },
        conversationId: result.id, lease: result.lease, delegated: true,
        request: { caseId: activity.caseId ?? undefined, documentIds: [], researchReferenceIds: [], attachments: [], timeZone: input.timeZone } });
    } catch (error) {
      await releaseTurn(authorized, result.id, result.lease);
      throw error;
    }
  }
  return { conversationId: result.id, url: `/app/agents?conversationId=${encodeURIComponent(result.id)}${activity.caseId ? `&caseId=${encodeURIComponent(activity.caseId)}` : ''}` };
}
