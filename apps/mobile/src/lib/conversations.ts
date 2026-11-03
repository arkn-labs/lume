import { apiJson } from './api';

export type Conversation = { id: string; title: string; updatedAt: string };

export async function createConversation(): Promise<Conversation> {
  const { conversation } = await apiJson<{ conversation: Conversation }>('/api/conversations', { method: 'POST', body: '{}' });
  return conversation;
}

/** Ends the turn on the server too: closing the stream alone leaves it running. */
export async function stopTurn(conversationId: string) {
  await apiJson(`/api/chat/${encodeURIComponent(conversationId)}/stop`, { method: 'POST' }).catch(() => undefined);
}
