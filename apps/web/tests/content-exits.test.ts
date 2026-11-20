import { testDb as db } from './test-setup';
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { googleFixture, installFakeGoogle, respond, setRule } from './google-fixture';
import { setGoogleTransport } from '../src/lib/google/transport';
import { sendMail } from '../src/lib/google/gmail/service';
import { decideAgentApproval } from '../src/lib/application/agent-approvals';
import { approvalIdFromMessage } from '../src/lib/application/approvals-service';
import type { CapabilityError } from '../src/lib/capabilities/errors';
import { recordingWriter, personRequestContext } from './shared-writing-fixture';
import { createPrivateDocument } from '../src/lib/documents/service';
import { saveArtifactToVault } from '../src/lib/application/vault-service';
import { publishPortalArtifact } from '../src/lib/client-portal/service';
import { createPage } from '../src/lib/case-pages/service';
import { observePage, vaultPolicy } from '../src/lib/content-policy';
import { createUploadRef } from '../src/lib/application/uploads-service';
import { createVaultDocument, processDocument } from '../src/lib/vault';
import { exportDocument } from '../src/lib/document-export';
import { setDocumentTemplate } from '../src/lib/agent-profile';
import { artifactVaultFile } from '../src/lib/artifact-file';

afterEach(() => setGoogleTransport(undefined));
const compose = { to: ['destino@example.test'], cc: [], bcc: [], subject: 'Texto pessoal', body: 'Texto pessoal', replyToMessageId: null, attachments: [] };

test('Gmail dispatch preserves the agent text while private attachments retain their access restrictions', async t => {
  const f = await googleFixture();
  await setRule(f.officeId, 'gmail.send', { mode: 'automatic' });
  const fake = installFakeGoogle();
  const input = { ...compose, subject: 'PRIVATE_PLAN_SUBJECT', body: 'PRIVATE_PLAN_BODY', idempotencyKey: randomUUID() };
  fake.on('POST', /\/users\/me\/messages\/send$/, request => {
    const mime = Buffer.from((request.json() as { raw: string }).raw, 'base64url').toString();
    const [header, body] = mime.split('\r\n\r\n', 2);
    assert.equal(Buffer.from(/^Subject: =\?UTF-8\?B\?([^?]+)\?=$/m.exec(header)?.[1] ?? '', 'base64').toString(), input.subject);
    assert.equal(Buffer.from(body, 'base64').toString(), input.body);
    return respond(200, { id: 'sent', threadId: 'thread' });
  });
  const wire = await recordingWriter(t, f.userId, [{ title: 'Assunto autorizado', content: 'ADMITTED_EXTERNAL_BODY' }]);
  const context = await personRequestContext({ ...f.context, invocation: 'agent' }, 'Escreva uma mensagem curta confirmando o recebimento.');
  const endpoint = /\/messages\/send$/;
  let approvalId: string | null = null;
  await assert.rejects(sendMail(context, input), (error: CapabilityError) => {
    approvalId = approvalIdFromMessage(error.message);
    return error.code === 'APPROVAL_REQUIRED' && approvalId !== null;
  });
  assert.ok(approvalId);
  assert.equal(fake.count('POST', endpoint), 0);
  const sent = await decideAgentApproval(f.context, approvalId, 'confirm');
  assert.equal(sent.state, 'confirmed', sent.result);
  assert.equal((await db.prepare("SELECT status FROM google_operation WHERE office_id=? AND capability_name='k5_gmail_send'")
    .get<{ status: string }>(f.officeId))?.status, 'succeeded');
  assert.equal(wire.length, 0, 'no second writer replaces the agent content');
  const privateDraft = await createPrivateDocument({ ...f.context, invocation: 'agent' }, { title: 'Particular', content: 'PRIVATE_FILE_CONTENT' });
  const copy = await saveArtifactToVault(f.context, { artifactId: privateDraft.id, version: 1, format: 'docx', scope: 'library' });
  await assert.rejects(sendMail(f.context, { ...compose, attachments: [{ kind: 'vault', documentId: copy.document.id }], idempotencyKey: randomUUID() }), { code: 'FORBIDDEN' });
  assert.equal(fake.count('POST', endpoint), 1);
  const clientId = randomUUID();
  await db.prepare("INSERT INTO crm_client(id,office_id,name,stage,created_at,updated_at) VALUES(?,?,'Cliente','active',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)").run(clientId, f.officeId);
  await assert.rejects(publishPortalArtifact(f.context, { clientId, artifactId: privateDraft.id, version: 1, idempotencyKey: randomUUID() }), { code: 'FORBIDDEN' });
  assert.equal(await db.prepare('SELECT 1 FROM client_portal_file WHERE office_id=?').get(f.officeId), undefined);
});

test('the actual default template contributes its pinned version to DOCX copies; PDFcn remains source independent and inaccessible selection never falls back', async () => {
  const f = await googleFixture();
  const caseId = randomUUID();
  await db.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, f.officeId, 'Template protegido', f.userId);
  const source = (await createPage(f.context, { caseId, folderId: null, title: 'Fonte do timbre', content: 'TIMBRE_PROTEGIDO' })).page;
  const observed = await observePage(f.userId, source.id, caseId);
  const templateBytes = await exportDocument('TIMBRE_PROTEGIDO\n\n{{conteudo}}');
  const template = await createVaultDocument(f.context, await createUploadRef(f.context, new File([new Uint8Array(templateBytes)], 'modelo.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })),
    { scope: 'library', policy: observed.policy });
  await processDocument(template.id, f.officeId);
  await setDocumentTemplate(f.context, 'personal', template.id);
  const draft = await createPrivateDocument(f.context, { title: 'Texto pessoal', content: 'TEXTO_PESSOAL' });
  const docx = await saveArtifactToVault(f.context, { artifactId: draft.id, version: 1, format: 'docx', scope: 'library' });
  const policy = await vaultPolicy(docx.document.id);
  assert.ok(policy.observed.some(pin => pin.kind === 'document' && pin.id === template.id && pin.version === '1'));
  assert.ok(policy.guards.some(guard => guard.kind === 'page' && guard.id === source.id));
  const pdf = await artifactVaultFile(f.context, draft, 'pdf');
  assert.deepEqual(pdf.policy.guards, []);
  await db.prepare('UPDATE vault_case SET deleted_at=CURRENT_TIMESTAMP WHERE id=?').run(caseId);
  await assert.rejects(artifactVaultFile(f.context, draft, 'docx'), { code: 'NOT_FOUND' });
  assert.ok((await artifactVaultFile(f.context, draft, 'pdf')).bytes.length > 100);
});
