import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import test, { after } from 'node:test';
import { extractText } from 'unpdf';
import PizZip from 'pizzip';
import { Document, Header, Packer, Paragraph } from 'docx';
import { authStore, withPostgres } from '../src/lib/database';
import { LEGAL_VERSION } from '../src/lib/legal-version';
import { requestHeaders } from './support/request-headers';
import { setDocumentTemplate } from '../src/lib/agent-profile';
import { createVaultDocument } from '../src/lib/vault';
import { createUploadRef } from '../src/lib/application/uploads-service';
import { personPolicy } from '../src/lib/content-policy';
import { createPage } from '../src/lib/case-pages/service';

process.env.BETTER_AUTH_SECRET = randomBytes(48).toString('base64url');
process.env.BETTER_AUTH_URL = 'http://localhost:3000';
const hooks = registerHooks({ resolve(specifier, context, next) {
  return specifier === 'next/headers' ? { url: new URL('./support/request-headers.ts', import.meta.url).href, shortCircuit: true } : next(specifier, context);
} });
after(() => hooks.deregister());

const origin = 'http://localhost:3000';
const cookiesOf = (response: Response) => response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');

async function fixture(officeName = 'Escritório Sigilo') {
  const pool = await authStore();
  const backend = globalThis as typeof globalThis & { k5Postgres?: { database: typeof testDb; store: typeof pool } };
  backend.k5Postgres = { database: testDb, store: pool };
  const { auth } = await import('../src/lib/auth');
  const signup = await withPostgres(pool, () => auth.handler(new Request(`${origin}/api/auth/sign-up/email`, {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Advogado', officeName, email: `${randomUUID()}@test.local`, password: 'Route-Test-2026!', acceptedLegalVersion: LEGAL_VERSION }),
  })));
  assert.equal(signup.status, 200);
  const { user } = await signup.json() as { user: { id: string } };
  const member = await testDb.prepare('SELECT office_id FROM office_member WHERE user_id=?').get<{ office_id: string }>(user.id);
  assert.ok(member);
  const cookie = cookiesOf(signup);
  const call = <T extends Response>(headers: Headers, fn: () => Promise<T>) => withPostgres(pool, () => requestHeaders.run(headers, fn));
  return { userId: user.id, officeId: member.office_id, cookie, call };
}

