import { MAX_CHAT_FILE_BYTES, MAX_CHAT_IMAGE_BYTES, type ChatAttachment } from '@k5/contracts/chat-attachment-contract';
import { ApiRequestError, sessionEnded, sessionHeaders } from './api';
import { SERVER_URL } from './config';
import { USAGE_LIMIT_STATUS, appUsageMessage } from './usage-limit';

/** A file chosen on the phone, before it reaches the server. */
export type PickedFile = { uri: string; name: string; mimeType: string; size?: number | null };

const megabytes = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MB`;

/** The size the server would refuse, said before the upload spends the person's data plan. */
export function sizeProblem(file: PickedFile) {
  const limit = file.mimeType.startsWith('image/') ? MAX_CHAT_IMAGE_BYTES : MAX_CHAT_FILE_BYTES;
  return file.size && file.size > limit ? `${file.name} passa de ${megabytes(limit)}. Escolha um arquivo menor.` : null;
}

/** Sends one file to the conversation; the server reads it and keeps it for the next message. */
export async function uploadAttachment(conversationId: string, file: PickedFile): Promise<ChatAttachment> {
  const form = new FormData();
  // React Native's FormData takes a file as its uri, name and type.
  form.append('file', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
  form.append('conversationId', conversationId);
  let response: Response;
  try {
    response = await fetch(`${SERVER_URL}/api/chat/attachments`, { method: 'POST', body: form, credentials: 'omit', headers: await sessionHeaders() });
  } catch {
    throw new ApiRequestError(0, 'Não foi possível enviar o arquivo. Confira a internet e tente novamente.');
  }
  const body = await response.json().catch(() => null) as { attachment?: ChatAttachment; error?: string } | null;
  if (response.status === 401) await sessionEnded();
  if (response.status === USAGE_LIMIT_STATUS) throw new ApiRequestError(response.status, appUsageMessage(body?.error));
  if (!response.ok || !body?.attachment) throw new ApiRequestError(response.status, body?.error ?? 'Não foi possível enviar o arquivo.');
  return body.attachment;
}
