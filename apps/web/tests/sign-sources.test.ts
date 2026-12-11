import { testDb } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import * as uploadsService from '../src/lib/application/uploads-service';
import * as vaultService from '../src/lib/application/vault-service';
import { saveFeeQuote } from '../src/lib/honorarios/quotes';
import type { FeeTerms } from '../src/lib/honorarios/pricing';
import { createSignEnvelope } from '../src/lib/sign/envelopes';
import { searchSignSources, uploadSignSource } from '../src/lib/sign/source-search';
import { pdfFile, publishedPortalFile, sigArtifact, signWorld, vaultDocument, type Office } from './support/sign-envelope-fixture';

/*
 * "Pedir assinatura" picks its document from a search on the server: by name with accents and case
 * aside, newest first, a page at a time, inside the session's office and, for the Cofre, the client's
 * cases unless asked for all. A PDF can also come from the computer, checked as a real PDF before it
 * is stored, and a fee proposal becomes its PDF in the office's brand.
 */

let world: Awaited<ReturnType<typeof signWorld>>;
let office: Office;
test.before(async () => {
  world = await signWorld();
  office = await world.office();
});

const names = (result: { items: { name: string }[] }) => result.items.map(item => item.name);

/** A PDF in a case of the client, under its own name. */
async function caseFile(context: Office, caseId: string, name: string) {
  const ref = await uploadsService.createUploadRef(context, await pdfFile(name));
  return (await vaultService.ingestUpload(context, { uploadRef: ref.id, scope: 'case', caseId })).document.id as string;
}

const terms = {
  uf: 'PE', referenceId: null, serviceOn: '2026-12-01', scope: 'Ação de cobrança contra a construtora.', paymentTerms: 'Entrada na assinatura.',
  justification: '', calculation: null, allocations: [], components: [{ kind: 'fixed', label: 'Entrada', due: 'contract', condition: '', amountCents: 300_000 }],
} satisfies FeeTerms;

test('the Cofre search folds accents and case, keeps to the client\'s cases unless asked, and pages newest first', async () => {
  const clientId = await world.client(office);
  const caseId = await world.linkedCase(office, clientId, 'Cobrança Ávila');
  const older = await caseFile(office, caseId, 'Contestação Ávila.pdf');
  const newer = await caseFile(office, caseId, 'Contestacao revisada.pdf');
  await testDb.prepare(`UPDATE vault_document SET updated_at=clock_timestamp()-interval '1 day' WHERE id=?`).run(older);
  await vaultDocument(office, await pdfFile('Contestação de outro caso.pdf'), 'Caso sem o cliente');
  const ref = await uploadsService.createUploadRef(office, new File(['Contestação em texto'], 'Contestação.txt', { type: 'text/plain' }));
  await vaultService.ingestUpload(office, { uploadRef: ref.id, scope: 'case', caseId });
  const elsewhere = await world.office();
  await vaultDocument(elsewhere, await pdfFile('Contestação Ávila.pdf'));

  for (const q of ['contestacao', 'CONTESTAÇÃO', 'Contestação']) {
    assert.deepEqual(names(await searchSignSources(office, { clientId, kind: 'vault', q })), ['Contestacao revisada.pdf', 'Contestação Ávila.pdf'], q);
  }
  assert.deepEqual(names(await searchSignSources(office, { clientId, kind: 'vault', q: 'avila' })), ['Contestação Ávila.pdf']);
  const all = names(await searchSignSources(office, { clientId, kind: 'vault', q: 'contestacao', scope: 'all' }));
  assert.deepEqual(all.sort(), ['Contestacao revisada.pdf', 'Contestação Ávila.pdf', 'Contestação de outro caso.pdf'].sort(), 'only this office\'s PDFs');
  const found = await searchSignSources(office, { clientId, kind: 'vault', caseId });
  assert.deepEqual(found.items.map(item => [item.id, item.caseName]), [[newer, 'Cobrança Ávila'], [older, 'Cobrança Ávila']]);

  const first = await searchSignSources(office, { clientId, kind: 'vault', limit: 1 });
  assert.deepEqual([names(first), first.nextOffset], [['Contestacao revisada.pdf'], 1]);
  const second = await searchSignSources(office, { clientId, kind: 'vault', limit: 1, offset: 1 });
  assert.deepEqual([names(second), second.nextOffset], [['Contestação Ávila.pdf'], null]);

  const unlinked = (await vaultService.createCase(office, { name: 'Caso de outro cliente' })).case.id;
  await assert.rejects(searchSignSources(office, { clientId, kind: 'vault', caseId: unlinked }), { code: 'NOT_FOUND' });
  await assert.rejects(searchSignSources(elsewhere, { clientId, kind: 'vault' }), 'another office cannot name this client');
  await assert.rejects(searchSignSources(office, { clientId, kind: 'vault', q: 'x'.repeat(121) }), 'the search has a bound');
});

