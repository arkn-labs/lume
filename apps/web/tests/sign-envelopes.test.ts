import { testDb } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { database } from '../src/lib/database';
import { MAX_PDF_BYTES } from '../src/lib/pdf-limits';
import { objectStorage } from '../src/lib/storage';
import { requireClientPortalAccess, revokePortal, managePortal } from '../src/lib/client-portal/service';
import { usageByFeature } from '../src/lib/platform-usage';
import { isSignAuditIntact } from '../src/lib/sign/audit';
import {
  createSignEnvelope, deleteSignDraft, editSignEnvelope, getSignEnvelope, getSignEnvelopeAudit, listSignEnvelopes,
  sendSignEnvelope, voidSignEnvelope,
} from '../src/lib/sign/envelopes';
import { downloadSignEnvelope } from '../src/lib/sign/downloads';
import { expireSignEnvelopes } from '../src/lib/sign/finalization';
import { actOnPortalSignEnvelope, downloadPortalSignEnvelope, getPortalSignEnvelope, portalSignDownload } from '../src/lib/sign/portal';
import { listPortalSignEnvelopes } from '../src/lib/sign/portal-read';
import { recordSignerAction } from '../src/lib/sign/signing';
import { sourcePdfPages } from '../src/lib/sign/sources';
import {
  fieldOf, layout, pdfFile, publishedPortalFile, sentEnvelope, sha256, sigArtifact, signAsExternal,
  signWorld, trail, vaultDocument,
} from './support/sign-envelope-fixture';

/*
 * Front B3a of docs/plano-portal-cliente-e-assinatura.md: the office's envelope drafts, sending and
 * voiding, the portal signer, the last signature that queues the finalization, the append-only
 * audit chain and the expiry sweep. The public link and e-mail code realm (B3b) are not covered here.
 */

const notFound = { code: 'SIGN_ENVELOPE_NOT_FOUND' };
const badState = { code: 'SIGN_ENVELOPE_STATE' };
const invalid = { code: 'SIGN_INPUT_INVALID' };
const tooLarge = { code: 'SIGN_INPUT_TOO_LARGE' };

const envelopeCount = async (officeId: string) =>
  (await testDb.prepare('SELECT count(*)::int AS n FROM sign_envelope WHERE office_id=?').get<{ n: number }>(officeId))!.n;
const storedBytes = async (key: string) => (await objectStorage()).get(key);
const recordSignerActionDecline = (key: { officeId: string; envelopeId: string }, signerId: string) =>
  recordSignerAction(async () => ({ ...key, signerId, method: 'email_code' as const }), { action: 'decline', reason: 'Prazo vencido' });
const portalSign = (sourceSha256: string, fieldId: string, value = 'Cliente Maria') =>
  ({ action: 'sign', consent: true, sourceSha256, fields: [{ kind: 'text', fieldId, value }] });

