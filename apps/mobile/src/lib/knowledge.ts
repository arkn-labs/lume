import type { Knowledge, KnowledgeMode, KnowledgeScope, KnowledgeSettings } from '@k5/contracts/agent-knowledge';
import { apiJson } from './api';

/** The office's knowledge and the person's own, the always-read budget and the Cofre documents that can join them. */
export const getKnowledge = () => apiJson<KnowledgeSettings>('/api/agent/knowledge');

const path = (id: string) => `/api/agent/knowledge/${encodeURIComponent(id)}`;

/** A document added here is the person's, as on the web. */
export const addKnowledge = async (documentId: string, mode: KnowledgeMode) =>
  (await apiJson<{ knowledge: Knowledge }>('/api/agent/knowledge', { method: 'POST', body: JSON.stringify({ scope: 'personal', documentId, mode, note: '' }) })).knowledge;

/** The server refuses the change when the item changed since `item.version` was read. */
export const changeKnowledgeMode = async (scope: KnowledgeScope, item: Knowledge, mode: KnowledgeMode) =>
  (await apiJson<{ knowledge: Knowledge }>(path(item.id), { method: 'PUT', body: JSON.stringify({ scope, mode, note: item.note, version: item.version }) })).knowledge;

export async function removeKnowledge(scope: KnowledgeScope, id: string) {
  await apiJson(`${path(id)}?scope=${scope}`, { method: 'DELETE' });
}