test('Justisia documents, portal PDFs and proposals are searched the same way, each in its own office and client', async () => {
  const clientId = await world.client(office);
  const otherClient = await world.client(office, 'Outro cliente');
  await sigArtifact(office, 'Petição Inicial Ávila');
  await publishedPortalFile(office, clientId, await pdfFile('Procuração assinada.pdf'));
  await publishedPortalFile(office, otherClient, await pdfFile('Procuração do outro.pdf'));
  await saveFeeQuote(office, { title: 'Proposta Ávila', clientId, expectedVersion: 0, terms, idempotencyKey: randomUUID() });
  await saveFeeQuote(office, { title: 'Proposta do outro', clientId: otherClient, expectedVersion: 0, terms, idempotencyKey: randomUUID() });

  assert.deepEqual(names(await searchSignSources(office, { clientId, kind: 'artifact', q: 'peticao inicial' })), ['Petição Inicial Ávila']);
  assert.deepEqual(names(await searchSignSources(office, { clientId, kind: 'portal', q: 'PROCURACAO' })), ['Procuração assinada.pdf']);
  const proposals = await searchSignSources(office, { clientId, kind: 'proposal', q: 'avila' });
  assert.deepEqual(names(proposals), ['Proposta Ávila'], 'only the client\'s own proposals');
  assert.equal(proposals.items[0].version, 1);
  const elsewhere = await world.office();
  await sigArtifact(elsewhere, 'Petição Inicial Ávila');
  assert.equal((await searchSignSources(office, { clientId, kind: 'artifact', q: 'peticao inicial' })).items.length, 1, 'never another office\'s document');
});

test('a proposal becomes the envelope\'s PDF; another client\'s proposal cannot', async () => {
  const clientId = await world.client(office);
  const otherClient = await world.client(office, 'Outro cliente');
  const quote = await saveFeeQuote(office, { title: 'Proposta de honorários Silva', clientId, expectedVersion: 0, terms, idempotencyKey: randomUUID() });
  const foreign = await saveFeeQuote(office, { title: 'Proposta do outro', clientId: otherClient, expectedVersion: 0, terms, idempotencyKey: randomUUID() });
  const envelope = await createSignEnvelope(office, { title: 'Proposta de honorários Silva', clientId, source: { kind: 'proposal', quoteId: quote.id, version: 1 } });
  assert.equal(envelope.source.filename, 'Proposta de honorários Silva.pdf');
  assert.ok(envelope.source.pages >= 1);
  await assert.rejects(createSignEnvelope(office, { title: 'Proposta', clientId, source: { kind: 'proposal', quoteId: foreign.id, version: 1 } }),
    { code: 'SIGN_ENVELOPE_NOT_FOUND' });
  const elsewhere = await world.office();
  const theirClient = await world.client(elsewhere);
  await assert.rejects(createSignEnvelope(elsewhere, { title: 'Proposta', clientId: theirClient, source: { kind: 'proposal', quoteId: quote.id, version: 1 } }),
    'a proposal is looked up in the session\'s office');
});

test('a PDF from the computer is checked before it is stored, then kept in the client\'s case and usable for the envelope', async () => {
  const clientId = await world.client(office);
  const caseId = await world.linkedCase(office, clientId);
  const documents = async () => (await testDb.prepare('SELECT count(*)::int AS n FROM vault_document WHERE office_id=?').get<{ n: number }>(office.officeId))!.n;
  const refs = async () => (await testDb.prepare('SELECT count(*)::int AS n FROM vault_upload_ref WHERE office_id=?').get<{ n: number }>(office.officeId))!.n;
  const before = { documents: await documents(), refs: await refs() };

  const fake = new File(['%PDF-1.7 não é um PDF de verdade'], 'falso.pdf', { type: 'application/pdf' });
  await assert.rejects(uploadSignSource(office, { clientId, caseId, file: fake }), { code: 'SIGN_INPUT_INVALID' });
  await assert.rejects(uploadSignSource(office, { clientId, caseId, file: await pdfFile('contrato.docx') }), { code: 'SIGN_INPUT_INVALID' });
  await assert.rejects(uploadSignSource(office, { clientId, caseId, file: null }), { code: 'SIGN_INPUT_INVALID' });
  const unlinked = (await vaultService.createCase(office, { name: 'Caso sem o cliente' })).case.id;
  await assert.rejects(uploadSignSource(office, { clientId, caseId: unlinked, file: await pdfFile() }), { code: 'NOT_FOUND' });
  assert.deepEqual({ documents: await documents(), refs: await refs() }, before, 'nothing was stored for a refused file');

  const stored = await uploadSignSource(office, { clientId, caseId, file: await pdfFile('Contrato enviado.pdf') });
  const row = await testDb.prepare('SELECT office_id,case_id,scope,mime_type,created_by FROM vault_document WHERE id=?')
    .get<{ office_id: string; case_id: string; scope: string; mime_type: string; created_by: string }>(stored.id);
  assert.deepEqual(row, { office_id: office.officeId, case_id: caseId, scope: 'case', mime_type: 'application/pdf', created_by: office.userId });
  assert.deepEqual(names(await searchSignSources(office, { clientId, kind: 'vault', q: 'contrato enviado' })), ['Contrato enviado.pdf']);
  const envelope = await createSignEnvelope(office, { title: 'Contrato enviado', clientId, caseId, source: { kind: 'vault', documentId: stored.id } });
  assert.equal(envelope.source.filename, 'Contrato enviado.pdf');

  const library = await uploadSignSource(office, { clientId, caseId: null, file: await pdfFile('Sem caso.pdf') });
  assert.equal((await testDb.prepare('SELECT scope FROM vault_document WHERE id=?').get<{ scope: string }>(library.id))!.scope, 'library');

  const elsewhere = await world.office();
  await assert.rejects(uploadSignSource(elsewhere, { clientId, caseId: null, file: await pdfFile() }), 'another office cannot upload for this client');
});
