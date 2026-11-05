import type { AgendaActivity, AgendaProposal } from '@k5/contracts/agenda';
import { apiJson } from './api';
import { listCases } from './cases';

/** Who, which client or which case an activity is tied to: an id and the name the rows show. */
export type Choice = { id: string; name: string };
export type AgendaChoices = { members: Choice[]; clients: Choice[]; cases: Choice[] };

/** What a new task or meeting, or an edited one, sends: the web form's fields. */
export type ActivityInput = Pick<AgendaActivity, 'kind' | 'title' | 'notes' | 'status' | 'dueOn' | 'startsAt' | 'endsAt' | 'clientId' | 'caseId' | 'assigneeId'>;

export type ActivityQuery = {
  openOnly?: boolean; kind?: AgendaActivity['kind']; status?: AgendaActivity['status']; query?: string; clientId?: string; caseId?: string;
  dueFrom?: string; dueTo?: string; from?: string; to?: string; limit?: number; offset?: number;
};

/** The web's `/api/agenda/<resource>/<operation>` routes, each a POST with the capability's input. */
export const agendaCall = <T>(operation: string, input: object) => apiJson<T>(`/api/agenda/${operation}`, { method: 'POST', body: JSON.stringify(input) });

/** A retry after a lost answer reuses the key, so the server keeps one copy; any change makes a new one. */
export const newIdempotencyKey = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export async function listActivities(query: ActivityQuery) {
  return agendaCall<{ activities: AgendaActivity[]; total: number }>('activities/list', query);
}

export async function getActivity(activityId: string) {
  return (await agendaCall<{ activity: AgendaActivity }>('activities/get', { activityId })).activity;
}

export async function createActivity(fields: ActivityInput, idempotencyKey: string) {
  return (await agendaCall<{ activity: AgendaActivity }>('activities/create', { ...fields, idempotencyKey })).activity;
}

/** Saves the fields given against the version read, as the web does; a stale version answers with a conflict. */
export async function updateActivity(activity: Pick<AgendaActivity, 'id' | 'version'>, changes: Partial<ActivityInput>, idempotencyKey = newIdempotencyKey()) {
  return (await agendaCall<{ activity: AgendaActivity }>('activities/update', { ...changes, activityId: activity.id, version: activity.version, idempotencyKey })).activity;
}

/** The office's people, its first hundred clients and its cases, which the rows name and the form offers. */
export async function loadChoices(): Promise<AgendaChoices> {
  const [members, clients, cases] = await Promise.all([
    agendaCall<{ members: Choice[] }>('members/list', {}),
    agendaCall<{ clients: Choice[] }>('clients/list', { limit: 100, offset: 0 }),
    listCases(),
  ]);
  return {
    members: members.members.map(({ id, name }) => ({ id, name })),
    clients: clients.clients.map(({ id, name }) => ({ id, name })),
    cases: cases.map(({ id, name }) => ({ id, name })),
  };
}

/** Opens a conversation of the Lume that carries out the task; the server says NOT_READY without an AI connection. */
export async function delegateTask(activityId: string) {
  return apiJson<{ conversationId: string; url: string }>('/api/agenda/delegate', {
    method: 'POST',
    body: JSON.stringify({ activityId, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
  });
}

/** The Lume's suggestions still waiting for this person's review, newest first. */
export async function listProposals() {
  return (await agendaCall<{ proposals: AgendaProposal[] }>('proposals/list', {})).proposals;
}

export async function getProposal(proposalId: string) {
  return (await agendaCall<{ proposal: AgendaProposal }>('proposals/get', { proposalId })).proposal;
}

/** The Lume reads a description and prepares a suggestion; nothing is saved. Without an AI connection the server says why. */
export async function interpretAgenda(message: string, idempotencyKey: string) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (await agendaCall<{ proposal: AgendaProposal }>('proposals/interpret', { message, timeZone, idempotencyKey })).proposal;
}

/** Saves the reviewed fields of a suggestion; a change names the activity and the version the person reviewed. */
export async function applyProposal(proposal: Pick<AgendaProposal, 'id' | 'version'>, payload: ActivityInput, target?: Pick<AgendaActivity, 'id' | 'version'>) {
  return (await agendaCall<{ activity: AgendaActivity }>('proposals/apply', {
    proposalId: proposal.id, version: proposal.version, payload, ...(target ? { activityId: target.id, activityVersion: target.version } : {}),
  })).activity;
}