test('drafts copy a Cofre PDF, a saved Sig version and a published portal PDF to new keys with the same SHA-256', async () => {
  const w = await signWorld();
  const office = await w.office();
  const clientId = await w.client(office);

  const vaultPdf = await pdfFile('procuracao.pdf');
  const vaultBytes = Buffer.from(await vaultPdf.arrayBuffer());
  const documentId = await vaultDocument(office, vaultPdf);
  const fromVault = await createSignEnvelope(office, { title: 'Procuração', clientId, source: { kind: 'vault', documentId } });
  const vaultRow = (await testDb.prepare('SELECT stored_name FROM vault_document WHERE id=?').get<{ stored_name: string }>(documentId))!;
  const vaultEnvelope = (await testDb.prepare('SELECT source_pdf_key, source_pdf_sha256, source_pdf_size, source_pdf_pages, status, version FROM sign_envelope WHERE id=?')
    .get<{ source_pdf_key: string; source_pdf_sha256: string; source_pdf_size: number; source_pdf_pages: number; status: string; version: number }>(fromVault.id))!;
  assert.notEqual(vaultEnvelope.source_pdf_key, vaultRow.stored_name, 'the envelope owns its own copy');
  assert.ok(vaultEnvelope.source_pdf_key.startsWith(`${office.officeId.toLowerCase()}/`));
  assert.equal(vaultEnvelope.source_pdf_sha256, sha256(vaultBytes));
  assert.equal(sha256(await storedBytes(vaultEnvelope.source_pdf_key)), sha256(vaultBytes));
  assert.deepEqual([vaultEnvelope.source_pdf_size, vaultEnvelope.source_pdf_pages, vaultEnvelope.status, vaultEnvelope.version],
    [vaultBytes.length, 1, 'draft', 1]);
  assert.equal(fromVault.source.sha256, sha256(vaultBytes));

  const artifactId = await sigArtifact(office);
  const fromSig = await createSignEnvelope(office, { title: 'Minuta', clientId, source: { kind: 'artifact', artifactId, version: 1 } });
  const sigKey = (await testDb.prepare('SELECT source_pdf_key FROM sign_envelope WHERE id=?').get<{ source_pdf_key: string }>(fromSig.id))!.source_pdf_key;
  const sigBytes = await storedBytes(sigKey);
  assert.equal(sigBytes.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.equal(sha256(sigBytes), fromSig.source.sha256);
  assert.equal(fromSig.source.filename, 'Minuta de contrato.pdf');
  await assert.rejects(createSignEnvelope(office, { title: 'Minuta', clientId, source: { kind: 'artifact', artifactId, version: 7 } }),
    { code: 'SIGN_ENVELOPE_VERSION' }, 'a version that was never saved is refused');

  const portalPdf = await pdfFile('acordo.pdf');
  const fileId = await publishedPortalFile(office, clientId, portalPdf);
  const fromPortal = await createSignEnvelope(office, { title: 'Acordo', clientId, source: { kind: 'portal', fileId } });
  const portalRow = (await testDb.prepare('SELECT storage_key, sha256 FROM client_portal_file WHERE id=?').get<{ storage_key: string; sha256: string }>(fileId))!;
  const portalKey = (await testDb.prepare('SELECT source_pdf_key FROM sign_envelope WHERE id=?').get<{ source_pdf_key: string }>(fromPortal.id))!.source_pdf_key;
  assert.notEqual(portalKey, portalRow.storage_key);
  assert.equal(fromPortal.source.sha256, portalRow.sha256);
  assert.equal(sha256(await storedBytes(portalKey)), portalRow.sha256);

  const before = await envelopeCount(office.officeId);
  const textId = await vaultDocument(office, new File(['não é um PDF'], 'nota.txt', { type: 'text/plain' }));
  await assert.rejects(createSignEnvelope(office, { title: 'Nota', clientId, source: { kind: 'vault', documentId: textId } }), invalid);
  // The portal only publishes PDFs, so a recorded non-PDF type stands for a file published before that rule.
  const imageId = await publishedPortalFile(office, clientId, await pdfFile('foto.pdf'));
  await testDb.prepare("UPDATE client_portal_file SET mime_type='image/png', name='foto.png' WHERE id=?").run(imageId);
  await assert.rejects(createSignEnvelope(office, { title: 'Foto', clientId, source: { kind: 'portal', fileId: imageId } }), invalid);

  // The size check runs on the recorded size, before the bytes are read.
  const bigVault = await vaultDocument(office, await pdfFile('grande.pdf'));
  await testDb.prepare('UPDATE vault_document SET byte_size=? WHERE id=?').run(MAX_PDF_BYTES + 1, bigVault);
  await assert.rejects(createSignEnvelope(office, { title: 'Grande', clientId, source: { kind: 'vault', documentId: bigVault } }), tooLarge);
  // Portal files are capped at 20 MB by their own CHECK; the byte check after reading covers any source.
  await assert.rejects(sourcePdfPages(new Uint8Array(MAX_PDF_BYTES + 1)), tooLarge);
  await assert.rejects(sourcePdfPages(Buffer.from('%PDF-1.7 truncado')), invalid);
  assert.equal(await envelopeCount(office.officeId), before, 'a refused source creates no envelope');

  const created = await testDb.prepare(`SELECT count(*)::int AS n FROM office_audit_event WHERE office_id=? AND action='sign.envelope_created'`)
    .get<{ n: number }>(office.officeId);
  assert.equal(created?.n, 3);
  for (const id of [fromVault.id, fromSig.id, fromPortal.id]) {
    const events = await trail({ officeId: office.officeId, envelopeId: id });
    assert.deepEqual(events.map(event => event.event), ['created']);
    assert.ok(isSignAuditIntact({ officeId: office.officeId, envelopeId: id }, events));
  }
});

test('edits need the current version and a draft; sending needs a signature field per signer; voiding needs a reason', async () => {
  const w = await signWorld();
  const office = await w.office();
  const clientId = await w.client(office);
  const { envelope: draft, key } = await sentEnvelope(office, clientId, [{}], { send: false });
  const usage = async () => (await usageByFeature(testDb, { days: 7, officeId: office.officeId })).find(row => row.feature === 'signatures')?.uses ?? 0;

  await assert.rejects(editSignEnvelope(office, draft.id, { version: draft.version + 5, title: 'Outro' }), { code: 'SIGN_ENVELOPE_VERSION' });
  const renamed = await editSignEnvelope(office, draft.id, { version: draft.version, title: 'Contrato revisto' });
  assert.equal(renamed.version, draft.version + 1);
  await assert.rejects(editSignEnvelope(office, draft.id, { version: draft.version, title: 'Atrasado' }), { code: 'SIGN_ENVELOPE_VERSION' },
    'the version the first edit consumed is stale');
  await assert.rejects(editSignEnvelope(office, draft.id, { version: renamed.version }), { name: 'ZodError' }, 'an edit must change something');

  // Two signers, one without a signature field (only a text field), cannot be sent.
  const pair = layout([{ order: 0 }, { order: 1 }]);
  const withoutSignature = { ...pair, fields: [pair.fields[0], { ...pair.fields[1], type: 'text' as const }] };
  let current = await editSignEnvelope(office, draft.id, { version: renamed.version, layout: withoutSignature });
  await assert.rejects(sendSignEnvelope(office, draft.id, { version: current.version }), invalid);
  current = await editSignEnvelope(office, draft.id, { version: current.version, layout: { signers: [], fields: [], copyRecipients: [] } });
  await assert.rejects(sendSignEnvelope(office, draft.id, { version: current.version }), invalid, 'an envelope without signers cannot be sent');
  const wrongPage = layout([{}]);
  await assert.rejects(editSignEnvelope(office, draft.id, { version: current.version, layout: { ...wrongPage, fields: [{ ...wrongPage.fields[0], page: 2 }] } }),
    invalid, 'a field past the last page is refused');
  current = await editSignEnvelope(office, draft.id, { version: current.version, layout: pair });
  assert.equal((await getSignEnvelope(office, draft.id)).signers.length, 2);

  assert.equal(await usage(), 0, 'a draft is not usage');
  const sent = await sendSignEnvelope(office, draft.id, { version: current.version });
  assert.equal(sent.status, 'sent');
  assert.ok(sent.sentAt);
  assert.equal(await usage(), 1, 'the sent envelope counts in platform usage');

  await assert.rejects(editSignEnvelope(office, draft.id, { version: sent.version, title: 'Depois do envio' }), badState);
  await assert.rejects(sendSignEnvelope(office, draft.id, { version: sent.version }), badState);
  await assert.rejects(deleteSignDraft(office, draft.id, { version: sent.version }), badState);

  await assert.rejects(voidSignEnvelope(office, draft.id, { version: sent.version }), { name: 'ZodError' });
  await assert.rejects(voidSignEnvelope(office, draft.id, { version: sent.version, reason: '   ' }), { name: 'ZodError' });
  const voided = await voidSignEnvelope(office, draft.id, { version: sent.version, reason: 'Cliente pediu outra redação.' });
  assert.deepEqual([voided.status, voided.voidReason], ['voided', 'Cliente pediu outra redação.']);
  await assert.rejects(voidSignEnvelope(office, draft.id, { version: voided.version, reason: 'De novo' }), badState);

  const events = await trail(key);
  assert.deepEqual(events.map(event => event.event), ['created', 'sent', 'voided']);
  assert.ok(isSignAuditIntact(key, events));
  const actions = await testDb.prepare(`SELECT action, count(*)::int AS n FROM office_audit_event WHERE office_id=? AND resource_id=?
    GROUP BY action ORDER BY action`).all<{ action: string; n: number }>(office.officeId, draft.id);
  assert.deepEqual(actions, [
    { action: 'sign.envelope_created', n: 1 }, { action: 'sign.envelope_edited', n: 5 },
    { action: 'sign.envelope_sent', n: 1 }, { action: 'sign.envelope_voided', n: 1 },
  ]);

  // A draft can be deleted; its copy is queued for removal and it leaves the list.
  const { envelope: other } = await sentEnvelope(office, clientId, [{}], { send: false });
  const source = (await testDb.prepare('SELECT source_pdf_key FROM sign_envelope WHERE id=?').get<{ source_pdf_key: string }>(other.id))!.source_pdf_key;
  await deleteSignDraft(office, other.id, { version: other.version });
  assert.ok(!(await listSignEnvelopes(office)).items.some(item => item.id === other.id));
  await assert.rejects(getSignEnvelope(office, other.id), notFound);
  assert.ok(await testDb.prepare("SELECT 1 FROM vault_deletion_queue WHERE office_id=? AND target_ref=?").get(office.officeId, source));
});

test('office A cannot reach office B envelopes, sources, clients, cases, portal accesses or downloads', async () => {
  const w = await signWorld();
  const a = await w.office();
  const b = await w.office();
  const aClient = await w.client(a);
  const aDocument = await vaultDocument(a, await pdfFile());
  const aPortal = await w.enroll(a);

  const bPortal = await w.enroll(b);
  const bCase = await w.linkedCase(b, bPortal.clientId);
  const bDocument = await vaultDocument(b, await pdfFile());
  const bArtifact = await sigArtifact(b);
  const bFile = await publishedPortalFile(b, bPortal.clientId, await pdfFile());
  const { envelope: bEnvelope, plan: bPlan, sha256: bSha } = await sentEnvelope(b, bPortal.clientId,
    [{ email: bPortal.email, portalAccessId: bPortal.accessId }], { portalAccessId: bPortal.accessId, caseId: bCase });
  const bDraft = (await sentEnvelope(b, bPortal.clientId, [{}], { send: false })).envelope;
  const bBefore = await testDb.prepare('SELECT status, version FROM sign_envelope WHERE office_id=? ORDER BY id').all(b.officeId);

  for (const id of [bEnvelope.id, bDraft.id]) {
    await assert.rejects(getSignEnvelope(a, id), notFound);
    await assert.rejects(getSignEnvelopeAudit(a, id), notFound);
    await assert.rejects(editSignEnvelope(a, id, { version: 1, title: 'Invasão' }), notFound);
    await assert.rejects(sendSignEnvelope(a, id, { version: 1 }), notFound);
    await assert.rejects(voidSignEnvelope(a, id, { version: 2, reason: 'Invasão' }), notFound);
    await assert.rejects(deleteSignDraft(a, id, { version: 1 }), notFound);
    for (const kind of ['source', 'thumbnail', 'signed', 'certificate'] as const) await assert.rejects(downloadSignEnvelope(a, id, kind), notFound);
  }
  assert.deepEqual((await listSignEnvelopes(a, { clientId: bPortal.clientId })).items, []);
  assert.ok((await listSignEnvelopes(a, { before: bEnvelope.id })).items.every(item => item.clientId !== bPortal.clientId));

  const attempt = (raw: Record<string, unknown>) => createSignEnvelope(a, { title: 'Cruzado', clientId: aClient, source: { kind: 'vault', documentId: aDocument }, ...raw });
  await assert.rejects(attempt({ clientId: bPortal.clientId }), notFound, "B's client");
  await assert.rejects(attempt({ source: { kind: 'vault', documentId: bDocument } }), notFound, "B's Cofre document");
  await assert.rejects(attempt({ source: { kind: 'artifact', artifactId: bArtifact, version: 1 } }), notFound, "B's Sig version");
  await assert.rejects(attempt({ source: { kind: 'portal', fileId: bFile } }), notFound, "B's portal file");
  await assert.rejects(attempt({ clientId: bPortal.clientId, source: { kind: 'portal', fileId: bFile } }), notFound, "B's portal file with B's client");
  await assert.rejects(attempt({ caseId: bCase }), (error: { code?: string }) => error.code === 'NOT_FOUND' || error.code === 'FORBIDDEN', "B's case");
  // A foreign access answers exactly like an access that does not exist.
  const foreign = await attempt({ portalAccessId: bPortal.accessId }).catch(error => error);
  const unknown = await attempt({ portalAccessId: randomUUID() }).catch(error => error);
  assert.deepEqual([foreign.code, foreign.message], [unknown.code, unknown.message]);
  assert.equal(await envelopeCount(a.officeId), 0, 'nothing was created in A');

  // A's client, in its own portal session, cannot reach B's envelope or use B's access.
  await assert.rejects(getPortalSignEnvelope(aPortal.client, aPortal.accessId, bEnvelope.id), notFound);
  await assert.rejects(actOnPortalSignEnvelope(aPortal.client, aPortal.accessId, bEnvelope.id, portalSign(bSha, bPlan.fields[0].id)), notFound);
  await assert.rejects(downloadPortalSignEnvelope(aPortal.client, aPortal.accessId, bEnvelope.id, 'source'), notFound);
  await assert.rejects(getPortalSignEnvelope(aPortal.client, bPortal.accessId, bEnvelope.id), { code: 'NOT_FOUND' });
  await assert.rejects(actOnPortalSignEnvelope(aPortal.client, bPortal.accessId, bEnvelope.id, portalSign(bSha, bPlan.fields[0].id)), { code: 'NOT_FOUND' });
  const aAccess = await requireClientPortalAccess(aPortal.client, aPortal.accessId);
  assert.deepEqual(await listPortalSignEnvelopes({ ...aAccess, office_id: b.officeId }), [], "the list is bound to the access's client and id");

  assert.deepEqual(await testDb.prepare('SELECT status, version FROM sign_envelope WHERE office_id=? ORDER BY id').all(b.officeId), bBefore);
  assert.equal((await getPortalSignEnvelope(bPortal.client, bPortal.accessId, bEnvelope.id)).status, 'sent', "B's client still reads it");
});

test('the portal client signs in its session, in order, once; declines; and never sees the internal certificate', async () => {
  const w = await signWorld();
  const office = await w.office();
  const c = await w.enroll(office);

  const external = { name: 'Testemunha', order: 0 };
  const { envelope, plan, key, sha256: digest } = await sentEnvelope(office, c.clientId,
    [external, { name: 'Cliente Maria', email: c.email, order: 1, portalAccessId: c.accessId }], { portalAccessId: c.accessId });
  const [witness, mine] = plan.signers;
  const myField = fieldOf(plan, mine.id);

  const access = await requireClientPortalAccess(c.client, c.accessId);
  const listed = await listPortalSignEnvelopes(access);
  assert.deepEqual(listed.map(item => [item.id, item.status, item.signerStatus, item.item]), [[envelope.id, 'sent', 'pending', `assinatura:${envelope.id}`]]);
  let view = await getPortalSignEnvelope(c.client, c.accessId, envelope.id);
  assert.equal(view.canSign, false, 'the witness signs first');
  assert.deepEqual(view.fields.map(field => field.id), [myField.id], 'only the client fields are shown');
  await assert.rejects(actOnPortalSignEnvelope(c.client, c.accessId, envelope.id, portalSign(digest, myField.id)), badState);
  await assert.rejects(actOnPortalSignEnvelope(c.client, c.accessId, envelope.id,
    { action: 'submit', fields: [{ kind: 'text', fieldId: fieldOf(plan, witness.id).id, value: 'Outro' }] }), badState, 'out of turn');

  assert.equal((await signAsExternal(key, witness, fieldOf(plan, witness.id), digest)).status, 'in_progress');
  view = await getPortalSignEnvelope(c.client, c.accessId, envelope.id);
  assert.equal(view.canSign, true);
  await assert.rejects(actOnPortalSignEnvelope(c.client, c.accessId, envelope.id,
    { action: 'submit', fields: [{ kind: 'text', fieldId: fieldOf(plan, witness.id).id, value: 'Outro' }] }), invalid, "another signer's field");
  await assert.rejects(actOnPortalSignEnvelope(c.client, c.accessId, envelope.id, portalSign('0'.repeat(64), myField.id)), invalid,
    'the client confirms the file it read');

  const signed = await actOnPortalSignEnvelope(c.client, c.accessId, envelope.id, portalSign(digest, myField.id));
  assert.deepEqual(signed, { id: envelope.id, status: 'finalizing', signerStatus: 'signed' });
  const events = (await trail(key)).length;
  assert.deepEqual(await actOnPortalSignEnvelope(c.client, c.accessId, envelope.id, portalSign(digest, myField.id)), signed, 'signing twice is idempotent');
  assert.equal((await trail(key)).length, events, 'the replay writes no event');
  assert.equal((await testDb.prepare('SELECT count(*)::int AS n FROM sign_finalization_job WHERE office_id=? AND envelope_id=?')
    .get<{ n: number }>(office.officeId, envelope.id))?.n, 1);
  const signer = await testDb.prepare('SELECT status, signed_at FROM sign_signer WHERE office_id=? AND envelope_id=? AND id=?')
    .get<{ status: string; signed_at: string | null }>(office.officeId, envelope.id, mine.id);
  assert.equal(signer?.status, 'signed');
  const audit = await testDb.prepare(`SELECT actor_kind, actor_user_id FROM office_audit_event WHERE office_id=? AND action='sign.envelope_signed' AND resource_id=?`)
    .all<{ actor_kind: string; actor_user_id: string }>(office.officeId, envelope.id);
  assert.deepEqual(audit, [{ actor_kind: 'client', actor_user_id: c.userId }]);
  const signedEvent = (await trail(key)).filter(event => event.event === 'signed').at(-1);
  assert.deepEqual(signedEvent?.metadata.authMethods, ['account']);

  assert.ok(!portalSignDownload.safeParse('certificate').success, 'the internal certificate is not a portal download');
  await assert.rejects(downloadPortalSignEnvelope(c.client, c.accessId, envelope.id, 'certificate' as never), notFound);
  await assert.rejects(downloadPortalSignEnvelope(c.client, c.accessId, envelope.id, 'thumbnail' as never), notFound);
  await assert.rejects(downloadPortalSignEnvelope(c.client, c.accessId, envelope.id, 'signed'), notFound, 'nothing signed before completion');
  const source = await downloadPortalSignEnvelope(c.client, c.accessId, envelope.id, 'source');
  assert.equal(sha256(source.bytes), digest);

  // Declining. Sending a portal envelope is also portal usage.
  const portalUsage = async () => (await usageByFeature(testDb, { days: 7, officeId: office.officeId })).find(row => row.feature === 'portal')?.uses ?? 0;
  const usageBefore = await portalUsage();
  const second = await sentEnvelope(office, c.clientId, [{ name: 'Cliente Maria', email: c.email, portalAccessId: c.accessId }], { portalAccessId: c.accessId });
  assert.equal(await portalUsage(), usageBefore + 1);
  const declined = await actOnPortalSignEnvelope(c.client, c.accessId, second.envelope.id, { action: 'decline', reason: 'Não concordo com a cláusula 3ª — prazo.' });
  assert.deepEqual(declined, { id: second.envelope.id, status: 'declined', signerStatus: 'declined' });
  assert.deepEqual(await actOnPortalSignEnvelope(c.client, c.accessId, second.envelope.id, { action: 'decline', reason: 'De novo' }), declined);
  await assert.rejects(actOnPortalSignEnvelope(c.client, c.accessId, second.envelope.id, portalSign(second.sha256, second.plan.fields[0].id)), badState);
  const declinedRow = await testDb.prepare('SELECT status, declined_at FROM sign_envelope WHERE id=?').get<{ status: string; declined_at: string | null }>(second.envelope.id);
  assert.equal(declinedRow?.status, 'declined');
  assert.ok(declinedRow?.declined_at);
  assert.ok(isSignAuditIntact(second.key, await trail(second.key)), 'the decline reason round-trips through JSONB');
});

test('another client, a revoked access and an access re-invited to another e-mail cannot read or act', async () => {
  const w = await signWorld();
  const office = await w.office();
  const c = await w.enroll(office);
  const other = await w.enroll(office);
  const { envelope, plan, sha256: digest } = await sentEnvelope(office, c.clientId,
    [{ email: c.email, portalAccessId: c.accessId }], { portalAccessId: c.accessId });
  const sign = portalSign(digest, plan.fields[0].id);

  await assert.rejects(getPortalSignEnvelope(other.client, other.accessId, envelope.id), notFound);
  await assert.rejects(actOnPortalSignEnvelope(other.client, other.accessId, envelope.id, sign), notFound);
  await assert.rejects(downloadPortalSignEnvelope(other.client, other.accessId, envelope.id, 'source'), notFound);
  await assert.rejects(getPortalSignEnvelope(other.client, c.accessId, envelope.id), { code: 'NOT_FOUND' });
  assert.deepEqual(await listPortalSignEnvelopes(await requireClientPortalAccess(other.client, other.accessId)), []);

  // Re-invited with another address: the same access id, a different person.
  const moved = await w.reinvite(office, c.clientId);
  assert.equal(moved.accessId, c.accessId, 'the access id is kept');
  await assert.rejects(getPortalSignEnvelope(c.client, c.accessId, envelope.id), (error: { code?: string }) => ['NOT_FOUND', 'UNAUTHENTICATED'].includes(error.code ?? ''));
  await assert.rejects(getPortalSignEnvelope(moved.client, moved.accessId, envelope.id), notFound);
  await assert.rejects(actOnPortalSignEnvelope(moved.client, moved.accessId, envelope.id, sign), notFound);
  await assert.rejects(downloadPortalSignEnvelope(moved.client, moved.accessId, envelope.id, 'source'), notFound);
  assert.deepEqual(await listPortalSignEnvelopes(await requireClientPortalAccess(moved.client, moved.accessId)), []);

  // Revoked.
  const third = await w.enroll(office);
  const revokedEnvelope = await sentEnvelope(office, third.clientId, [{ email: third.email, portalAccessId: third.accessId }], { portalAccessId: third.accessId });
  const access = (await managePortal(office, third.clientId)).access!;
  await revokePortal(office, { clientId: third.clientId, version: access.version });
  const revoked = (error: { code?: string }) => ['NOT_FOUND', 'UNAUTHENTICATED'].includes(error.code ?? '');
  await assert.rejects(getPortalSignEnvelope(third.client, third.accessId, revokedEnvelope.envelope.id), revoked);
  await assert.rejects(actOnPortalSignEnvelope(third.client, third.accessId, revokedEnvelope.envelope.id,
    portalSign(revokedEnvelope.sha256, revokedEnvelope.plan.fields[0].id)), revoked);

  const untouched = await testDb.prepare(`SELECT status FROM sign_signer WHERE office_id=? AND envelope_id IN (?,?)`)
    .all<{ status: string }>(office.officeId, envelope.id, revokedEnvelope.envelope.id);
  assert.ok(untouched.every(row => row.status !== 'signed' && row.status !== 'declined'));
});

test('two signers finishing at the same time queue exactly one finalization and one transition', async () => {
  const w = await signWorld();
  const office = await w.office();
  const clientId = await w.client(office);
  for (let round = 0; round < 3; round++) {
    const { envelope, plan, key, sha256: digest } = await sentEnvelope(office, clientId, [{ order: 0 }, { order: 0 }]);
    const [first, second] = plan.signers;
    const results = await Promise.all([
      signAsExternal(key, first, fieldOf(plan, first.id), digest),
      signAsExternal(key, second, fieldOf(plan, second.id), digest),
    ]);
    assert.deepEqual(results.map(result => result.status).sort(), ['finalizing', 'in_progress'], `round ${round}`);
    const row = await testDb.prepare('SELECT status, version FROM sign_envelope WHERE id=?').get<{ status: string; version: number }>(envelope.id);
    assert.deepEqual(row, { status: 'finalizing', version: envelope.version + 2 });
    const jobs = await testDb.prepare('SELECT status, signing_time FROM sign_finalization_job WHERE office_id=? AND envelope_id=?')
      .all<{ status: string }>(office.officeId, envelope.id);
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].status, 'queued');
    const events = await trail(key);
    assert.deepEqual(events.map(event => event.event), ['created', 'sent', 'consented', 'signed', 'consented', 'signed']);
    assert.ok(isSignAuditIntact(key, events), 'concurrent appends keep one chain');
  }
});