test('HTTP artifact format & export routes start clean, validate options, and omit Word timbrado when disabled', async () => {
  const owner = await fixture('Banca Modelo S/A');
  const stranger = await fixture('Outro Escritório');
  const artifactsRoute = await import('../src/app/api/artifacts/route');
  const formatRoute = await import('../src/app/api/artifacts/[id]/format/route');
  const exportRoute = await import('../src/app/api/artifacts/[id]/export/route');

  const writeHeaders = new Headers({ origin, cookie: owner.cookie, 'content-type': 'application/json' });
  const created = await owner.call(writeHeaders, () => artifactsRoute.POST(new Request(`${origin}/api/artifacts`, {
    method: 'POST', headers: writeHeaders,
    body: JSON.stringify({ title: 'Opção de Compra de Quotas', content: '# Contrato\n\nOutorga de opção para startup.' }),
  })));
  assert.equal(created.status, 201);
  const { artifact } = await created.json() as { artifact: { id: string; version: number } };

  const readHeaders = new Headers({ cookie: owner.cookie });
  const initialFormat = await owner.call(readHeaders, () => formatRoute.GET(
    new Request(`${origin}/api/artifacts/${artifact.id}/format`, { headers: readHeaders }),
    { params: Promise.resolve({ id: artifact.id }) },
  ));
  assert.equal(initialFormat.status, 200);
  assert.deepEqual(await initialFormat.json(), {
    typography: null, templateName: null, configuredTemplateName: null,
    officeName: 'Banca Modelo S/A', includeOfficeHeader: false, includeOfficeTemplate: true,
    hasOfficeLogo: false, hasOfficeBranding: false,
  });

  // Default PDF export omits the office name.
  const defaultPdf = await owner.call(readHeaders, () => exportRoute.GET(
    new Request(`${origin}/api/artifacts/${artifact.id}/export?format=pdf&version=${artifact.version}`, { headers: readHeaders }),
    { params: Promise.resolve({ id: artifact.id }) },
  ));
  assert.equal(defaultPdf.status, 200);
  const defaultText = (await extractText(new Uint8Array(await defaultPdf.arrayBuffer()), { mergePages: true })).text;
  assert.match(defaultText, /Outorga de opção para startup/);
  assert.doesNotMatch(defaultText, /Banca Modelo S\/A/);

  // Invalid query parameter and missing origin are rejected.
  const badParam = await owner.call(readHeaders, () => exportRoute.GET(
    new Request(`${origin}/api/artifacts/${artifact.id}/export?format=pdf&officeHeader=1`, { headers: readHeaders }),
    { params: Promise.resolve({ id: artifact.id }) },
  ));
  assert.equal(badParam.status, 400);

  const missingOrigin = new Headers({ cookie: owner.cookie, 'content-type': 'application/json' });
  const csrfDenied = await owner.call(missingOrigin, () => formatRoute.PATCH(
    new Request(`${origin}/api/artifacts/${artifact.id}/format`, { method: 'PATCH', headers: missingOrigin, body: JSON.stringify({ includeOfficeHeader: true }) }),
    { params: Promise.resolve({ id: artifact.id }) },
  ));
  assert.equal(csrfDenied.status, 403);

  const strangerHeaders = new Headers({ origin, cookie: stranger.cookie, 'content-type': 'application/json' });
  const strangerDenied = await stranger.call(strangerHeaders, () => formatRoute.PATCH(
    new Request(`${origin}/api/artifacts/${artifact.id}/format`, { method: 'PATCH', headers: strangerHeaders, body: JSON.stringify({ includeOfficeHeader: true }) }),
    { params: Promise.resolve({ id: artifact.id }) },
  ));
  assert.equal(strangerDenied.status, 404);

  // Turning office header on persists and shows up in PDF export.
  const enableHeader = await owner.call(writeHeaders, () => formatRoute.PATCH(
    new Request(`${origin}/api/artifacts/${artifact.id}/format`, { method: 'PATCH', headers: writeHeaders, body: JSON.stringify({ includeOfficeHeader: true }) }),
    { params: Promise.resolve({ id: artifact.id }) },
  ));
  assert.equal(enableHeader.status, 200);
  assert.equal((await enableHeader.json() as { includeOfficeHeader: boolean }).includeOfficeHeader, true);

  const brandedPdf = await owner.call(readHeaders, () => exportRoute.GET(
    new Request(`${origin}/api/artifacts/${artifact.id}/export?format=pdf&engine=pdfcn&version=${artifact.version}`, { headers: readHeaders }),
    { params: Promise.resolve({ id: artifact.id }) },
  ));
  assert.equal(brandedPdf.status, 200);
  assert.match((await extractText(new Uint8Array(await brandedPdf.arrayBuffer()), { mergePages: true })).text, /Banca Modelo S\/A/);

  // Explicit Word timbrado can be suppressed per document for both DOCX and PDF.
  const timbradoBuffer = await Packer.toBuffer(new Document({
    sections: [{ headers: { default: new Header({ children: [new Paragraph('TIMBRADO_DA_BANCA')] }) }, children: [new Paragraph('Modelo')] }],
  }));
  const upload = await createUploadRef({ officeId: owner.officeId, userId: owner.userId }, new File([new Uint8Array(timbradoBuffer)], 'timbrado-banca.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
  const templateDoc = await createVaultDocument({ officeId: owner.officeId, userId: owner.userId }, upload, { scope: 'library', policy: personPolicy('', ''), independentUpload: true });
  await setDocumentTemplate({ officeId: owner.officeId, userId: owner.userId }, 'personal', templateDoc.id);

  const withTemplateFormat = await owner.call(readHeaders, () => formatRoute.GET(
    new Request(`${origin}/api/artifacts/${artifact.id}/format`, { headers: readHeaders }),
    { params: Promise.resolve({ id: artifact.id }) },
  ));
  const templatePayload = await withTemplateFormat.json() as { templateName: string | null; configuredTemplateName: string | null };
  assert.equal(templatePayload.templateName, 'timbrado-banca.docx');
  assert.equal(templatePayload.configuredTemplateName, 'timbrado-banca.docx');

  const disableOfficeInfo = await owner.call(writeHeaders, () => formatRoute.PATCH(
    new Request(`${origin}/api/artifacts/${artifact.id}/format`, { method: 'PATCH', headers: writeHeaders, body: JSON.stringify({ includeOfficeHeader: false, includeOfficeTemplate: false }) }),
    { params: Promise.resolve({ id: artifact.id }) },
  ));
  assert.equal(disableOfficeInfo.status, 200);
  const disabledPayload = await disableOfficeInfo.json() as { templateName: string | null; configuredTemplateName: string | null; includeOfficeHeader: boolean; includeOfficeTemplate: boolean };
  assert.equal(disabledPayload.templateName, null);
  assert.equal(disabledPayload.configuredTemplateName, 'timbrado-banca.docx');
  assert.equal(disabledPayload.includeOfficeHeader, false);
  assert.equal(disabledPayload.includeOfficeTemplate, false);

  const cleanDocx = await owner.call(readHeaders, () => exportRoute.GET(
    new Request(`${origin}/api/artifacts/${artifact.id}/export?format=docx&version=${artifact.version}`, { headers: readHeaders }),
    { params: Promise.resolve({ id: artifact.id }) },
  ));
  assert.equal(cleanDocx.status, 200);
  assert.equal(new PizZip(Buffer.from(await cleanDocx.arrayBuffer())).file('word/header1.xml'), null);

  const cleanPdf = await owner.call(readHeaders, () => exportRoute.GET(
    new Request(`${origin}/api/artifacts/${artifact.id}/export?format=pdf&version=${artifact.version}`, { headers: readHeaders }),
    { params: Promise.resolve({ id: artifact.id }) },
  ));
  assert.equal(cleanPdf.status, 200);
  assert.doesNotMatch((await extractText(new Uint8Array(await cleanPdf.arrayBuffer()), { mergePages: true })).text, /Banca Modelo S\/A/);
});

test('HTTP case page format & export routes start without office header and toggle cleanly', async () => {
  const owner = await fixture('Escritório do Caso');
  const caseId = randomUUID();
  await testDb.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, owner.officeId, 'Caso Startup', owner.userId);
  const { page } = await createPage({ officeId: owner.officeId, userId: owner.userId }, { caseId, folderId: null, title: 'Acordo de Sócios', content: '# Acordo\n\nTexto da nota.' });

  const formatRoute = await import('../src/app/api/cases/[caseId]/pages/[pageId]/format/route');
  const exportRoute = await import('../src/app/api/cases/[caseId]/pages/[pageId]/export/route');
  const readHeaders = new Headers({ cookie: owner.cookie });
  const writeHeaders = new Headers({ origin, cookie: owner.cookie, 'content-type': 'application/json' });

  const initialPdf = await owner.call(readHeaders, () => exportRoute.GET(
    new Request(`${origin}/api/cases/${caseId}/pages/${page.id}/export?format=pdf&version=${page.version}`, { headers: readHeaders }),
    { params: Promise.resolve({ caseId, pageId: page.id }) },
  ));
  assert.equal(initialPdf.status, 200);
  assert.doesNotMatch((await extractText(new Uint8Array(await initialPdf.arrayBuffer()), { mergePages: true })).text, /Escritório do Caso/);

  const patched = await owner.call(writeHeaders, () => formatRoute.PATCH(
    new Request(`${origin}/api/cases/${caseId}/pages/${page.id}/format`, { method: 'PATCH', headers: writeHeaders, body: JSON.stringify({ includeOfficeHeader: true }) }),
    { params: Promise.resolve({ caseId, pageId: page.id }) },
  ));
  assert.equal(patched.status, 200);
  assert.equal((await patched.json() as { includeOfficeHeader: boolean }).includeOfficeHeader, true);

  const brandedPdf = await owner.call(readHeaders, () => exportRoute.GET(
    new Request(`${origin}/api/cases/${caseId}/pages/${page.id}/export?format=pdf&version=${page.version}`, { headers: readHeaders }),
    { params: Promise.resolve({ caseId, pageId: page.id }) },
  ));
  assert.equal(brandedPdf.status, 200);
  assert.match((await extractText(new Uint8Array(await brandedPdf.arrayBuffer()), { mergePages: true })).text, /Escritório do Caso/);

  const overrideClean = await owner.call(readHeaders, () => exportRoute.GET(
    new Request(`${origin}/api/cases/${caseId}/pages/${page.id}/export?format=pdf&version=${page.version}&officeHeader=false`, { headers: readHeaders }),
    { params: Promise.resolve({ caseId, pageId: page.id }) },
  ));
  assert.equal(overrideClean.status, 200);
  assert.doesNotMatch((await extractText(new Uint8Array(await overrideClean.arrayBuffer()), { mergePages: true })).text, /Escritório do Caso/);
});
