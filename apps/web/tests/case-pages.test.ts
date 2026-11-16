import { testDb as db } from './test-setup';
import {fixtureSession} from './session-fixture';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { ensureOfficeForUser } from '../src/lib/offices';
import { invite, respond, changeAccess } from '../src/lib/collaboration/service';
import { runCapability } from '../src/lib/agent-tools';
import { approveProposal, getApprovalProposal } from '../src/lib/application/approvals-service';
import { createPage, exportPage, getPage, listPages, proposePageWrite, publishPage, setPageExportOptions } from '../src/lib/case-pages/service';
import { createPrivateDocument } from '../src/lib/documents/service';
import { personPolicy, uncertainPolicy } from '../src/lib/content-policy';
import type { SourceDependency } from '../src/lib/case-pages/contracts';
import { caseArtifacts } from '../src/lib/case-artifacts';
import { getArtifact } from '../src/lib/application/artifacts-service';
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

test('manual release of an uncertain artifact by a person, never by the agent', async () => {
  const f = await fixture();
  const uncertain = async (guards: SourceDependency[], title: string) => {
    const source = personPolicy('Fonte', 'Texto da fonte');
    source.guards = guards;
    return createPrivateDocument(f.owner.context, { title, content: `Conteúdo de ${title}`, sources: [uncertainPolicy(f.owner.id, [source])] });
  };
  const release = async (artifactId: string) => {
    const input = { caseId: f.caseId, folderId: null, artifactId, artifactVersion: 1 };
    const proposal = await proposePageWrite(f.owner.context, 'k5_case_pages_publish', input);
    assert.equal((proposal as { releaseUncertain?: boolean }).releaseUncertain, true);
    await approveProposal(f.owner.context, proposal.approvalId);
    return (await publishPage(f.owner.context, { ...input, approvalId: proposal.approvalId })).page;
  };

  // Unreleased: the participant cannot read the artifact nor see it in the case.
  const artifact = await uncertain([{ kind: 'case', id: f.caseId }], 'Minuta gerada');
  await assert.rejects(getArtifact(f.guest.context, { artifactId: artifact.id }), { code: 'NOT_FOUND' });
  assert.ok(!(await caseArtifacts({ userId: f.guest.id, officeId: f.guest.context.officeId }, f.caseId)).some(item => item.id === artifact.id));

  // Person release: the participant reads the page and sees it among the case artifacts.
  const page = await release(artifact.id);
  assert.equal((await getPage(f.guest.context, { caseId: f.caseId, pageId: page.id })).page.content, 'Conteúdo de Minuta gerada');
  const guestItems = await caseArtifacts({ userId: f.guest.id, officeId: f.guest.context.officeId }, f.caseId);
  assert.ok(guestItems.some(item => item.id === page.id && item.place === 'case-page' && item.href === `/app/vault/cases/${f.caseId}/pages/${page.id}`));
  const ownerItems = await caseArtifacts({ userId: f.owner.id, officeId: f.owner.context.officeId }, f.caseId);
  assert.ok(ownerItems.some(item => item.id === artifact.id && item.place === 'private' && item.released));
  assert.ok(ownerItems.some(item => item.id === page.id && item.place === 'case-page'));

  // Agent-invoked publication of another uncertain artifact is still refused.
  const agentArtifact = await uncertain([{ kind: 'case', id: f.caseId }], 'Outra minuta');
  await assert.rejects(
    proposePageWrite({ ...f.owner.context, invocation: 'agent' }, 'k5_case_pages_publish', { caseId: f.caseId, folderId: null, artifactId: agentArtifact.id, artifactVersion: 1 }),
    /origem não verificável/);

  // A guard anchored to another case refuses the release.
  const otherCaseId = randomUUID();
  await db.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(otherCaseId, f.owner.context.officeId, 'Outro caso', f.owner.id);
  const crossArtifact = await uncertain([{ kind: 'case', id: otherCaseId }], 'Minuta de outro caso');
  await assert.rejects(
    proposePageWrite(f.owner.context, 'k5_case_pages_publish', { caseId: f.caseId, folderId: null, artifactId: crossArtifact.id, artifactVersion: 1 }),
    /outro caso/);

  // A guard on a folder the participant cannot see still hides the released page.
  const privateFolder = await f.folder('private');
  const guarded = await uncertain([{ kind: 'folder', id: privateFolder, caseId: f.caseId }], 'Minuta com pasta privada');
  const guardedPage = await release(guarded.id);
  assert.equal((await getPage(f.owner.context, { caseId: f.caseId, pageId: guardedPage.id })).page.title, 'Minuta com pasta privada');
  await assert.rejects(getPage(f.guest.context, { caseId: f.caseId, pageId: guardedPage.id }), { code: 'NOT_FOUND' });
  assert.ok(!(await caseArtifacts({ userId: f.guest.id, officeId: f.guest.context.officeId }, f.caseId)).some(item => item.id === guardedPage.id));
});

test('case pages start without office header and honor user export header choice', async () => {
  const f = await fixture();
  const created = await f.page();
  assert.equal(created.includeOfficeHeader, false);
  assert.match((await exportPage(f.owner.context, { caseId: f.caseId, pageId: created.id, version: 1, format: 'pdf' })).downloadUrl, /officeHeader=false/);
  assert.match((await exportPage(f.owner.context, { caseId: f.caseId, pageId: created.id, version: 1, format: 'pdf', includeOfficeHeader: true })).downloadUrl, /officeHeader=true/);
  const updated = (await setPageExportOptions(f.owner.context, { caseId: f.caseId, pageId: created.id, includeOfficeHeader: true })).page;
  assert.equal(updated.includeOfficeHeader, true);
  assert.match((await exportPage(f.owner.context, { caseId: f.caseId, pageId: created.id, version: 1, format: 'pdf' })).downloadUrl, /officeHeader=true/);
});