test('the audit chain read back from the database is intact, a modified copy is detected and the table refuses changes', async () => {
  const w = await signWorld();
  const office = await w.office();
  const clientId = await w.client(office);
  const { plan, key, sha256: digest } = await sentEnvelope(office, clientId, [{ name: 'Ana Ção' }, { name: 'Bruno' }]);
  await signAsExternal(key, plan.signers[0], plan.fields[0], digest);
  await signAsExternal(key, plan.signers[1], plan.fields[1], digest);

  const events = await trail(key);
  assert.ok(events.length >= 6);
  assert.ok(isSignAuditIntact(key, events), 'timestamps and JSONB metadata hash the same after the round trip');
  assert.ok(isSignAuditIntact(key, (await getSignEnvelope(office, key.envelopeId)).audit));

  const copy = structuredClone(events);
  assert.ok(!isSignAuditIntact(key, copy.map((event, index) => index === 3 ? { ...event, metadata: { ...event.metadata, signerName: 'Outra pessoa' } } : event)));
  assert.ok(!isSignAuditIntact(key, copy.map((event, index) => index === 2 ? { ...event, createdAt: new Date(Date.parse(event.createdAt) + 1000).toISOString() } : event)));
  assert.ok(!isSignAuditIntact(key, copy.map((event, index) => index === 1 ? { ...event, actorEmail: 'outro@exemplo.test' } : event)));
  assert.ok(!isSignAuditIntact(key, [copy[0], copy[2], copy[1], ...copy.slice(3)]), 'reordering breaks the chain');
  assert.ok(!isSignAuditIntact(key, copy.slice(1)), 'dropping the first event breaks the chain');
  assert.ok(!isSignAuditIntact({ ...key, officeId: randomUUID() }, copy), 'the chain is bound to its office');

  const refused = { code: '42501' };
  await assert.rejects(testDb.prepare("UPDATE sign_audit_event SET metadata='{}'::jsonb WHERE office_id=? AND envelope_id=?").run(key.officeId, key.envelopeId), refused);
  await assert.rejects(testDb.prepare('DELETE FROM sign_audit_event WHERE office_id=? AND envelope_id=? AND sequence=1').run(key.officeId, key.envelopeId), refused);
  // The purge escape hatch only opens for the office it names.
  await assert.rejects(database.prepare(`WITH o AS (SELECT set_config('k5.sign_purge_office', ?, true))
    DELETE FROM sign_audit_event WHERE office_id=? AND envelope_id=? AND sequence=1 AND EXISTS (SELECT 1 FROM o)`)
    .run(randomUUID(), key.officeId, key.envelopeId), refused);
  assert.deepEqual((await trail(key)).map(event => event.hash), events.map(event => event.hash));
});

