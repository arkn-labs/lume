import type { WorkingMemoryView } from '@k5/contracts/memory-entries';
import { apiJson } from './api';

/** The notes the Lume keeps about the person in this office, and what it concluded from the conversations. */
export const getMemory = () => apiJson<{ memory: WorkingMemoryView; inferred: string[] }>('/api/agent/memory/entries');

/** Rewrites one note; the server refuses it when the memory changed since `version` was read. */
export const saveNote = async (id: number, version: string, text: string) =>
  (await apiJson<{ memory: WorkingMemoryView }>(`/api/agent/memory/entries/${id}`, { method: 'PUT', body: JSON.stringify({ version, text }) })).memory;

export const deleteNote = async (id: number, version: string) =>
  (await apiJson<{ memory: WorkingMemoryView }>(`/api/agent/memory/entries/${id}?version=${encodeURIComponent(version)}`, { method: 'DELETE' })).memory;

/** The Lume forgets the notes and what it concluded; conversations and documents stay. */
export async function clearMemory() {
  await apiJson('/api/agent/memory', { method: 'DELETE' });
}
