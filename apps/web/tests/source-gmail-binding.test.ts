import { testDb as db } from './test-setup';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { googleFixture, installFakeGoogle, respond, setRule } from './google-fixture';
import { sendMail, saveDraft, getDraft } from '../src/lib/google/gmail/service';
import { runCapability } from '../src/lib/agent-tools';
import { createUploadRef } from '../src/lib/application/uploads-service';
import { operationArgs, type OperationRecord } from '../src/lib/google/operations';


test('saved Gmail draft reuses the bound V1 original after V2 and rejects changed bytes or revoked sender access', async () => {
  const f = await googleFixture(), caseId = randomUUID();
  await db.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId,f.officeId,'Draft binding',f.userId);
  for (const action of ['gmail.draft','gmail.send','gmail.send_attachments'] as const) await setRule(f.officeId,action,{mode:'automatic'});
  const v1 = 'BOUND_ORIGINAL_V1', v2 = 'BOUND_ORIGINAL_V2';
  const upload = await createUploadRef(f.context,new File([v1],'original.txt',{type:'text/plain'}));
  const { document } = await runCapability(f.context,'k5_vault_ingest_upload',{uploadRef:upload.id,scope:'case',caseId}) as {document:{id:string}};
  const fake = installFakeGoogle();
  let remoteBytes = v1;
  const remoteDraft = () => ({id:'managed-draft',message:{id:'managed-message',internalDate:'1790160000000',payload:{
    headers:[{name:'To',value:'outside@example.test'},{name:'Subject',value:'Own original'}],
    parts:[{mimeType:'text/plain',body:{data:Buffer.from('Human text').toString('base64url')}},
      {partId:'2',filename:'original.txt',mimeType:'text/plain',body:{size:remoteBytes.length,data:Buffer.from(remoteBytes).toString('base64url')}}],
  }}});
  fake.on('GET',/\/users\/me\/drafts\/managed-draft$/,()=>respond(200,remoteDraft()));
  fake.on('POST',/\/users\/me\/drafts$/,request=>{
    const mime=Buffer.from((request.json() as {message:{raw:string}}).message.raw,'base64url').toString();
    assert.match(mime,new RegExp(Buffer.from(v1).toString('base64')));return respond(200,remoteDraft());
  });
  const sent:string[]=[];
  fake.on('POST',/\/users\/me\/drafts\/send$/,request=>{
    sent.push(Buffer.from((request.json() as {message:{raw:string}}).message.raw,'base64url').toString());
    return respond(200,{id:'sent-bound',threadId:'bound-thread'});
  });
  const saved = await saveDraft(f.context,{to:['outside@example.test'],cc:[],bcc:[],subject:'Own original',body:'Human text',replyToMessageId:null,
    attachments:[{kind:'vault',documentId:document.id}],idempotencyKey:randomUUID()});
  assert.equal(saved.operation.status,'succeeded');
  const nextUpload=await createUploadRef(f.context,new File([v2],'original.txt',{type:'text/plain'}));
  assert.equal((await runCapability(f.context,'k5_vault_add_document_version',{documentId:document.id,uploadRef:nextUpload.id,idempotencyKey:randomUUID()}) as {version:number}).version,2);
  const reuse=()=>({draftId:'managed-draft',to:[],cc:[],bcc:[],subject:'',body:'',replyToMessageId:null,attachments:[],idempotencyKey:randomUUID()});
  remoteBytes=v2;
  await assert.rejects(sendMail(f.context,reuse()),{code:'CONFLICT'});assert.equal(sent.length,0);
  remoteBytes=v1;
  assert.equal((await getDraft(f.context,{draftId:'managed-draft'})).draft.attachments.length,1);
  assert.equal((await sendMail(f.context,reuse())).operation.status,'succeeded');
  assert.equal(sent.length,1);assert.match(sent[0],new RegExp(Buffer.from(v1).toString('base64')));assert.doesNotMatch(sent[0],new RegExp(Buffer.from(v2).toString('base64')));
  const operation=await db.prepare("SELECT * FROM google_operation WHERE user_id=? AND capability_name='k5_gmail_send' AND status='succeeded'").get<OperationRecord>(f.userId);
  const bound=operationArgs(operation!).__bound as {fileBindings:Array<{managed:{version:number;documentId:string}}>};
  assert.equal(bound.fileBindings[0].managed.version,1);assert.equal(bound.fileBindings[0].managed.documentId,document.id);
  await db.prepare('UPDATE vault_case SET deleted_at=CURRENT_TIMESTAMP WHERE id=?').run(caseId);
  await assert.rejects(getDraft(f.context,{draftId:'managed-draft'}),{code:'NOT_FOUND'});
  await assert.rejects(sendMail(f.context,reuse()),{code:'NOT_FOUND'});assert.equal(sent.length,1);
});