test('the expiry sweep moves overdue sent and in-progress envelopes to expired and signing is refused afterwards', async () => {
  const w = await signWorld();
  const office = await w.office();
  const clientId = await w.client(office);
  const future = new Date(Date.now() + 3_600_000).toISOString();
  const sent = await sentEnvelope(office, clientId, [{}], { expiresAt: future });
  const started = await sentEnvelope(office, clientId, [{ order: 0 }, { order: 1 }], { expiresAt: future });
  await signAsExternal(started.key, started.plan.signers[0], started.plan.fields[0], started.sha256);
  const later = await sentEnvelope(office, clientId, [{}], { expiresAt: future });
  const overdue = (id: string) => testDb.prepare("UPDATE sign_envelope SET expires_at=clock_timestamp()-interval '1 second' WHERE id=?").run(id);
  await overdue(sent.envelope.id);
  await overdue(started.envelope.id);

  await assert.rejects(signAsExternal(sent.key, sent.plan.signers[0], sent.plan.fields[0], sent.sha256), { code: 'SIGN_ENVELOPE_EXPIRED' },
    'a deadline that passed refuses before the sweep');
  assert.ok(await expireSignEnvelopes() >= 2);
  for (const { envelope, key } of [sent, started]) {
    const row = await testDb.prepare('SELECT status, expired_at, version FROM sign_envelope WHERE id=?').get<{ status: string; expired_at: string | null; version: number }>(envelope.id);
    assert.equal(row?.status, 'expired');
    assert.ok(row?.expired_at);
    const events = await trail(key);
    assert.equal(events.at(-1)?.event, 'expired');
    assert.equal(events.at(-1)?.actorType, 'system');
    assert.ok(isSignAuditIntact(key, events));
  }
  const expired = { code: 'SIGN_ENVELOPE_EXPIRED' };
  await assert.rejects(signAsExternal(sent.key, sent.plan.signers[0], sent.plan.fields[0], sent.sha256), expired);
  await assert.rejects(signAsExternal(started.key, started.plan.signers[1], started.plan.fields[1], started.sha256), expired);
  await assert.rejects(recordSignerActionDecline(started.key, started.plan.signers[1].id), expired, 'declining after expiry is refused too');
  assert.ok((await testDb.prepare("SELECT 1 FROM sign_signer WHERE envelope_id=? AND status='pending'").get(started.envelope.id)));
  assert.equal((await testDb.prepare('SELECT status FROM sign_envelope WHERE id=?').get<{ status: string }>(later.envelope.id))?.status, 'sent');
  assert.equal(await expireSignEnvelopes(), 0, 'a second sweep finds nothing');
  await assert.rejects(createSignEnvelope(office, { title: 'Vencido', clientId, expiresAt: new Date(Date.now() - 1000).toISOString(),
    source: { kind: 'vault', documentId: await vaultDocument(office, await pdfFile()) } }), invalid, 'a deadline in the past is refused');
});
