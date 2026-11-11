import type { ConnectionStatus, InboxMessage, SendReceipt, Thread } from './whatsapp';

/** What the WhatsApp inbox says, on the web and in the app. */

export const messageStatusLabels = {
  received: 'Recebida', pending: 'Aguardando envio', dispatching: 'Enviando', accepted: 'Envio aceito',
  sent: 'Enviada', delivered: 'Entregue', read: 'Lida', failed: 'Falha no envio', unknown: 'Envio não confirmado',
} satisfies Record<InboxMessage['status'], string>;

/** WhatsApp's own limits: a text, a caption under a file, and no caption under an audio. */
const TEXT_MAX = 4096;
const CAPTION_MAX = 1024;

export const isAudio = (attachment: { mimeType: string | null } | undefined) => attachment?.mimeType?.startsWith('audio/') ?? false;
export const textLimitFor = (attachment: { mimeType: string | null } | undefined) => (attachment ? (isAudio(attachment) ? 0 : CAPTION_MAX) : TEXT_MAX);

export const contactName = (thread: Pick<Thread, 'participantName'>) => thread.participantName || 'Contato';

/** Who a message is from, under it: the contact, the office through the Lume, or the office's own phone. */
export function messageAuthor(message: Pick<InboxMessage, 'direction' | 'source'>, contact: string) {
  if (message.direction === 'inbound') return contact;
  return message.source === 'whatsapp_business_app' ? 'Enviada pelo celular' : 'Escritório';
}

/** What one send asks of the server; the key makes a repeated send of the same attempt land once. */
export type SendIntent = { threadId: string; text: string; idempotencyKey: string; attachmentId?: string };

/** Where a send stands: on its way, without an answer, refused, or answered with the provider's status. */
export type SendAttempt =
  | { kind: 'sending'; intent: SendIntent }
  | { kind: 'uncertain'; intent: SendIntent; error: string }
  | { kind: 'failed'; intent: SendIntent; error: string }
  | { kind: 'receipt'; intent: SendIntent; receipt: SendReceipt };

const UNSETTLED: readonly SendReceipt['status'][] = ['pending', 'dispatching', 'unknown'];
const LANDED: readonly SendReceipt['status'][] = ['accepted', 'sent', 'delivered', 'read'];

/** The provider took the message, so the draft and its file can go. */
export const sendLanded = (receipt: SendReceipt) => LANDED.includes(receipt.status);
/** The send may or may not have gone: "Verificar este envio" asks again with the same key. */
export const sendCheckable = (attempt: SendAttempt | undefined) =>
  attempt?.kind === 'uncertain' || (attempt?.kind === 'receipt' && UNSETTLED.includes(attempt.receipt.status));
/** No other message goes out while this one is unresolved. */
export const sendUnresolved = (attempt: SendAttempt | undefined) => attempt?.kind === 'sending' || sendCheckable(attempt);

export const SEND_UNAVAILABLE = 'Não é possível enviar agora. Confira a conexão e o prazo de resposta.';
export const SEND_UNCERTAIN = 'A conexão caiu antes da confirmação. Verifique este envio antes de tentar enviar outra mensagem.';

export function attemptMessage(attempt: SendAttempt) {
  if (attempt.kind === 'sending') return 'Aguardando a confirmação do envio…';
  if (attempt.kind === 'failed' || attempt.kind === 'uncertain') return attempt.error;
  if (attempt.receipt.status === 'unknown') return 'O envio ainda não foi confirmado. Confira no WhatsApp Business antes de enviar novamente.';
  if (attempt.receipt.status === 'failed') return 'A mensagem não foi enviada. Você pode revisar o texto e tentar novamente.';
  return messageStatusLabels[attempt.receipt.status];
}

export const isConnected = (status: ConnectionStatus | null) => Boolean(status?.enabled && status.connection?.status === 'connected');

/** Why the inbox is not receiving, or nothing while it is (or while the connection is still unknown). */
export function connectionNotice(status: ConnectionStatus | null) {
  if (!status || isConnected(status)) return '';
  if (!status.enabled) return 'O WhatsApp está desativado para este escritório.';
  switch (status.connection?.status) {
    case 'reconnect_required': return 'Reconecte a conta em Integrações para voltar a receber e enviar mensagens. O histórico disponível continua aqui.';
    case 'pending': return 'Conclua a conexão no WhatsApp Business. As conversas aparecerão após a sincronização.';
    case 'disconnecting': return 'A conta está sendo desconectada.';
    default: return 'Conecte o WhatsApp Business em Integrações para receber as conversas do escritório.';
  }
}

/** Why the person cannot write in this conversation now, or nothing when they can. */
export function composeBlock({ connected, loaded, windowOpen, canSend }: { connected: boolean; loaded: boolean; windowOpen: boolean; canSend: boolean }) {
  if (!connected) return 'Reconecte a conta em Integrações para enviar mensagens.';
  if (!loaded) return 'Aguarde o carregamento da conversa.';
  if (!windowOpen) return 'O prazo de 24 horas terminou. Aguarde uma nova mensagem do cliente para responder pelo Lume.';
  if (!canSend) return 'O envio não está disponível para esta conversa.';
  return '';
}

export function mergeThreads(current: Thread[], incoming: Thread[]) {
  const entries = new Map(current.map(thread => [thread.id, thread]));
  for (const thread of incoming) entries.set(thread.id, thread);
  return Array.from(entries.values()).sort((left, right) => right.lastMessageAt.localeCompare(left.lastMessageAt));
}

/** The messages without repeats, the oldest first. */
export function mergeMessages(current: InboxMessage[], incoming: InboxMessage[]) {
  const entries = new Map(current.map(message => [message.id, message]));
  for (const message of incoming) entries.set(message.id, message);
  return Array.from(entries.values()).sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id));
}
