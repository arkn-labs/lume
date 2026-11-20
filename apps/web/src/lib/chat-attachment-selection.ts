import { MAX_CHAT_ATTACHMENTS, MAX_CHAT_FILE_BYTES, MAX_CHAT_IMAGE_BYTES } from '@k5/contracts/chat-attachment-contract';

/**
 * Which of the picked files may join a message: at most MAX_CHAT_ATTACHMENTS counting the ones
 * already staged or uploading, images up to 10 MB and documents up to 25 MB. Every refusal is
 * named, so the person hears about each file that stayed out.
 */
export function selectAttachableFiles(files: readonly File[], existing: number, uploading = 0): { accepted: File[]; problems: string[] } {
  const room = MAX_CHAT_ATTACHMENTS - existing - uploading;
  const problems: string[] = [];
  if (files.length > room) problems.push(room > 0 ? `Anexe até seis arquivos por mensagem; ${files.length - room} ficaram de fora.` : 'Anexe até seis arquivos por mensagem.');
  const accepted = files.slice(0, Math.max(0, room)).filter((file) => {
    const image = file.type.startsWith('image/');
    if (file.size > (image ? MAX_CHAT_IMAGE_BYTES : MAX_CHAT_FILE_BYTES)) {
      problems.push(`${file.name}: ${image ? 'a imagem excede 10 MB' : 'o arquivo excede 25 MB'}.`);
      return false;
    }
    return true;
  });
  return { accepted, problems };
}
