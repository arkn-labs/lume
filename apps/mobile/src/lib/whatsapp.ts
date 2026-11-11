import {
  connectionStatusDto, historyPageDto, sendReceiptDto, syncReceiptDto, threadPageDto, uploadReceiptDto,
  type UploadedAttachment, type WhatsAppAttachment,
} from '@k5/contracts/whatsapp';
import type { SendIntent } from '@k5/contracts/whatsapp-display';
import { ApiRequestError } from './api';
import type { PickedFile } from './attachments';
import { cacheFile, downloadWithSession, openWithAnotherApp, postFile } from './case-files';
import { CheckedRequestError, checkedRequest } from './checked-request';
import { SERVER_URL } from './config';

export { CheckedRequestError as WhatsAppRequestError, requestError as whatsappError } from './checked-request';

/** The web's pages: 30 conversations and 30 messages at a time. */
const PAGE = '30';
/** The server's cap on any file; images stop at 5 MB and audio or video at 16 MB, which the server says by format. */
const MEDIA_MAX_BYTES = 25_000_000;
const MEDIA_SIZE_ERROR = 'O arquivo deve ter até 25 MB. Imagens têm limite de 5 MB e áudio ou vídeo, 16 MB.';

const request = checkedRequest('/api/whatsapp/');

function page(cursor?: string | null) {
  const params = new URLSearchParams({ limit: PAGE });
  if (cursor) params.set('cursor', cursor);
  return params;
}

/** Whether the office has WhatsApp, and where its number's connection stands. */
export const getStatus = (signal?: AbortSignal) => request('status', connectionStatusDto, { signal });

/** The office's conversations, the most recent first; `cursor` reads the next page. */
export const listThreads = (cursor?: string | null, signal?: AbortSignal) => request(`threads?${page(cursor)}`, threadPageDto, { signal });

/** The newest messages of a conversation, oldest first; `cursor` reads the ones before. Reading marks it read. */
export const listMessages = (threadId: string, cursor?: string | null, signal?: AbortSignal) =>
  request(`threads/${encodeURIComponent(threadId)}/messages?${page(cursor)}`, historyPageDto, { signal });

/** Sends a text, a file or both; the intent's key makes a repeated send of the same attempt land once. */
export const sendMessage = (intent: SendIntent) => request('send', sendReceiptDto, { method: 'POST', body: JSON.stringify(intent) });

/** Asks the server to read the conversations from WhatsApp again after a failed update. */
export const requestSync = () => request('sync', syncReceiptDto, { method: 'POST' });

/** Uploads a file to send in the conversation; it goes out with the next message. */
export async function uploadAttachment(threadId: string, file: PickedFile): Promise<UploadedAttachment> {
  if (file.size && file.size > MEDIA_MAX_BYTES) throw new ApiRequestError(413, MEDIA_SIZE_ERROR);
  const parsed = uploadReceiptDto.safeParse(await postFile('/api/whatsapp/attachments', file, { threadId }));
  if (!parsed.success) throw new CheckedRequestError('Não foi possível anexar o arquivo. Confira o formato e o tamanho.', false);
  return parsed.data;
}

type ReadyAttachment = WhatsAppAttachment & { id: string; contentUrl: string };
export const isReady = (file: WhatsAppAttachment): file is ReadyAttachment => file.state === 'ready' && Boolean(file.id && file.contentUrl);
export const attachmentName = (file: Pick<WhatsAppAttachment, 'filename'>) => file.filename || 'Anexo';

/** Downloads a file of the conversation with the session and hands it to the phone to open. */
export async function openAttachment(file: ReadyAttachment) {
  const local = await downloadWithSession(`${SERVER_URL}${file.contentUrl}`, cacheFile(`whatsapp-${file.id}`, attachmentName(file)));
  await openWithAnotherApp(local, file.mimeType ?? 'application/octet-stream');
}
