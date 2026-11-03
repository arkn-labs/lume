import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {testDatabase as db} from './test-setup';
import { createConversation } from '../src/lib/ai-store';
import { createChatAttachment } from '../src/lib/chat-attachments';
import {attachmentPart} from '@k5/contracts/chat-attachment-contract';
import {chatPromptMessages} from '../src/lib/chat-prompt';
import type {UIMessage} from 'ai';
import {PDFDocument} from 'pdf-lib';
import {postUsage,usageSettings,usageStatus,UsageLimitError} from '../src/lib/billing/usage';
import {withTransaction} from '../src/lib/database';

test('chat files: a scan stops at the page the usage limit no longer covers, and the refused attachment costs nothing',async()=>{
  const officeId=randomUUID(),userId=randomUUID();
  await db.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId,'Teste de saldo do OCR');
  await db.prepare('INSERT INTO user(id,email,name) VALUES(?,?,?)').run(userId,`${userId}@example.test`,'Teste');
  const owner={officeId,userId};
  const chat=await createConversation(db,owner);
  const {ocrPageMicro}=await usageSettings();
  // Leave exactly one page of the limit.
  const {limitMicro}=await usageStatus(officeId);
  await withTransaction(tx=>postUsage(tx,{officeId,kind:'usage',amount:-(limitMicro-ocrPageMicro),reference:`leave-one-page:${officeId}`}));
  const scan=await PDFDocument.create();scan.addPage();scan.addPage();
  await assert.rejects(createChatAttachment(owner,chat.id,new File([Buffer.from(await scan.save())],'duas.pdf',{type:'application/pdf'})),UsageLimitError);
  assert.equal((await usageStatus(officeId)).usedMicro,limitMicro-ocrPageMicro);
});
async function wordFile(name:string,children:Array<import('docx').Paragraph>) {
  const {Document,Packer}=await import('docx');
  return new File([new Uint8Array(await Packer.toBuffer(new Document({sections:[{children}]})))],name,{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
}

test('chat files: long documents fit, and an overfull history drops its oldest file instead of failing',async()=>{
  const {Paragraph}=await import('docx');
  const officeId=randomUUID(),userId=randomUUID();
  await db.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId,'Teste de documentos longos');
  await db.prepare('INSERT INTO user(id,email,name) VALUES(?,?,?)').run(userId,`${userId}@example.test`,'Teste');
  const owner={officeId,userId};
  const chat=await createConversation(db,owner);
  // About 130 thousand characters: a real manual, past the old 120 thousand ceiling.
  const long=(label:string)=>wordFile(`${label}.docx`,Array.from({length:1300},(_,i)=>new Paragraph(`${label} parágrafo ${i} `+'texto do procedimento '.repeat(4))));
  const first=await createChatAttachment(owner,chat.id,await long('primeiro'));
  const second=await createChatAttachment(owner,chat.id,await long('segundo'));
  const third=await createChatAttachment(owner,chat.id,await long('terceiro'));
  const history:UIMessage[]=[first,second,third].map((file,i)=>({id:`message-${i}`,role:'user',parts:[{type:'text',text:`Anexo ${i}`},attachmentPart(file)]}));
  const prompt=JSON.stringify(await chatPromptMessages(owner,chat.id,history,false));
  assert.match(prompt,/terceiro parágrafo 1299/,'the newest file is read in full');
  assert.match(prompt,/segundo parágrafo 1299/);
  assert.doesNotMatch(prompt,/primeiro parágrafo 1299/,'the oldest file gives way');
  assert.match(prompt,/primeiro\.docx.*fora desta resposta/);
  await assert.rejects(createChatAttachment(owner,chat.id,new File(['a'.repeat(300_001)],'enorme.txt',{type:'text/plain'})),/longo demais/);
});
