import type { UIMessage } from 'ai';
import { apiJson } from './api';

export type Conversation = { id: string; title: string; updatedAt: string };

export async function createConversation(): Promise<Conversation> {
  const { conversation } = await apiJson<{ conversation: Conversation }>('/api/conversations', { method: 'POST', body: '{}' });
  return conversation;
}

export async function listConversations(): Promise<Conversation[]> {
  const { conversations } = await apiJson<{ conversations: Conversation[] }>('/api/conversations?limit=50');
  return conversations;
}

/** The stored messages, with the decisions on the Lume's requests already merged in by the server. */
export async function loadMessages(conversationId: string): Promise<UIMessage[]> {
  const { messages } = await apiJson<{ messages?: UIMessage[] }>(`/api/conversations/${encodeURIComponent(conversationId)}`);
  return Array.isArray(messages) ? messages : [];
}

/** Ends the turn on the server too: closing the stream alone leaves it running. */
export async function stopTurn(conversationId: string) {
  await apiJson(`/api/chat/${encodeURIComponent(conversationId)}/stop`, { method: 'POST' }).catch(() => undefined);
}
