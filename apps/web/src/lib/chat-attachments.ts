import 'server-only';
import { randomUUID } from 'node:crypto';
import { database, withTransaction } from './database';
import { objectStorage, storageKey } from './storage';
import { validatedFileName } from './application/uploads-service';
import { extractDocumentSections, OcrRequiredError } from './document-extraction';
import { assertUsage, chargeOcrPages, usageSettings, UsageLimitError } from './billing/usage';
import { CapabilityError } from './capabilities/errors';
import { captureOperationalError } from './observability/report';
import { imageMatchesType } from './image-signature';
import { DOCX_MIME, docxImages } from './docx-images';
import { captureBillingOrigin } from './billing/origin';
import { type Owner } from './ai-store';
import { MAX_CHAT_ATTACHMENTS, MAX_CHAT_FILE_BYTES, MAX_CHAT_FILE_TEXT, MAX_CHAT_IMAGE_BYTES, type ChatAttachment } from './chat-attachment-contract';

export type ChatAttachmentRow = {
  id:string; conversation_id:string; office_id:string; user_id:string; message_id:string|null;
  storage_key:string; name:string; media_type:string; byte_size:number; extracted_text:string;
};
export function publicChatAttachment(row: Pick<ChatAttachmentRow, 'id' | 'name' | 'media_type' | 'byte_size'>): ChatAttachment {
  return {id:row.id,name:row.name,mediaType:row.media_type,byteSize:row.byte_size,url:`/api/chat/attachments/${row.id}`};
}
export async function ownedChatAttachment(owner: Owner, id: string) {
  return database.prepare('SELECT * FROM ai_chat_attachment WHERE id=? AND office_id=? AND user_id=?').get<ChatAttachmentRow>(id,owner.officeId,owner.userId);
}
export async function createChatAttachment(owner: Owner, conversationId: string, file: File) {
  if (!await database.prepare('SELECT 1 FROM ai_conversation WHERE id=? AND office_id=? AND user_id=?').get(conversationId, owner.officeId, owner.userId))
    throw new CapabilityError('NOT_FOUND','Conversa não encontrada.');
  const billingOrigin = await captureBillingOrigin(owner, conversationId);
  const {file:name,extension,mimeType}=validatedFileName(file.name);
  const limit=mimeType.startsWith('image/')?MAX_CHAT_IMAGE_BYTES:MAX_CHAT_FILE_BYTES;
  const tooLarge=mimeType.startsWith('image/')?'A imagem excede 10 MB.':'O arquivo excede 25 MB.';
  if (!file.size) throw new CapabilityError('INVALID','O arquivo está vazio.');
  if (file.size>limit) throw new CapabilityError('INVALID',tooLarge);
  const bytes=Buffer.from(await file.arrayBuffer());
  if (bytes.length>limit) throw new CapabilityError('INVALID',tooLarge);
  if (mimeType.startsWith('image/') && !imageMatchesType(bytes,mimeType)) throw new CapabilityError('INVALID','A imagem não corresponde ao formato informado.');
  const id=randomUUID();
  let extracted='';
  let ocrPages=0;
  if (!mimeType.startsWith('image/')) {
    // Scanned pages are charged like in the Cofre, but only once the attachment exists: one that fails costs nothing.
    const {ocrPageMicro}=await usageSettings();
    const onOcrPage=async()=>{await assertUsage(owner.officeId,owner.userId,ocrPages*ocrPageMicro);ocrPages++;};
    try { extracted=(await extractDocumentSections(bytes,mimeType,name,null,{onOcrPage})).map(part=>`${part.reference}: ${part.content}`).join('\n\n'); }
    catch(error) {
      if (error instanceof UsageLimitError) throw error;
      if (error instanceof OcrRequiredError) throw new CapabilityError('INVALID',`${error.message} Para uma página, envie uma foto ou imagem.`);
      captureOperationalError(error,'chat.attachment.extract');
      throw new CapabilityError('INVALID','Não foi possível ler este arquivo. Para uma página escaneada, envie uma foto ou imagem.');
    }
    // A Word file of pasted screenshots has no text, but the model reads its pictures (chat-prompt.ts).
    const pictures=mimeType===DOCX_MIME?docxImages(bytes).images.length:0;
    if (!extracted.trim() && !pictures) throw new CapabilityError('INVALID','O arquivo não contém texto legível. Envie uma foto ou outro arquivo.');
    if (extracted.length>MAX_CHAT_FILE_TEXT) throw new CapabilityError('INVALID','Este arquivo é longo demais para um anexo de chat. Adicione-o ao Cofre e selecione-o em Artefatos.');
  }
  const key=storageKey(owner.officeId,id,extension);
  const storage=await objectStorage();
  await storage.put(key,bytes);
  try {
    const row=await withTransaction(async tx=>{
      const row=await tx.prepare(`INSERT INTO ai_chat_attachment(id,conversation_id,office_id,user_id,storage_key,name,media_type,byte_size,extracted_text)
        VALUES(?,?,?,?,?,?,?,?,?) RETURNING id,name,media_type,byte_size`).get<Pick<ChatAttachmentRow,'id'|'name'|'media_type'|'byte_size'>>(id,conversationId,owner.officeId,owner.userId,key,name,mimeType,bytes.length,extracted);
      await chargeOcrPages(tx,{...owner,billingOrigin},id,ocrPages);
      return row!;
    });
    return publicChatAttachment(row);
  } catch(error) {await storage.delete(key).catch(()=>undefined);throw error;}
}

