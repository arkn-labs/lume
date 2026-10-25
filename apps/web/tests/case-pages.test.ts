import { testDb as db } from './test-setup';
import {fixtureSession} from './session-fixture';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { ensureOfficeForUser } from '../src/lib/offices';
import { invite, respond, changeAccess } from '../src/lib/collaboration/service';
import { runCapability } from '../src/lib/agent-tools';
import { approveProposal, getApprovalProposal } from '../src/lib/application/approvals-service';
import { createPage, getPage, listPages, proposePageWrite, publishPage } from '../src/lib/case-pages/service';
import { createArtifact } from '../src/lib/application/artifacts-service';
import { deleteCase } from '../src/lib/application/vault-service';
import { deleteVaultFolder } from '../src/lib/vault';
import { restoreApprovalDecisions } from '../src/lib/chat-approval-store';
import type { WorkspaceContext } from '../src/lib/application/context';

async function fixture() {
  async function person(name: string) {
    const id = randomUUID(), email = `${id}@pages.test`;
    await db.prepare('INSERT INTO "user"(id,name,email) VALUES(?,?,?)').run(id, name, email);
    const { officeId } = await ensureOfficeForUser(db, { id, officeName: name });
    return { id, email, context: { userId: id, officeId,sessionId:await fixtureSession(id) } satisfies WorkspaceContext };
  }
  const owner = await person('Ana'), guest = await person('Bia'), outsider = await person('Clara');
  const caseId = randomUUID();
  await db.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, owner.context.officeId, 'Caso das páginas', owner.id);
  await respond(guest.context, (await invite(owner.context, { email: guest.email })).id, true);
  await changeAccess(owner.context, { action: 'participant', caseId, userId: guest.id, add: true });
  const revoke = () => changeAccess(owner.context, { action: 'participant', caseId, userId: guest.id, add: false });
  const page = async (actor = owner.context, folderId: string | null = null) => (await createPage(actor, { caseId, folderId, title: 'Página original', content: 'Texto original' })).page;
  const folder = async (visibility: 'public' | 'private' | 'restricted', parentId?: string, actor = owner.context) =>
    ((await runCapability(actor, 'k5_vault_create_folder', { caseId, parentId, name: 'Pasta', visibility, memberIds: visibility === 'restricted' ? [guest.id] : [] })) as { folder: { id: string } }).folder.id;
  return { owner, guest, outsider, caseId, revoke, page, folder };
}

test('a failed version insert rolls back the page and approval, then a retry commits one recoverable result', async () => {
  const f = await fixture();
  const { artifact } = await createArtifact(f.owner.context, { title: 'Force rollback', content: 'Exact payload' });
  const input = { caseId: f.caseId, folderId: null, artifactId: artifact.id, artifactVersion: 1 };
  const proposal = await proposePageWrite(f.owner.context, 'k5_case_pages_publish', input);
  await approveProposal(f.owner.context, proposal.approvalId);
  await db.exec("ALTER TABLE case_page_version ADD CONSTRAINT pages_test_fail CHECK(title <> 'Force rollback') NOT VALID");
  try {
    await assert.rejects(publishPage(f.owner.context, { ...input, approvalId: proposal.approvalId }));
    assert.equal((await getApprovalProposal(f.owner.context, proposal.approvalId)).status, 'approved');
    assert.deepEqual((await listPages(f.owner.context, { caseId: f.caseId })).pages, []);
  } finally { await db.exec('ALTER TABLE case_page_version DROP CONSTRAINT pages_test_fail'); }
  const { page } = await publishPage(f.owner.context, { ...input, approvalId: proposal.approvalId });
  assert.equal((await publishPage(f.owner.context, { ...input, approvalId: proposal.approvalId })).page.id, page.id);
  const restored = await restoreApprovalDecisions(db, f.owner.context, [{ id: 'answer', role: 'assistant', parts: [{ type: 'data-approval', data: { approvalId: proposal.approvalId, capability: 'k5_case_pages_publish', summary: 'Copy', state: 'pending' } }] }]);
  assert.match(JSON.stringify(restored), /confirmed/);
  assert.match(JSON.stringify(restored), new RegExp(page.id));
});

test('folder removal preserves public pages and refuses to broaden protected pages or silently transfer a case', async () => {
  const f = await fixture();
  const folder = await f.folder('public'); const page = await f.page(f.owner.context, folder);
  await deleteVaultFolder(f.owner.context.officeId, folder, f.owner.id);
  assert.equal((await getPage(f.guest.context, { caseId: f.caseId, pageId: page.id })).page.folderId, null);
  const protectedFolder = await f.folder('private'); await f.page(f.owner.context, protectedFolder);
  await assert.rejects(deleteVaultFolder(f.owner.context.officeId, protectedFolder, f.owner.id), { status: 409 });
  await assert.rejects(deleteCase(f.owner.context, { caseId: f.caseId, targetCaseId: randomUUID() }), { code: 'CONFLICT' });
  const otherCase = await fixture();
  await assert.rejects(createPage(f.owner.context, { caseId: f.caseId, folderId: await otherCase.folder('public'), title: 'Wrong folder', content: '' }), { code: 'NOT_FOUND' });
});
