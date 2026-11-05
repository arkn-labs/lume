import type { ClientStage, CrmClient, LegalArea } from '@k5/contracts/crm-client';
import { agendaCall, newIdempotencyKey } from './agenda';

/** What a new client, or an edited one, sends: the web form's fields. */
export type ClientInput = Omit<CrmClient, 'id' | 'version' | 'createdAt' | 'updatedAt'>;

/** The web's filters of Clientes: the search, the relationship, the legal area and the linked case. */
export type ClientQuery = { query?: string; stage?: ClientStage; legalArea?: LegalArea; caseId?: string; limit?: number; offset?: number };

export async function listClients(query: ClientQuery) {
  return agendaCall<{ clients: CrmClient[]; total: number }>('clients/list', query);
}

export async function getClient(clientId: string) {
  return (await agendaCall<{ client: CrmClient }>('clients/get', { clientId })).client;
}

export async function createClient(fields: ClientInput, idempotencyKey: string) {
  return (await agendaCall<{ client: CrmClient }>('clients/create', { ...fields, idempotencyKey })).client;
}

/** Saves against the version read, as the web does; a stale version answers with a conflict. `caseIds` replaces the links. */
export async function updateClient(client: Pick<CrmClient, 'id' | 'version'>, changes: Partial<ClientInput>, idempotencyKey = newIdempotencyKey()) {
  return (await agendaCall<{ client: CrmClient }>('clients/update', { ...changes, clientId: client.id, version: client.version, idempotencyKey })).client;
}