/** References are scoped to both the conversation and its owner; the browser supplies no paths or text. */
export async function resolveChatAttachments(owner: Owner, conversationId:string, messageId:string, ids:string[]) {
  if (ids.length>MAX_CHAT_ATTACHMENTS || new Set(ids).size!==ids.length) throw new CapabilityError('INVALID','Anexe até seis arquivos diferentes por mensagem.');
  if (!ids.length) return [];
  const found = await database.prepare('SELECT * FROM ai_chat_attachment WHERE id = ANY(?::text[]) AND office_id=? AND user_id=?')
    .all<ChatAttachmentRow>(ids, owner.officeId, owner.userId);
  const byId = new Map(found.map(row => [row.id, row]));
  const rows:ChatAttachmentRow[]=[];
  for (const id of ids) {
    const row = byId.get(id);
    if (!row || row.conversation_id!==conversationId || (row.message_id && row.message_id!==messageId)) throw new CapabilityError('NOT_FOUND','Anexo indisponível nesta mensagem.');
    rows.push(row);
  }
  return rows;
}
export async function claimChatAttachments(owner: Owner, conversationId:string, messageId:string, rows:ChatAttachmentRow[]) {
  if (!rows.length) return;
  const ids = [...new Set(rows.map(row => row.id))];
  const result = await database.prepare(`UPDATE ai_chat_attachment SET message_id=? WHERE id = ANY(?::text[]) AND conversation_id=? AND office_id=? AND user_id=? AND (message_id IS NULL OR message_id=?)`)
    .run(messageId, ids, conversationId, owner.officeId, owner.userId, messageId);
  if (result.changes !== ids.length) throw new CapabilityError('CONFLICT','O anexo mudou durante o envio. Tente novamente.');
}
export async function removeChatAttachment(owner:Owner,id:string) {
  const row=await database.prepare('DELETE FROM ai_chat_attachment WHERE id=? AND office_id=? AND user_id=? AND message_id IS NULL RETURNING storage_key').get<{ storage_key: string }>(id,owner.officeId,owner.userId);
  if (!row) throw new CapabilityError('NOT_FOUND','Anexo indisponível para remoção.');
  await (await objectStorage()).delete(row.storage_key).catch(error=>captureOperationalError(error,'chat.attachment.delete'));
}
