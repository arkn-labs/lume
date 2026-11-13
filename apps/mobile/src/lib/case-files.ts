import { requireOptionalNativeModule } from 'expo';
import { Directory, File, Paths } from 'expo-file-system';
import { MAX_UPLOAD_BYTES, UPLOAD_SIZE_ERROR } from '@k5/contracts/vault-upload-contract';
import type { VaultFile, VaultFileText } from '@k5/contracts/vault-case';
import { ApiRequestError, apiJson, sessionEnded, sessionHeaders } from './api';
import type { PickedFile } from './attachments';
import { SERVER_URL } from './config';

/** What the app shows on its own screen; the rest opens in another app of the phone. */
export type FileView = 'image' | 'text' | 'other';

const TEXT_TYPES = ['text/', 'application/json', 'application/xml'];

export function viewOf(file: Pick<VaultFile, 'mimeType'>): FileView {
  if (file.mimeType.startsWith('image/')) return 'image';
  return TEXT_TYPES.some(type => file.mimeType.startsWith(type)) ? 'text' : 'other';
}

/** Where a download lands: a cache folder of its own keeps versions apart, and the copy keeps the person's name for the app it opens in. */
export function cacheFile(folder: string, name: string) {
  const directory = new Directory(Paths.cache, folder);
  directory.create({ idempotent: true, intermediates: true });
  return new File(directory, name.replace(/[\\/:*?"<>|]/g, '_'));
}

/** Downloads a file of the server with the session into `target`, and returns the local copy. */
export async function downloadWithSession(url: string, target: File) {
  try {
    return await File.downloadFileAsync(url, target, { headers: await sessionHeaders(), idempotent: true });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : '';
    if (/401/.test(message)) await sessionEnded();
    if (/404/.test(message)) throw new ApiRequestError(404, 'Este arquivo não existe mais ou você perdeu o acesso.');
    throw new ApiRequestError(0, 'Não foi possível baixar o arquivo. Confira a internet e tente novamente.');
  }
}

/** Downloads the original with the session, as the web's download link does, and returns the local copy. */
export function downloadCaseFile(file: Pick<VaultFile, 'id' | 'name'>) {
  return downloadWithSession(`${SERVER_URL}/api/vault/documents/${encodeURIComponent(file.id)}/download`, cacheFile(`cofre-${file.id}`, file.name));
}

/** The text the Lume extracted from the file, passage by passage, as the web's "Texto extraído". */
export function fileText(fileId: string) {
  return apiJson<VaultFileText>(`/api/vault/documents/${encodeURIComponent(fileId)}/text`);
}

/** Hands the downloaded copy to the phone: its viewer, another app or the share sheet. */
export async function openWithAnotherApp(local: File, mimeType: string) {
  // A build made before expo-sharing has no native module, and importing it would throw: ask first, then load it.
  if (!requireOptionalNativeModule('ExpoSharing')) throw new ApiRequestError(0, 'Esta versão do app ainda não abre arquivos em outro app. Atualize o app.');
  const Sharing = await import('expo-sharing');
  if (!await Sharing.isAvailableAsync()) throw new ApiRequestError(0, 'Este aparelho não abre arquivos em outro app.');
  await Sharing.shareAsync(local.uri, { mimeType, dialogTitle: 'Abrir com' });
}

/**
 * Posts a file picked on the phone as a form, with `fields` beside it, as the web's uploads do, and returns the
 * server's answer. Expo's fetch takes a part with bytes(); the picked copy can have a cache name, so the part keeps
 * the person's name.
 */
export async function postFile<T = unknown>(path: string, file: PickedFile, fields: Record<string, string>): Promise<T> {
  const form = new FormData();
  form.append('file', { name: file.name, type: file.mimeType, bytes: () => new File(file.uri).bytes() } as unknown as Blob);
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  let response: Response;
  try {
    response = await fetch(`${SERVER_URL}${path}`, { method: 'POST', body: form, credentials: 'omit', headers: await sessionHeaders() });
  } catch {
    throw new ApiRequestError(0, 'Não foi possível enviar o arquivo. Confira a internet e tente novamente.');
  }
  const body = await response.json().catch(() => null) as ({ error?: string } & T) | null;
  if (response.status === 401) await sessionEnded();
  if (!response.ok) throw new ApiRequestError(response.status, body?.error ?? `Não foi possível enviar ${file.name}.`);
  return body as T;
}

/** Sends a file picked on the phone to the case, as the web's upload does. */
export async function uploadCaseFile(caseId: string, file: PickedFile) {
  if (file.size && file.size > MAX_UPLOAD_BYTES) throw new ApiRequestError(413, `${file.name}: ${UPLOAD_SIZE_ERROR}`);
  await postFile('/api/vault/documents', file, { scope: 'case', caseId });
}
